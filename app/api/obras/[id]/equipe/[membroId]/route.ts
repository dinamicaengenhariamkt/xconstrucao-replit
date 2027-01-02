import { NextRequest, NextResponse } from "next/server";
import { dinheiroApiValido } from "@features/xgestao/lib/dinheiro";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@shared/db/db";
import { obraEquipe, userFiles, xgestaoFornecedores } from "@shared/db/schema";
import { contextoFornecedores } from "@features/xgestao/fornecedores/server/fornecedor-service";
import { deleteObject } from "@shared/lib/storage";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { recordAudit } from "@features/auth/api/audit";
import { findObraAccess, canAccessObraContrato, canWriteObraArea } from "@features/obras/api/access";
import { ocultarContratoMembro } from "@features/obras/api/equipe-contrato-visibilidade";
import { contratoFields } from "@features/obras/api/equipe-contrato-schema";
import { validarContratoMembro } from "@features/obras/api/validar-contrato-membro";
import { empresaPrestadorFields, resolverEmpresaPrestador } from "@features/xgestao/fornecedores/server/vinculo-equipe";
import { descartarArquivos, ehObraXgestao } from "@features/xgestao/server/arquivos-obra";
import { corpoConflito, separarBase } from "@features/xgestao/sincronia/conflito";
import { atualizarSemConflito } from "@features/xgestao/sincronia/server/atualizar";

// Sem `superRefine` aqui de propósito: num PATCH parcial ele só enxergaria o
// que veio no corpo. Se o membro já tem arquivo e chega um patch com só o link,
// a combinação proibida passaria. A checagem roda abaixo, sobre o estado final.
const patchSchema = z.object({
  nome: z.string().trim().min(1).max(120).optional(),
  papel: z.string().trim().max(120).optional(),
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
});

export async function PATCH(
  request: NextRequest,
  ctx: { params: Promise<{ id: string; membroId: string }> },
) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  const { id, membroId } = await ctx.params;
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
  const [existing] = await db
    .select()
    .from(obraEquipe)
    .where(and(eq(obraEquipe.id, membroId), eq(obraEquipe.obraId, id)));
  if (!existing) {
    const r = NextResponse.json({ message: "Membro não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  const { dados: corpo, base } = separarBase(await request.json().catch(() => ({})));
  const parsed = patchSchema.safeParse(corpo);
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
  // EMP-06 — PIX, valor e contrato do prestador são dado financeiro. Membro sem
  // acesso ao contrato da obra não os grava (o modal já não os envia para ele).
  const podeVerContrato = canAccessObraContrato(access);
  const mexeNoContrato = (["pixChave", "valorContrato", "contratoFileId", "contratoLinkUrl"] as const)
    .some((campo) => data[campo] !== undefined);
  if (mexeNoContrato && !podeVerContrato) {
    const r = NextResponse.json({ message: "Sem permissão para alterar o contrato do prestador." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  if (access.obra.clienteId === null && data.valorContrato != null && !dinheiroApiValido(data.valorContrato)) {
    const r = NextResponse.json({ message: "Informe o contrato com no máximo duas casas decimais." }, { status: 400 });
    setNoCacheHeaders(r);
    return r;
  }

  // XG22 — "arquivo OU link" vale sobre o resultado da edição, não sobre o
  // pedaço enviado: quem já tem PDF anexado e manda só o link ficaria com os
  // dois. `undefined` mantém o que está lá; `null` limpa.
  const contratoFileFinal =
    data.contratoFileId !== undefined ? data.contratoFileId : existing.contratoFileId;
  const contratoLinkFinal =
    data.contratoLinkUrl !== undefined ? data.contratoLinkUrl : existing.contratoLinkUrl;
  if (contratoFileFinal && contratoLinkFinal) {
    const r = NextResponse.json(
      { message: "Envie um arquivo OU informe um link do contrato, não os dois." },
      { status: 400 },
    );
    setNoCacheHeaders(r);
    return r;
  }
  if (contratoLinkFinal && !/^https?:\/\//i.test(contratoLinkFinal)) {
    const r = NextResponse.json(
      { message: "O link precisa começar com http:// ou https://." },
      { status: 400 },
    );
    setNoCacheHeaders(r);
    return r;
  }
  // Só revalida o arquivo quando ele mudou nesta edição — o que já estava
  // vinculado passou por aqui na criação.
  if (data.contratoFileId) {
    const erroContrato = await validarContratoMembro(data.contratoFileId, guard.user.id);
    if (erroContrato) {
      const r = NextResponse.json({ message: erroContrato }, { status: 400 });
      setNoCacheHeaders(r);
      return r;
    }
  }

  // Ajustes 09/12 — empresa do prestador e vínculo com o cadastro.
  const vinculo = await resolverEmpresaPrestador({
    obra: access.obra,
    userId: guard.user.id,
    dados: data,
    podeVerContrato,
    atual: existing,
  });
  if (!vinculo.ok) {
    const r = NextResponse.json({ message: vinculo.message }, { status: vinculo.status });
    setNoCacheHeaders(r);
    return r;
  }
  const { empresa: _empresa, documento: _documento, fornecedorCatalogoId: _catalogo, salvarNoCadastro: _salvar, ...dadosBasicos } = data;
  const updateData: Record<string, unknown> = { updatedAt: new Date(), ...vinculo.campos };
  for (const k of Object.keys(dadosBasicos) as (keyof typeof dadosBasicos)[]) {
    if (dadosBasicos[k] !== undefined) updateData[k] = dadosBasicos[k];
  }
  // `numeric` vai como string para o driver; o zod entregou number.
  if (data.valorContrato !== undefined) {
    updateData.valorContrato = data.valorContrato == null ? null : String(data.valorContrato);
  }
  const gravacao = await atualizarSemConflito({ tabela: obraEquipe, id: membroId, set: updateData, base, enviado: data });
  if ("conflito" in gravacao || !gravacao.linha) {
    const r = "conflito" in gravacao
      ? NextResponse.json(corpoConflito(gravacao.conflito), { status: 409 })
      : NextResponse.json({ message: "Membro não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  const updated = gravacao.linha;
  // XG60 (decisão do Ramon, 01/01/2027) — contato que veio do cadastro de
  // fornecedores: editar na obra atualiza a ficha do cadastro também. Só os
  // campos que mudaram nesta edição, só para quem gerencia fornecedores e só
  // na ficha da própria empresa. Falha aqui não desfaz a edição da obra.
  let cadastroAtualizado = false;
  if (ehObraXgestao(access.obra) && updated.fornecedorCatalogoId) {
    try {
      const ctxF = await contextoFornecedores(guard.user.id);
      if (ctxF?.podeGerenciar) {
        const espelho: Record<string, unknown> = {};
        const campos = ["nome", "telefone", "email", "registro", "pixChave", "empresa", "documento"] as const;
        for (const campo of campos) {
          if ((data as Record<string, unknown>)[campo] !== undefined) espelho[campo] = (updated as Record<string, unknown>)[campo] ?? null;
        }
        if (typeof espelho.nome === "string" && espelho.nome.trim() === "") delete espelho.nome;
        if (Object.keys(espelho).length > 0) {
          const feito = await db
            .update(xgestaoFornecedores)
            .set({ ...espelho, updatedAt: new Date() })
            .where(and(eq(xgestaoFornecedores.id, updated.fornecedorCatalogoId), eq(xgestaoFornecedores.empreiteiraId, ctxF.empreiteiraId)))
            .returning({ id: xgestaoFornecedores.id });
          cadastroAtualizado = feito.length > 0;
        }
      }
    } catch (error) {
      console.error("[obras/equipe] erro ao atualizar o cadastro do fornecedor:", error);
    }
  }
  // EMP-12 — contrato trocado ou removido numa obra do xgestão: o arquivo
  // antigo sai do banco e do R2 (antes ficava órfão, ocupando a quota).
  if (
    ehObraXgestao(access.obra) &&
    data.contratoFileId !== undefined &&
    existing.contratoFileId &&
    existing.contratoFileId !== updated.contratoFileId
  ) {
    await descartarArquivos([existing.contratoFileId], {
      route: "/api/obras/[id]/equipe/[membroId]",
      userId: guard.user.id,
    });
  }
  await recordAudit({
    actorId: guard.user.id,
    action: "obras.equipe.update",
    payload: { obraId: id, membroId, changes: Object.keys(data), cadastroAtualizado },
    request,
  });
  const resposta = podeVerContrato ? updated : ocultarContratoMembro(updated);
  const r = NextResponse.json({ ...resposta, cadastroAtualizado });
  setNoCacheHeaders(r);
  return r;
}

export async function DELETE(
  request: NextRequest,
  ctx: { params: Promise<{ id: string; membroId: string }> },
) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  const { id, membroId } = await ctx.params;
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
  // XG22 — descobre o contrato antes de apagar a linha: depois do DELETE não há
  // mais como saber qual arquivo ficou órfão no bucket.
  const [alvo] = await db
    .select({ contratoFileId: obraEquipe.contratoFileId, bucketKey: userFiles.bucketKey })
    .from(obraEquipe)
    .leftJoin(userFiles, eq(userFiles.id, obraEquipe.contratoFileId))
    .where(and(eq(obraEquipe.id, membroId), eq(obraEquipe.obraId, id)));
  if (!alvo) {
    const r = NextResponse.json({ message: "Item não encontrado" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }

  await db.delete(obraEquipe).where(and(eq(obraEquipe.id, membroId), eq(obraEquipe.obraId, id)));

  // Mesmo encadeamento do DELETE de anexos da obra: soft-delete no banco (fonte
  // de verdade) e remoção do objeto em best-effort.
  if (alvo?.contratoFileId) {
    await db
      .update(userFiles)
      .set({ deletedAt: new Date() })
      .where(eq(userFiles.id, alvo.contratoFileId));
    if (alvo.bucketKey) {
      try {
        await deleteObject(alvo.bucketKey);
      } catch {
        // best-effort: o arquivo pode já ter sumido do R2 — o banco manda.
      }
    }
  }

  await recordAudit({
    actorId: guard.user.id,
    action: "obras.equipe.delete",
    payload: { obraId: id, membroId, contratoFileId: alvo?.contratoFileId ?? null },
    request,
  });
  const r = NextResponse.json({ ok: true });
  setNoCacheHeaders(r);
  return r;
}
