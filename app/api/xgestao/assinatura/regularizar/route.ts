import { NextRequest } from "next/server";
import { recordAudit } from "@features/auth/api/audit";
import { isRateLimited } from "@features/auth/api/rate-limit";
import { ehGatewayNaoConfigurado, MENSAGEM_PAGAMENTOS_INDISPONIVEIS } from "@features/planos/gateway";
import { prepararRegularizacao } from "@features/xgestao/server/regularizar-pagamento";
import { jsonSemCache, requireResponsavelPlanoXgestao } from "@features/xgestao/teste/server/guard";

/**
 * POST /api/xgestao/assinatura/regularizar — 10/12/2026: para onde mandar quem
 * está com pagamento em atraso (fatura vencida ou nova assinatura). Não cobra
 * nem altera nada; só o responsável pela conta chama.
 */
export async function POST(request: NextRequest) {
  const ctx = await requireResponsavelPlanoXgestao(request);
  if (ctx.error) return ctx.error;
  if (isRateLimited(`xgestao.regularizar:user:${ctx.userId}`, 10, 60 * 1000)) {
    return jsonSemCache({ message: "Muitas tentativas. Aguarde um minuto." }, 429);
  }
  try {
    const resultado = await prepararRegularizacao(ctx.userId);
    void recordAudit({
      actorId: ctx.userId,
      action: "xgestao.assinatura.regularizar",
      targetUserId: ctx.userId,
      payload: { acao: resultado.acao },
      request,
    });
    return jsonSemCache(resultado);
  } catch (err) {
    if (ehGatewayNaoConfigurado(err)) {
      return jsonSemCache({ code: "GATEWAY_NAO_CONFIGURADO", message: MENSAGEM_PAGAMENTOS_INDISPONIVEIS }, 503);
    }
    console.error("[xgestao/regularizar] gateway:", err instanceof Error ? err.message : err);
    return jsonSemCache({ code: "GATEWAY_ERROR", message: "Não foi possível abrir o pagamento agora. Tente novamente em instantes." }, 502);
  }
}
