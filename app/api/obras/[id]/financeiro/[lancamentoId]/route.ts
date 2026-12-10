import { NextRequest, NextResponse } from "next/server";
import { dinheiroApiValido } from "@features/xgestao/lib/dinheiro";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@shared/db/db";
import { financeiro } from "@shared/db/schema";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { recordAudit } from "@features/auth/api/audit";
import {
  findObraAccess,
  canAccessObraFinanceCategory,
  canWriteObraArea,
} from "@features/obras/api/access";
import { LANCAMENTO_CATEGORIAS } from "@features/financeiro/lancamentos";
import { validarComprovante } from "@features/financeiro/api/validar-comprovante";
import { resolverFornecedor } from "@features/financeiro/api/resolver-fornecedor";
import { corpoConflito, separarBase } from "@features/xgestao/sincronia/conflito";
import { atualizarSemConflito } from "@features/xgestao/sincronia/server/atualizar";

/**
 * XG10 — edição e exclusão de um lançamento da obra. O cliente pediu para
 * "na própria tab adicionarmos e editarmos", em vez de ter que apagar e
 * relançar quando erra um valor ou a descrição.
 *
 * O `tipo` é deliberadamente imutável: trocar entrada por saída inverteria o
 * sinal no caixa e exigiria mexer em recebedor/pagador. Para isso, exclua e
 * lance de novo.
 */

const patchSchema = z
  .object({
    categoria: z.enum(LANCAMENTO_CATEGORIAS).nullable().optional(),
    descricao: z.string().trim().min(2).max(500).optional(),
    valor: z.number().positive().max(999_999_999).optional(),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato AAAA-MM-DD").optional(),
    comprovanteFileId: z.string().uuid().nullable().optional(),
    // XG20 — trocar o beneficiário da saída. `null` em ambos limpa o vínculo.
    fornecedorId: z.string().uuid().nullable().optional(),
    fornecedorNome: z.string().trim().max(80).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nada para atualizar." });

/** Carrega o lançamento garantindo que ele pertence à obra da URL. */
async function carregarLancamento(obraId: string, lancamentoId: string) {
  const [row] = await db
    .select()
    .from(financeiro)
    .where(
      and(
        eq(financeiro.id, lancamentoId),
        eq(financeiro.obraId, obraId),
        eq(financeiro.escopo, "obra"),
      ),
    );
  return row ?? null;
}

async function autorizar(request: NextRequest, obraId: string) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return { error: guard.error as NextResponse, userId: null, access: null };

  const access = await findObraAccess(obraId, { id: guard.user.id, role: guard.user.role });
  if (!access) {
    const r = NextResponse.json({ message: "Obra não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return { error: r, userId: null, access: null };
  }
  if (!canWriteObraArea(access, "financeiro")) {
    const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    setNoCacheHeaders(r);
    return { error: r, userId: null, access: null };
  }
  return { error: null, userId: guard.user.id, access };
}

export async function PATCH(
  request: NextRequest,
  ctx: { params: Promise<{ id: string; lancamentoId: string }> },
) {
  const { id, lancamentoId } = await ctx.params;
  const auth = await autorizar(request, id);
  if (auth.error) return auth.error;

  const existing = await carregarLancamento(id, lancamentoId);
  if (!existing) {
    const r = NextResponse.json({ message: "Lançamento não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (!canAccessObraFinanceCategory(auth.access!, existing.categoria)) {
    const r = NextResponse.json({ message: "Lançamento não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }

  // Lançamento vindo de medição ou de webhook tem origem própria; editar aqui
  // criaria divergência com a fonte que o gerou.
  if (existing.medicaoId || existing.origemId) {
    const r = NextResponse.json(
      { message: "Lançamento gerado automaticamente não pode ser editado." },
      { status: 409 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  const { dados: body, base } = separarBase(await request.json().catch(() => ({})));
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    const r = NextResponse.json(
      { message: "Dados inválidos", errors: parsed.error.flatten() },
      { status: 400 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  const data = parsed.data;
  if (
    auth.access!.obra.clienteId === null && auth.access!.obra.empreiteiraId !== null &&
    data.valor !== undefined && !dinheiroApiValido(data.valor)
  ) {
    const r = NextResponse.json({ message: "Informe um valor com no máximo duas casas decimais." }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  if (data.categoria !== undefined && existing.tipo === "entrada" && data.categoria !== null) {
    const r = NextResponse.json({ message: "Entrada não tem categoria de despesa." }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  if (data.categoria === null && existing.tipo === "saida") {
    const r = NextResponse.json({ message: "Saída precisa de categoria." }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }
  if (data.categoria !== undefined &&
      !canAccessObraFinanceCategory(auth.access!, data.categoria ?? null)) {
    const r = NextResponse.json({ message: "Sem permissão para esta categoria financeira." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }

  // O comprovante já vinculado passou pela validação quando entrou. Reenviar o
  // mesmo id (o modal sempre manda o campo) não pode exigir que quem edita seja
  // quem enviou: o gestor edita o lançamento do colaborador sem trocar a nota.
  const comprovanteMudou =
    data.comprovanteFileId !== undefined && data.comprovanteFileId !== existing.comprovanteFileId;
  const erroComprovante = comprovanteMudou
    ? await validarComprovante(data.comprovanteFileId, auth.userId!)
    : null;
  if (erroComprovante) {
    const r = NextResponse.json({ message: erroComprovante }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }

  // Beneficiário só é reavaliado quando o PATCH o menciona: num patch parcial,
  // campo ausente significa "não mexa", não "apague".
  const mexeNoFornecedor = data.fornecedorId !== undefined || data.fornecedorNome !== undefined;
  let fornecedor: { fornecedorId: string | null; fornecedorNome: string | null } | null = null;
  if (mexeNoFornecedor) {
    const resolvido = await resolverFornecedor({
      tipo: existing.tipo,
      obraId: id,
      fornecedorId: data.fornecedorId,
      fornecedorNome: data.fornecedorNome,
    });
    if ("erro" in resolvido) {
      const r = NextResponse.json({ message: resolvido.erro }, { status: 400 });
      setNoCacheHeaders(r);
      return r;
    }
    fornecedor = resolvido;
  }

  const updateData: Partial<typeof financeiro.$inferInsert> = {};
  if (data.categoria !== undefined) updateData.categoria = data.categoria;
  if (data.descricao !== undefined) updateData.descricao = data.descricao;
  if (data.valor !== undefined) updateData.valor = String(data.valor);
  if (data.data !== undefined) {
    updateData.data = data.data;
    updateData.dataPagamento = data.data;
  }
  if (data.comprovanteFileId !== undefined) updateData.comprovanteFileId = data.comprovanteFileId;
  if (fornecedor) {
    updateData.fornecedorId = fornecedor.fornecedorId;
    updateData.fornecedorNome = fornecedor.fornecedorNome;
  }

  const gravacao = await atualizarSemConflito({
    tabela: financeiro,
    id: lancamentoId,
    set: updateData,
    base,
    enviado: data,
    // Com membro escolhido, o nome gravado é cópia do cadastro dele, não algo digitado.
    projetar: (l) => ({ ...l, fornecedorNome: l.fornecedorId ? null : l.fornecedorNome }),
  });
  if ("conflito" in gravacao || !gravacao.linha) {
    const r = "conflito" in gravacao
      ? NextResponse.json(corpoConflito(gravacao.conflito), { status: 409 })
      : NextResponse.json({ message: "Lançamento não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  const updated = gravacao.linha;

  await recordAudit({
    actorId: auth.userId!,
    action: "obras.financeiro.update",
    payload: { obraId: id, lancamentoId, changes: Object.keys(data) },
    request,
  });

  const r = NextResponse.json(updated);
  setNoCacheHeaders(r);
  return r;
}

export async function DELETE(
  request: NextRequest,
  ctx: { params: Promise<{ id: string; lancamentoId: string }> },
) {
  const { id, lancamentoId } = await ctx.params;
  const auth = await autorizar(request, id);
  if (auth.error) return auth.error;

  const existing = await carregarLancamento(id, lancamentoId);
  if (!existing) {
    const r = NextResponse.json({ message: "Lançamento não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (!canAccessObraFinanceCategory(auth.access!, existing.categoria)) {
    const r = NextResponse.json({ message: "Lançamento não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (existing.medicaoId || existing.origemId) {
    const r = NextResponse.json(
      { message: "Lançamento gerado automaticamente não pode ser excluído." },
      { status: 409 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  await db.delete(financeiro).where(eq(financeiro.id, lancamentoId));

  await recordAudit({
    actorId: auth.userId!,
    action: "obras.financeiro.delete",
    payload: { obraId: id, lancamentoId },
    request,
  });

  const r = NextResponse.json({ ok: true });
  setNoCacheHeaders(r);
  return r;
}
