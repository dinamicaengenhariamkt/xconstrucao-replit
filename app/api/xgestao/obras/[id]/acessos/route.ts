import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { resolverEmpresaDoUsuario } from "@features/xgestao/equipe/server/access";
import {
  definirAcessoObra,
  listarAcessosObra,
  MemberServiceError,
} from "@features/xgestao/equipe/server/member-service";

/**
 * XG58 (30/12/2026) — quem da equipe da empresa acessa esta obra, pela tela da
 * obra. Só o dono gerencia (as mesmas regras da tela Equipe).
 */
type RouteContext = { params: Promise<{ id: string }> };

const putSchema = z.object({
  membroId: z.string().min(1),
  permissao: z.enum(["visualizar", "editar"]).nullable(),
});

function json(payload: unknown, status = 200) {
  const response = NextResponse.json(payload, { status });
  setNoCacheHeaders(response);
  return response;
}

async function donoDaEmpresa(request: NextRequest) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return { response: guard.error } as const;
  const company = await resolverEmpresaDoUsuario(guard.user.id);
  if (!company) return { response: json({ message: "Acesso ao xgestão não ativo." }, 403) } as const;
  if (company.papel !== "dono") return { response: json({ message: "Somente o dono da empresa gerencia o acesso da equipe." }, 403) } as const;
  return { company } as const;
}

function erro(error: unknown, contexto: string) {
  if (error instanceof MemberServiceError) return json({ message: error.message, ...error.extra }, error.status);
  console.error(`[xgestao/obras/acessos] ${contexto}:`, error);
  return json({ message: "Não foi possível concluir. Tente novamente." }, 500);
}

export async function GET(request: NextRequest, context: RouteContext) {
  const dono = await donoDaEmpresa(request);
  if ("response" in dono) return dono.response;
  const { id } = await context.params;
  try {
    return json({ rows: await listarAcessosObra(dono.company.empreiteiraId, id) });
  } catch (error) {
    return erro(error, "listar");
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const dono = await donoDaEmpresa(request);
  if ("response" in dono) return dono.response;
  const { id } = await context.params;
  const parsed = putSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return json({ message: "Dados inválidos." }, 400);
  try {
    return json({ row: await definirAcessoObra({ empreiteiraId: dono.company.empreiteiraId, obraId: id, ...parsed.data }) });
  } catch (error) {
    return erro(error, "definir");
  }
}
