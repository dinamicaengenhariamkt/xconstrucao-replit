import { NextRequest, NextResponse } from "next/server";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { recordAudit } from "@features/auth/api/audit";
import { fornecedorInputSchema } from "@features/xgestao/fornecedores/schema";
import {
  contextoFornecedores,
  criarFornecedor,
  FornecedorServiceError,
  listarFornecedores,
  obrasDosFornecedores,
  paraApi,
} from "@features/xgestao/fornecedores/server/fornecedor-service";
import { comEnvioUnico } from "@features/xgestao/sincronia/server/envio-unico";

function json(payload: unknown, status = 200) {
  const response = NextResponse.json(payload, { status });
  setNoCacheHeaders(response);
  return response;
}

async function contexto(request: NextRequest) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return { response: guard.error } as const;
  const ctx = await contextoFornecedores(guard.user.id);
  if (!ctx) return { response: json({ message: "Acesso ao xgestão não ativo." }, 403) } as const;
  return { ctx, user: guard.user } as const;
}

/** Lista o cadastro da empresa. `?q=` filtra por nome, empresa ou serviço. */
export async function GET(request: NextRequest) {
  const c = await contexto(request);
  if ("response" in c) return c.response;
  const busca = request.nextUrl.searchParams.get("q")?.slice(0, 80) ?? null;
  try {
    const rows = await listarFornecedores(c.ctx.empreiteiraId, { busca });
    const emObras = await obrasDosFornecedores(c.ctx.empreiteiraId, rows.map((r) => r.id));
    return json({
      rows: rows.map((row) => ({ ...paraApi(row, c.ctx.podeGerenciar), obras: emObras.get(row.id) ?? [] })),
      podeGerenciar: c.ctx.podeGerenciar,
    });
  } catch (error) {
    console.error("[xgestao/fornecedores] erro ao listar:", error);
    return json({ message: "Não foi possível carregar os fornecedores." }, 500);
  }
}

export async function POST(request: NextRequest) {
  return comEnvioUnico(request, () => criar(request));
}

async function criar(request: NextRequest): Promise<NextResponse> {
  const c = await contexto(request);
  if ("response" in c) return c.response as NextResponse;
  if (!c.ctx.podeGerenciar) {
    return json({ message: "Só o dono ou um gestor da empresa cadastra fornecedores." }, 403);
  }
  const parsed = fornecedorInputSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return json({ message: parsed.error.issues[0]?.message ?? "Dados inválidos.", errors: parsed.error.flatten() }, 400);
  }
  try {
    const row = await criarFornecedor(c.ctx.empreiteiraId, c.user.id, parsed.data);
    await recordAudit({
      actorId: c.user.id,
      action: "xgestao.fornecedor.create",
      payload: { fornecedorId: row.id, empreiteiraId: c.ctx.empreiteiraId },
      request,
    });
    return json({ row: paraApi(row, true) }, 201);
  } catch (error) {
    if (error instanceof FornecedorServiceError) return json({ message: error.message }, error.status);
    console.error("[xgestao/fornecedores] erro ao criar:", error);
    return json({ message: "Não foi possível salvar o fornecedor." }, 500);
  }
}
