import 'server-only';

import { and, asc, eq, ilike, inArray, or } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { obraEquipe, obras, xgestaoFornecedores, type XgestaoFornecedor } from '@shared/db/schema';
import { resolverEmpresaDoUsuario, type PapelEmpresa } from '@features/xgestao/equipe/server/access';
import { erroEscritaEmpresa } from '@features/xgestao/server/plano-empresa';
import type { FornecedorApi, FornecedorInput } from '../schema';
import { ConflitoEdicaoError } from '@features/xgestao/sincronia/conflito';
import { atualizarSemConflito } from '@features/xgestao/sincronia/server/atualizar';

/**
 * Cadastro de fornecedores da empresa xgestão (ajustes 09/12/2026).
 *
 * Quem lê: qualquer membro ativo da empresa (o colaborador precisa da lista
 * para escolher o prestador na obra). Quem grava: dono e gestor. A chave PIX é
 * dado de pagamento e só vai para quem grava, a mesma linha que a equipe da
 * obra segue com o contrato do prestador (EMP-06).
 *
 * Toda consulta filtra por `empreiteira_id`: o id de um fornecedor de outra
 * empresa responde como inexistente (404), nunca como proibido.
 */
export class FornecedorServiceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface ContextoFornecedores {
  empreiteiraId: string;
  papel: PapelEmpresa;
  podeGerenciar: boolean;
}

export async function contextoFornecedores(userId: string): Promise<ContextoFornecedores | null> {
  const empresa = await resolverEmpresaDoUsuario(userId);
  if (!empresa) return null;
  return {
    empreiteiraId: empresa.empreiteiraId,
    papel: empresa.papel,
    podeGerenciar: empresa.papel === 'dono' || empresa.papel === 'gestor',
  };
}

export function paraApi(row: XgestaoFornecedor, incluirPix: boolean): FornecedorApi {
  const base: FornecedorApi = {
    id: row.id,
    nome: row.nome,
    empresa: row.empresa,
    documento: row.documento,
    telefone: row.telefone,
    email: row.email,
    servico: row.servico,
    registro: row.registro,
    observacao: row.observacao,
    ativo: row.ativo,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  return incluirPix ? { ...base, pixChave: row.pixChave } : base;
}

export async function listarFornecedores(
  empreiteiraId: string,
  opts: { busca?: string | null } = {},
): Promise<XgestaoFornecedor[]> {
  const termo = opts.busca?.trim();
  const filtroBusca = termo
    ? or(
        ilike(xgestaoFornecedores.nome, `%${escaparLike(termo)}%`),
        ilike(xgestaoFornecedores.empresa, `%${escaparLike(termo)}%`),
        ilike(xgestaoFornecedores.servico, `%${escaparLike(termo)}%`),
      )
    : undefined;
  return db
    .select()
    .from(xgestaoFornecedores)
    .where(filtroBusca
      ? and(eq(xgestaoFornecedores.empreiteiraId, empreiteiraId), filtroBusca)
      : eq(xgestaoFornecedores.empreiteiraId, empreiteiraId))
    .orderBy(asc(xgestaoFornecedores.nome))
    .limit(500);
}

/**
 * XG60 — em quais obras cada fornecedor está hoje (contato ativo na equipe da
 * obra). Alimenta o aviso de "Desativar" e "Excluir" no cadastro.
 */
export async function obrasDosFornecedores(
  empreiteiraId: string,
  ids: string[],
): Promise<Map<string, Array<{ id: string; nome: string }>>> {
  const mapa = new Map<string, Array<{ id: string; nome: string }>>();
  if (ids.length === 0) return mapa;
  const linhas = await db
    .selectDistinct({ fornecedorId: obraEquipe.fornecedorCatalogoId, id: obras.id, nome: obras.nome })
    .from(obraEquipe)
    .innerJoin(obras, eq(obras.id, obraEquipe.obraId))
    .innerJoin(xgestaoFornecedores, eq(xgestaoFornecedores.id, obraEquipe.fornecedorCatalogoId))
    .where(and(
      inArray(obraEquipe.fornecedorCatalogoId, ids),
      eq(obraEquipe.ativo, true),
      eq(xgestaoFornecedores.empreiteiraId, empreiteiraId),
    ))
    .orderBy(asc(obras.nome));
  for (const l of linhas) {
    if (!l.fornecedorId) continue;
    const lista = mapa.get(l.fornecedorId) ?? [];
    lista.push({ id: l.id, nome: l.nome });
    mapa.set(l.fornecedorId, lista);
  }
  return mapa;
}

/** `%` e `_` digitados na busca valem como texto, não como curinga. */
function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function buscarFornecedorDaEmpresa(
  empreiteiraId: string,
  id: string,
): Promise<XgestaoFornecedor | null> {
  const [row] = await db
    .select()
    .from(xgestaoFornecedores)
    .where(and(eq(xgestaoFornecedores.id, id), eq(xgestaoFornecedores.empreiteiraId, empreiteiraId)));
  return row ?? null;
}

async function exigirEscrita(empreiteiraId: string): Promise<void> {
  const erro = await erroEscritaEmpresa(empreiteiraId);
  if (erro) throw new FornecedorServiceError(erro, 403);
}

function ehDocumentoDuplicado(erro: unknown): boolean {
  const e = erro as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}

const MENSAGEM_DUPLICADO = 'Já existe um fornecedor com este CNPJ/CPF no cadastro.';

export async function criarFornecedor(
  empreiteiraId: string,
  userId: string,
  input: FornecedorInput,
): Promise<XgestaoFornecedor> {
  await exigirEscrita(empreiteiraId);
  try {
    const [row] = await db
      .insert(xgestaoFornecedores)
      .values({
        empreiteiraId,
        criadoPorUserId: userId,
        nome: input.nome,
        empresa: input.empresa ?? null,
        documento: input.documento ?? null,
        telefone: input.telefone ?? null,
        email: input.email ?? null,
        servico: input.servico ?? null,
        pixChave: input.pixChave ?? null,
        registro: input.registro ?? null,
        observacao: input.observacao ?? null,
      })
      .returning();
    return row;
  } catch (erro) {
    if (ehDocumentoDuplicado(erro)) throw new FornecedorServiceError(MENSAGEM_DUPLICADO, 409);
    throw erro;
  }
}

export async function atualizarFornecedor(
  empreiteiraId: string,
  id: string,
  patch: Partial<FornecedorInput>,
  base: Record<string, unknown> | null = null,
): Promise<XgestaoFornecedor> {
  await exigirEscrita(empreiteiraId);
  const existente = await buscarFornecedorDaEmpresa(empreiteiraId, id);
  if (!existente) throw new FornecedorServiceError('Fornecedor não encontrado.', 404);
  const dados: Partial<typeof xgestaoFornecedores.$inferInsert> = { updatedAt: new Date() };
  for (const [campo, valor] of Object.entries(patch)) {
    if (valor !== undefined) (dados as Record<string, unknown>)[campo] = valor;
  }
  try {
    // A empresa já foi conferida acima, e `empreiteira_id` nunca muda.
    const gravacao = await atualizarSemConflito({ tabela: xgestaoFornecedores, id, set: dados, base, enviado: patch });
    if ('conflito' in gravacao) throw new ConflitoEdicaoError(gravacao.conflito);
    if (!gravacao.linha) throw new FornecedorServiceError('Fornecedor não encontrado.', 404);
    return gravacao.linha;
  } catch (erro) {
    if (ehDocumentoDuplicado(erro)) throw new FornecedorServiceError(MENSAGEM_DUPLICADO, 409);
    throw erro;
  }
}

/** XG58 — desativa ou reativa no cadastro, sem apagar nada. */
export async function definirAtivoFornecedor(empreiteiraId: string, id: string, ativo: boolean): Promise<XgestaoFornecedor> {
  await exigirEscrita(empreiteiraId);
  const [linha] = await db
    .update(xgestaoFornecedores)
    .set({ ativo, updatedAt: new Date() })
    .where(and(eq(xgestaoFornecedores.id, id), eq(xgestaoFornecedores.empreiteiraId, empreiteiraId)))
    .returning();
  if (!linha) throw new FornecedorServiceError('Fornecedor não encontrado.', 404);
  return linha;
}

/**
 * Apaga do cadastro. Quem já está na equipe de alguma obra continua lá: a FK
 * `obra_equipe.fornecedor_catalogo_id` é `ON DELETE SET NULL`.
 */
export async function excluirFornecedor(empreiteiraId: string, id: string): Promise<void> {
  await exigirEscrita(empreiteiraId);
  const apagados = await db
    .delete(xgestaoFornecedores)
    .where(and(eq(xgestaoFornecedores.id, id), eq(xgestaoFornecedores.empreiteiraId, empreiteiraId)))
    .returning({ id: xgestaoFornecedores.id });
  if (apagados.length === 0) throw new FornecedorServiceError('Fornecedor não encontrado.', 404);
}
