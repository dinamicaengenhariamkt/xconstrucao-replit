import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@shared/db/db";
import { obraEtapas } from "@shared/db/schema";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { recordAudit } from "@features/auth/api/audit";
import { findObraAccess, canAccessObraArea, canAccessObraContrato, canWriteObraArea } from "@features/obras/api/access";
import {
  listarEtapasComServico,
  ocultarProposta,
  propostaEtapaFields,
  validarServicoTerceirizado,
} from "@features/xgestao/fornecedores/server/proposta-etapa";
import { comEnvioUnico } from "@features/xgestao/sincronia/server/envio-unico";

const createSchema = z.object({
  nome: z.string().trim().min(2).max(160),
  descricao: z.string().trim().max(500).optional().nullable(),
  ordem: z.number().int().min(0).max(999).optional(),
  responsavel: z.string().trim().max(120).optional().nullable(),
  // XG10 — par de datas do Gantt (início e fim previstos da etapa).
  dataInicio: z.string().datetime().optional().nullable(),
  prazo: z.string().datetime().optional().nullable(),
  // Ajustes 09/12 — serviço terceirizado (só obra do xgestão).
  ...propostaEtapaFields,
});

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
  if (!canAccessObraArea(access, "cronograma")) {
    const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  // Ajustes 09/12 — junto vêm o nome do fornecedor e a proposta; valor e anexo
  // só para quem vê o contrato da obra.
  const rows = await listarEtapasComServico(id, canAccessObraContrato(access));
  const r = NextResponse.json({ rows });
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
  if (!canWriteObraArea(access, "cronograma")) {
    const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  // Marketplace: escopo continua exclusivo do contratante/admin. O xgestão
  // libera a etapa para a obra própria, identificada sem contratante.
  if (access.role === "empreiteiro" && access.obra.clienteId !== null) {
    const r = NextResponse.json({ message: "Apenas o contratante pode criar etapas." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  const body = await request.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    const r = NextResponse.json({ message: "Dados inválidos", errors: parsed.error.flatten() }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  const { nome, descricao, ordem, responsavel, dataInicio, prazo } = parsed.data;
  const servico = await validarServicoTerceirizado({
    access,
    obraId: id,
    userId: guard.user.id,
    dados: parsed.data,
  });
  if (!servico.ok) {
    const r = NextResponse.json(servico.body, { status: servico.status });
    setNoCacheHeaders(r);
    return r;
  }
  const [created] = await db.insert(obraEtapas).values({
    obraId: id,
    nome,
    descricao: descricao ?? null,
    ordem: ordem ?? 0,
    responsavel: responsavel ?? null,
    dataInicio: dataInicio ? new Date(dataInicio) : null,
    prazo: prazo ? new Date(prazo) : null,
    ...servico.campos,
  }).returning();
  await recordAudit({ actorId: guard.user.id, action: "obras.etapa.create", payload: { obraId: id, etapaId: created.id, nome }, request });
  const r = NextResponse.json(canAccessObraContrato(access) ? created : ocultarProposta(created), { status: 201 });
  setNoCacheHeaders(r);
  return r;
}
