import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { isRateLimited } from "@features/auth/api/rate-limit";
import { recordAudit } from "@features/auth/api/audit";
import { iniciarCheckout } from "@features/planos/assinatura-service";
import { conferirGatewayPagamento, MENSAGEM_PAGAMENTOS_INDISPONIVEIS } from "@features/planos/gateway";
import { assertXgestaoUser } from "@features/xgestao/lib/entitlement";
import { anualDisponivelXgestao } from "@features/xgestao/lib/ciclo-plano";
import { xgestaoAnualAtivo } from "@features/xgestao/server/anual";
import { db } from "@shared/db/db";
import { planos, xgestaoMembros } from "@shared/db/schema";
import { and, eq } from "drizzle-orm";

const bodySchema = z.object({
  planoId: z.string().min(1),
  ciclo: z.enum(["mensal", "anual"]).optional(),
  persona: z.enum(["xgestao"]).optional(),
});

async function isActiveXgestaoMember(userId: string): Promise<boolean> {
  const [membership] = await db
    .select({ id: xgestaoMembros.id })
    .from(xgestaoMembros)
    .where(and(eq(xgestaoMembros.userId, userId), eq(xgestaoMembros.status, "ativo")));
  return membership?.id != null;
}

/** POST /api/assinaturas/checkout — inicia assinatura (ativa via adapter manual). */
export async function POST(request: NextRequest) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    const r = NextResponse.json({ message: "Dados inválidos.", errors: parsed.error.flatten() }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  if (parsed.data.persona === "xgestao") {
    if (await isActiveXgestaoMember(guard.user.id)) {
      const r = NextResponse.json({ message: "Somente o responsável da empresa pode contratar o plano xgestão." }, { status: 403 });
      setNoCacheHeaders(r);
      return r;
    }
    const entitlement = await assertXgestaoUser(guard.user.id);
    if (!entitlement) {
      const r = NextResponse.json({ message: "Acesso xgestão não autorizado." }, { status: 403 });
      setNoCacheHeaders(r);
      return r;
    }
  } else if (guard.user.role !== "contratante" && guard.user.role !== "empreiteiro") {
    const r = NextResponse.json({ message: "Plano não aplicável a este perfil." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  const [plano] = await db
    .select({ persona: planos.persona, ativo: planos.ativo, valorAnual: planos.valorAnual })
    .from(planos)
    .where(eq(planos.id, parsed.data.planoId))
    .limit(1);
  if (!plano || !plano.ativo) {
    const r = NextResponse.json({ message: "Plano inválido.", code: "PLANO_INVALIDO" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }

  let personaCheckout: "empreiteiro" | "contratante" | "xgestao";
  if (plano.persona === "xgestao") {
    if (await isActiveXgestaoMember(guard.user.id)) {
      const r = NextResponse.json({ message: "Somente o responsável da empresa pode contratar o plano xgestão." }, { status: 403 });
      setNoCacheHeaders(r);
      return r;
    }
    const entitlement = await assertXgestaoUser(guard.user.id);
    if (!entitlement) {
      const r = NextResponse.json({ message: "Acesso xgestão não autorizado." }, { status: 403 });
      setNoCacheHeaders(r);
      return r;
    }
    personaCheckout = "xgestao";
  } else if (parsed.data.persona === "xgestao") {
    const r = NextResponse.json({ message: "Plano não pertence ao xgestão.", code: "PLANO_INVALIDO" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  } else if (
    (guard.user.role !== "contratante" && guard.user.role !== "empreiteiro") ||
    (plano.persona !== "ambos" && plano.persona !== guard.user.role)
  ) {
    const r = NextResponse.json({ message: "Plano não aplicável a este perfil." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  } else {
    personaCheckout = guard.user.role;
  }
  // REV-03 — anual só existe para plano com `valorAnual`. Antes, `ciclo:"anual"`
  // cobrava o valor mensal com ciclo YEARLY. XG50: no xgestão, além do preço
  // anual, a chave `platform_settings.xgestao.anualAtivo` precisa estar ligada.
  if (parsed.data.ciclo === "anual" && (
    plano.valorAnual == null || !(Number(plano.valorAnual) > 0) ||
    (personaCheckout === "xgestao" && !anualDisponivelXgestao(plano, await xgestaoAnualAtivo()))
  )) {
    const r = NextResponse.json({ message: "Este plano só pode ser contratado no ciclo mensal.", code: "CICLO_INVALIDO" }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  // REV-02 — sem gateway válido (produção sem PAYMENT_GATEWAY=asaas): 503 claro.
  const gatewayOk = conferirGatewayPagamento();
  if (!gatewayOk.ok) {
    console.error(`[checkout] ERRO de configuração: ${gatewayOk.motivo}`);
    const r = NextResponse.json({ message: MENSAGEM_PAGAMENTOS_INDISPONIVEIS, code: "GATEWAY_NAO_CONFIGURADO" }, { status: 503 });
    setNoCacheHeaders(r);
    return r;
  }
  if (isRateLimited(`assinatura.checkout:user:${guard.user.id}`, 10, 60 * 1000)) {
    const r = NextResponse.json({ message: "Muitas requisições. Aguarde um minuto." }, { status: 429 });
    setNoCacheHeaders(r);
    return r;
  }
  // Header opt-in para modo pendente: usado apenas em testes E2E (NODE_ENV !== production).
  // Faz o ManualGateway retornar kind:"redirect" em vez de ativar imediatamente, permitindo
  // exercitar o ciclo completo checkout → POST /api/webhooks/gateway → ativa.
  const isNonProd = process.env.NODE_ENV !== "production";
  const pendingMode = isNonProd && request.headers.get("x-manual-gateway-pending") === "1";

  const result = await iniciarCheckout({
    userId: guard.user.id,
    planoId: parsed.data.planoId,
    ciclo: parsed.data.ciclo,
    persona: personaCheckout,
    pendingMode,
  });

  if (result.ok === false) {
    if (result.code === "GATEWAY_ERROR") {
      console.error("[checkout] gateway error:", result.detail);
      const r = NextResponse.json({
        message: "Não foi possível abrir o pagamento agora. Tente novamente em instantes.",
        code: result.code,
      }, { status: 502 });
      setNoCacheHeaders(r);
      return r;
    }
    if (result.code === "INTERNAL_ERROR") {
      console.error("[checkout] iniciarCheckout error:", result.detail);
      const r = NextResponse.json({ message: "Erro interno no checkout." }, { status: 500 });
      setNoCacheHeaders(r);
      return r;
    }
    if (result.code === "PERFIL_INCOMPLETO") {
      const r = NextResponse.json({ message: result.detail, code: result.code }, { status: 422 });
      setNoCacheHeaders(r);
      return r;
    }
    if (result.code === "CICLO_INVALIDO") {
      const r = NextResponse.json({ message: "Este plano só pode ser contratado no ciclo mensal.", code: result.code }, { status: 400 });
      setNoCacheHeaders(r);
      return r;
    }
    const status = result.code === "PLANO_INVALIDO" ? 404 : 409;
    const message = result.code === "PLANO_INVALIDO"
      ? "Plano inválido."
      : result.code === "USAR_TROCA"
        ? "Você já tem um plano ativo. Para mudar, use \"Mudar para este plano\" na aba Plano."
        : result.code === "REATIVAR_PARA_TROCAR"
          ? "Sua assinatura está cancelada. Reative o plano atual (sem cobrança agora) e depois use \"Mudar para este plano\"."
          : "Você já assina este plano.";
    const r = NextResponse.json({ message, code: result.code }, { status });
    setNoCacheHeaders(r);
    return r;
  }

  void recordAudit({ actorId: guard.user.id, action: "assinatura.checkout", payload: { planoId: parsed.data.planoId, kind: result.kind }, request });
  const r = NextResponse.json(result, { status: result.kind === "activated" ? 201 : 200 });
  setNoCacheHeaders(r);
  return r;
}
