import { NextRequest, NextResponse } from "next/server";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { recordAudit } from "@features/auth/api/audit";
import { fornecedorPatchSchema } from "@features/xgestao/fornecedores/schema";
import {
  atualizarFornecedor,
  contextoFornecedores,
  definirAtivoFornecedor,
  excluirFornecedor,
  FornecedorServiceError,
  paraApi,
} from "@features/xgestao/fornecedores/server/fornecedor-service";
import { ConflitoEdicaoError, corpoConflito, separarBase } from "@features/xgestao/sincronia/conflito";

function json(payload: unknown, status = 200) {
  const response = NextResponse.json(payload, { status });
  setNoCacheHeaders(response);
  return response;
}

async function contextoGestor(request: NextRequest) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return { response: guard.error } as const;
  const ctx = await contextoFornecedores(guard.user.id);
  if (!ctx) return { response: json({ message: "Acesso ao xgestão não ativo." }, 403) } as const;
  if (!ctx.podeGerenciar) {
    return { response: json({ message: "Só o dono ou um gestor da empresa altera o cadastro de fornecedores." }, 403) } as const;
  }
  return { ctx, user: guard.user } as const;
}

export async function PATCH(request: NextRequest, route: { params: Promise<{ id: string }> }) {
  const c = await contextoGestor(request);
  if ("response" in c) return c.response;
  const { id } = await route.params;
  const { dados: corpo, base } = separarBase(await request.json().catch(() => ({})));
  const parsed = fornecedorPatchSchema.safeParse(corpo);
  if (!parsed.success) {
    return json({ message: parsed.error.issues[0]?.message ?? "Dados inválidos.", errors: parsed.error.flatten() }, 400);
  }
  try {
    const row = await atualizarFornecedor(c.ctx.empreiteiraId, id, parsed.data, base);
    await recordAudit({
      actorId: c.user.id,
      action: "xgestao.fornecedor.update",
      payload: { fornecedorId: id, changes: Object.keys(parsed.data) },
      request,
    });
    return json({ row: paraApi(row, true) });
  } catch (error) {
    if (error instanceof ConflitoEdicaoError) return json(corpoConflito(error.campos), 409);
    if (error instanceof FornecedorServiceError) return json({ message: error.message }, error.status);
    console.error("[xgestao/fornecedores] erro ao atualizar:", error);
    return json({ message: "Não foi possível salvar o fornecedor." }, 500);
  }
}

export async function DELETE(request: NextRequest, route: { params: Promise<{ id: string }> }) {
  const c = await contextoGestor(request);
  if ("response" in c) return c.response;
  const { id } = await route.params;
  try {
    await excluirFornecedor(c.ctx.empreiteiraId, id);
    await recordAudit({
      actorId: c.user.id,
      action: "xgestao.fornecedor.delete",
      payload: { fornecedorId: id },
      request,
    });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof FornecedorServiceError) return json({ message: error.message }, error.status);
    console.error("[xgestao/fornecedores] erro ao excluir:", error);
    return json({ message: "Não foi possível excluir o fornecedor." }, 500);
  }
}

/** XG58 — desativar ou reativar no cadastro (`{ acao: "desativar" | "reativar" }`). */
export async function POST(request: NextRequest, route: { params: Promise<{ id: string }> }) {
  const c = await contextoGestor(request);
  if ("response" in c) return c.response;
  const { id } = await route.params;
  const body = await request.json().catch(() => ({})) as { acao?: string };
  if (body.acao !== "desativar" && body.acao !== "reativar") return json({ message: "Ação inválida." }, 400);
  try {
    const linha = await definirAtivoFornecedor(c.ctx.empreiteiraId, id, body.acao === "reativar");
    await recordAudit({
      actorId: c.user.id,
      action: `xgestao.fornecedor.${body.acao}`,
      payload: { fornecedorId: id },
      request,
    });
    return json({ row: paraApi(linha, true) });
  } catch (error) {
    if (error instanceof FornecedorServiceError) return json({ message: error.message }, error.status);
    console.error("[xgestao/fornecedores] erro ao mudar situação:", error);
    return json({ message: "Não foi possível atualizar o fornecedor." }, 500);
  }
}
