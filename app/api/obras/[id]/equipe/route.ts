import { NextRequest, NextResponse } from "next/server";
import { dinheiroApiValido } from "@features/xgestao/lib/dinheiro";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@shared/db/db";
import { obraEquipe } from "@shared/db/schema";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { recordAudit } from "@features/auth/api/audit";
import { findObraAccess, canAccessObraArea, canAccessObraContrato, canWriteObraArea } from "@features/obras/api/access";
import { ocultarContratoMembro } from "@features/obras/api/equipe-contrato-visibilidade";
import { contratoFields, refineContrato } from "@features/obras/api/equipe-contrato-schema";
import { validarContratoMembro } from "@features/obras/api/validar-contrato-membro";
import { empresaPrestadorFields, resolverEmpresaPrestador } from "@features/xgestao/fornecedores/server/vinculo-equipe";
import { comEnvioUnico } from "@features/xgestao/sincronia/server/envio-unico";

const createSchema = z
  .object({
    nome: z.string().trim().min(1).max(120),
    papel: z.string().trim().max(120).optional().default(""),
    tipo: z.enum(["contratante", "engenheiro", "mestre", "equipe", "material"]).optional(),
    cor: z.string().trim().max(40).optional(),
    telefone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().max(160).nullable().optional(),
    registro: z.string().trim().max(80).nullable().optional(),
    membros: z.string().trim().max(240).nullable().optional(),
    ativo: z.boolean().optional(),
    permissao: z.enum(["visualizar", "editar", "admin"]).nullable().optional(),
    ...contratoFields,
    ...empresaPrestadorFields,
  })
  .superRefine(refineContrato);

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  const { id } = await ctx.params;
  const access = await findObraAccess(id, { id: guard.user.id, role: guard.user.role });
  if (!access) {
    const r = NextResponse.json({ message: "Obra não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (!canAccessObraArea(access, "equipe")) {
    const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  const rows = await db
    .select()
    .from(obraEquipe)
    .where(eq(obraEquipe.obraId, id))
    .orderBy(asc(obraEquipe.createdAt));
  // EMP-06 — PIX, valor e contrato só para quem vê o contrato da obra.
  const r = NextResponse.json({
    rows: canAccessObraContrato(access) ? rows : rows.map(ocultarContratoMembro),
  });
  setNoCacheHeaders(r);
  return r;
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return comEnvioUnico(request, () => criar(request, ctx));
}

async function criar(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  const { id } = await ctx.params;
  const access = await findObraAccess(id, { id: guard.user.id, role: guard.user.role });
  if (!access) {
    const r = NextResponse.json({ message: "Obra não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (!canWriteObraArea(access, "equipe")) {
    const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  const parsed = createSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    const r = NextResponse.json(
      { message: "Dados inválidos", errors: parsed.error.flatten() },
      { status: 400 },
    );
    setNoCacheHeaders(r);
    return r;
  }
  const data = parsed.data;
  // "Material" (loja, fornecedor) só existe na obra do xgestão.
  if (data.tipo === "material" && access.obra.clienteId !== null) {
    const r = NextResponse.json({ message: "Dados inválidos" }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  if (access.obra.clienteId === null && data.valorContrato != null && !dinheiroApiValido(data.valorContrato)) {
    const r = NextResponse.json({ message: "Informe o contrato com no máximo duas casas decimais." }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  // XG22 — o arquivo do contrato precisa ser de quem o anexa; sem isto, um
  // `fileId` alheio criaria FK entre tenants.
  const erroContrato = await validarContratoMembro(data.contratoFileId, guard.user.id);
  if (erroContrato) {
    const r = NextResponse.json({ message: erroContrato }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  // Ajustes 09/12 — empresa do prestador e vínculo com o cadastro de
  // fornecedores. No marketplace os campos são descartados.
  const vinculo = await resolverEmpresaPrestador({
    obra: access.obra,
    userId: guard.user.id,
    dados: data,
    podeVerContrato: canAccessObraContrato(access),
  });
  if (!vinculo.ok) {
    const r = NextResponse.json({ message: vinculo.message }, { status: vinculo.status });
    setNoCacheHeaders(r);
    return r;
  }
  const [created] = await db
    .insert(obraEquipe)
    .values({
      obraId: id,
      nome: data.nome,
      papel: data.papel ?? "",
      tipo: data.tipo ?? "equipe",
      cor: data.cor ?? "bg-primary",
      telefone: data.telefone ?? null,
      email: data.email ?? null,
      registro: data.registro ?? null,
      membros: data.membros ?? null,
      ativo: data.ativo ?? true,
      permissao: data.permissao ?? null,
      pixChave: data.pixChave ?? null,
      // `numeric` chega como string no driver; `String()` evita perda de
      // precisão que o float faria no caminho.
      valorContrato: data.valorContrato == null ? null : String(data.valorContrato),
      contratoFileId: data.contratoFileId ?? null,
      contratoLinkUrl: data.contratoLinkUrl ?? null,
      empresa: vinculo.campos.empresa ?? null,
      documento: vinculo.campos.documento ?? null,
      fornecedorCatalogoId: vinculo.campos.fornecedorCatalogoId ?? null,
    })
    .returning();
  await recordAudit({
    actorId: guard.user.id,
    action: "obras.equipe.create",
    payload: { obraId: id, membroId: created.id, nome: created.nome },
    request,
  });
  const r = NextResponse.json(created, { status: 201 });
  setNoCacheHeaders(r);
  return r;
}
