import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@shared/db/db";
import { obraEtapas, obraTarefas } from "@shared/db/schema";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { recordAudit } from "@features/auth/api/audit";
import { findObraAccess, canAccessObraContrato, canWriteObraArea } from "@features/obras/api/access";
import { descartarArquivos, ehObraXgestao } from "@features/xgestao/server/arquivos-obra";
import {
  ocultarProposta,
  propostaEtapaFields,
  validarServicoTerceirizado,
} from "@features/xgestao/fornecedores/server/proposta-etapa";
import { camposEmConflito, corpoConflito, separarBase } from "@features/xgestao/sincronia/conflito";

const patchSchema = z.object({
  nome: z.string().trim().min(2).max(160).optional(),
  descricao: z.string().trim().max(500).nullable().optional(),
  ordem: z.number().int().min(0).max(999).optional(),
  progresso: z.number().int().min(0).max(100).optional(),
  status: z.enum(["pendente", "em_andamento", "bloqueado", "concluido"]).optional(),
  responsavel: z.string().trim().max(120).nullable().optional(),
  // XG10 — par de datas do Gantt.
  dataInicio: z.string().datetime().nullable().optional(),
  prazo: z.string().datetime().nullable().optional(),
  // Ajustes 09/12 — serviço terceirizado (só obra do xgestão).
  ...propostaEtapaFields,
});

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string; etapaId: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  const { id, etapaId } = await ctx.params;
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
  const [existing] = await db.select().from(obraEtapas).where(and(eq(obraEtapas.id, etapaId), eq(obraEtapas.obraId, id)));
  if (!existing) {
    const r = NextResponse.json({ message: "Etapa não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  const { dados: body, base } = separarBase(await request.json().catch(() => ({})));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    const r = NextResponse.json({ message: "Dados inválidos", errors: parsed.error.flatten() }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  const data = parsed.data;

  /*
   * XG23 — o guard `PROGRESSO_DERIVADO` saiu daqui, e a inversão é deliberada.
   *
   * A XG10 recusava `progresso` em obra própria porque o valor era grandeza
   * derivada: a medição recalculava a etapa como média das tarefas, e um valor
   * digitado criava segunda fonte de verdade. O cliente desfez a premissa:
   *
   *   "eu crio uma etapa, uma tarefa dentro da etapa, aí se eu conclui essa
   *    tarefa, ela conclui a etapa (...) tá uma bagunça (...) tira isso tudo, e
   *    deixa só a etapas, e a etapa deixa com uma barrinha manual mesmo"
   *
   * Não há mais segunda fonte porque a primeira foi desligada: as abas
   * Atualizações e Tarefas saíram da obra própria e o recálculo por média
   * passou a valer só no marketplace (ver `etapaProgressoEhDerivado`). Aqui o
   * valor digitado é o único.
   *
   * Se for restaurar o guard, restaure junto o que o alimentava — senão a
   * etapa fica sem nenhuma forma de ter progresso na obra própria.
   *
   * O gate abaixo permanece: no marketplace o escopo continua do contratante.
   */

  // No marketplace o escopo continua sendo do contratante. Na obra própria do
  // xgestão, o empreiteiro é o dono operacional e pode manter o cronograma.
  if (access.role === "empreiteiro" && access.obra.clienteId !== null) {
    const allowed = ["progresso", "status"] as const;
    for (const k of Object.keys(data)) {
      if (!allowed.includes(k as typeof allowed[number])) {
        const r = NextResponse.json({ message: "Empreiteiro só pode atualizar progresso/status." }, { status: 403 });
        setNoCacheHeaders(r);
        return r;
      }
    }
  }
  const servico = await validarServicoTerceirizado({
    access,
    obraId: id,
    userId: guard.user.id,
    dados: data,
    atual: existing,
  });
  if (!servico.ok) {
    const r = NextResponse.json(servico.body, { status: servico.status });
    setNoCacheHeaders(r);
    return r;
  }
  const updateData: Record<string, unknown> = { updatedAt: new Date(), ...servico.campos };
  if (data.nome !== undefined) updateData.nome = data.nome;
  if (data.descricao !== undefined) updateData.descricao = data.descricao;
  if (data.ordem !== undefined) updateData.ordem = data.ordem;
  if (data.progresso !== undefined) updateData.progresso = data.progresso;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.responsavel !== undefined) updateData.responsavel = data.responsavel;
  if (data.dataInicio !== undefined) updateData.dataInicio = data.dataInicio ? new Date(data.dataInicio) : null;
  if (data.prazo !== undefined) updateData.prazo = data.prazo ? new Date(data.prazo) : null;
  // Auto-coerência: progresso=100 ⇒ status=concluido
  if (data.progresso === 100 && data.status === undefined) updateData.status = "concluido";
  /*
   * XG23 — e o simétrico, que antes não fazia falta.
   *
   * Até agora o único caminho até 100 era a média das tarefas, que escrevia o
   * status junto. Com a barrinha manual, puxar uma etapa de 100% para 80% é um
   * gesto de um segundo — e sem isto ela continuaria marcada "Concluído"
   * exibindo 80% na barra, com o cronograma desenhando a contradição.
   */
  if (
    data.progresso !== undefined &&
    data.progresso < 100 &&
    data.status === undefined &&
    existing.status === "concluido"
  ) {
    updateData.status = data.progresso > 0 ? "em_andamento" : "pendente";
  }
  const gravacao = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM obras WHERE id = ${id} FOR UPDATE`);
    if (base) {
      const [atual] = await tx.select().from(obraEtapas).where(and(eq(obraEtapas.id, etapaId), eq(obraEtapas.obraId, id)));
      const campos = atual ? camposEmConflito(atual, base, data) : [];
      if (campos.length > 0) return { campos };
    }
    const rows = await tx.update(obraEtapas).set(updateData)
      .where(and(eq(obraEtapas.id, etapaId), eq(obraEtapas.obraId, id))).returning();
    if (data.nome !== undefined) {
      await tx.update(obraTarefas)
        .set({ etapa: data.nome, updatedAt: new Date() })
        .where(and(eq(obraTarefas.etapaId, etapaId), eq(obraTarefas.obraId, id)));
    }
    return { linha: rows[0] };
  });
  if ("campos" in gravacao) {
    const r = NextResponse.json(corpoConflito(gravacao.campos!), { status: 409 });
    setNoCacheHeaders(r);
    return r;
  }
  const updated = gravacao.linha;
  if (!updated) {
    // Excluída por outra pessoa entre a leitura e a gravação.
    const r = NextResponse.json({ message: "Etapa não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  // Proposta trocada ou removida: o arquivo antigo sai do banco e do R2, como
  // o contrato da equipe (EMP-12).
  if (servico.arquivoSubstituido) {
    await descartarArquivos([servico.arquivoSubstituido], {
      route: "/api/obras/[id]/etapas/[etapaId]",
      userId: guard.user.id,
    });
  }
  await recordAudit({ actorId: guard.user.id, action: "obras.etapa.update", payload: { obraId: id, etapaId, changes: Object.keys(data) }, request });
  const r = NextResponse.json(canAccessObraContrato(access) ? updated : ocultarProposta(updated));
  setNoCacheHeaders(r);
  return r;
}

export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string; etapaId: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  const { id, etapaId } = await ctx.params;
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
  if (access.role === "empreiteiro" && access.obra.clienteId !== null) {
    const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  let propostaRemovida: string | null = null;
  const removida = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM obras WHERE id = ${id} FOR UPDATE`);
    const [existe] = await tx.select({ id: obraEtapas.id, propostaFileId: obraEtapas.propostaFileId }).from(obraEtapas)
      .where(and(eq(obraEtapas.id, etapaId), eq(obraEtapas.obraId, id)));
    if (!existe) return false;
    propostaRemovida = existe.propostaFileId;
    await tx.update(obraTarefas)
      .set({ etapaId: null, etapa: "Geral", updatedAt: new Date() })
      .where(and(eq(obraTarefas.etapaId, etapaId), eq(obraTarefas.obraId, id)));
    await tx.delete(obraEtapas).where(and(eq(obraEtapas.id, etapaId), eq(obraEtapas.obraId, id)));
    return true;
  });
  if (!removida) {
    const r = NextResponse.json({ message: "Item não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  // A proposta anexada vai junto com a etapa (antes ficaria órfã no R2).
  if (propostaRemovida && ehObraXgestao(access.obra)) {
    await descartarArquivos([propostaRemovida], {
      route: "/api/obras/[id]/etapas/[etapaId]",
      userId: guard.user.id,
    });
  }
  await recordAudit({ actorId: guard.user.id, action: "obras.etapa.delete", payload: { obraId: id, etapaId }, request });
  const r = NextResponse.json({ ok: true });
  setNoCacheHeaders(r);
  return r;
}
