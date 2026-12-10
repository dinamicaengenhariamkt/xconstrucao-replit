import 'server-only';

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@shared/db/db';
import { xgestaoFornecedores } from '@shared/db/schema';
import { ehObraXgestao } from '@features/xgestao/server/arquivos-obra';
import { normalizarDocumento } from '../documento';
import {
  buscarFornecedorDaEmpresa,
  contextoFornecedores,
  criarFornecedor,
  FornecedorServiceError,
} from './fornecedor-service';

/**
 * Empresa do prestador na equipe da obra (ajustes 09/12/2026, item 5).
 *
 * Campos extras do POST/PATCH de `/api/obras/:id/equipe`. Só valem na obra do
 * xgestão: no marketplace são descartados, para o contrato daquela API não
 * mudar.
 */
export const empresaPrestadorFields = {
  empresa: z.string().trim().max(160).nullable().optional(),
  documento: z.string().trim().max(24).nullable().optional(),
  fornecedorCatalogoId: z.string().trim().min(8).max(64).nullable().optional(),
  /** Cria (ou reaproveita, pelo CNPJ/CPF) a ficha no cadastro da empresa. */
  salvarNoCadastro: z.boolean().optional(),
};

export interface DadosPrestador {
  nome?: string;
  papel?: string;
  telefone?: string | null;
  email?: string | null;
  registro?: string | null;
  pixChave?: string | null;
  empresa?: string | null;
  documento?: string | null;
  fornecedorCatalogoId?: string | null;
  salvarNoCadastro?: boolean;
}

export type ResultadoVinculo =
  | { ok: true; campos: { empresa?: string | null; documento?: string | null; fornecedorCatalogoId?: string | null } }
  | { ok: false; status: number; message: string };

/**
 * Valida e resolve os campos da empresa do prestador.
 *
 * - `documento` vira só dígitos; CNPJ/CPF inválido é 400.
 * - `fornecedorCatalogoId` precisa ser do cadastro da empresa dona da obra.
 *   De outra empresa responde como inexistente (anti-IDOR).
 * - `salvarNoCadastro` exige dono ou gestor da empresa dona da obra. Se o
 *   documento já está no cadastro, liga a essa ficha em vez de duplicar.
 *
 * `atual` é o membro antes do PATCH (o vínculo existente não é recriado).
 */
export async function resolverEmpresaPrestador(args: {
  obra: { clienteId: string | null; empreiteiraId: string | null };
  userId: string;
  dados: DadosPrestador;
  podeVerContrato: boolean;
  atual?: { nome: string; papel: string; telefone: string | null; email: string | null; registro: string | null; pixChave: string | null; empresa: string | null; documento: string | null; fornecedorCatalogoId: string | null };
}): Promise<ResultadoVinculo> {
  const { obra, dados } = args;
  if (!ehObraXgestao(obra) || !obra.empreiteiraId) return { ok: true, campos: {} };
  const empreiteiraId = obra.empreiteiraId;
  const campos: { empresa?: string | null; documento?: string | null; fornecedorCatalogoId?: string | null } = {};

  if (dados.empresa !== undefined) campos.empresa = dados.empresa || null;
  if (dados.documento !== undefined) {
    try {
      campos.documento = normalizarDocumento(dados.documento);
    } catch (erro) {
      return { ok: false, status: 400, message: (erro as Error).message };
    }
  }
  if (dados.fornecedorCatalogoId !== undefined) {
    if (dados.fornecedorCatalogoId === null) {
      campos.fornecedorCatalogoId = null;
    } else {
      const ficha = await buscarFornecedorDaEmpresa(empreiteiraId, dados.fornecedorCatalogoId);
      if (!ficha) return { ok: false, status: 400, message: 'Fornecedor do cadastro não encontrado.' };
      campos.fornecedorCatalogoId = ficha.id;
    }
  }

  const vinculoFinal = campos.fornecedorCatalogoId !== undefined
    ? campos.fornecedorCatalogoId
    : args.atual?.fornecedorCatalogoId ?? null;
  if (dados.salvarNoCadastro && !vinculoFinal) {
    const ctx = await contextoFornecedores(args.userId);
    if (!ctx || ctx.empreiteiraId !== empreiteiraId || !ctx.podeGerenciar) {
      return { ok: false, status: 403, message: 'Só o dono ou um gestor da empresa salva no cadastro de fornecedores.' };
    }
    const pick = <K extends keyof DadosPrestador>(k: K) =>
      dados[k] !== undefined ? dados[k] : (args.atual as Record<string, unknown> | undefined)?.[k as string];
    const documento = campos.documento !== undefined ? campos.documento : args.atual?.documento ?? null;
    if (documento) {
      const [existente] = await db
        .select({ id: xgestaoFornecedores.id })
        .from(xgestaoFornecedores)
        .where(and(eq(xgestaoFornecedores.empreiteiraId, empreiteiraId), eq(xgestaoFornecedores.documento, documento)));
      if (existente) {
        campos.fornecedorCatalogoId = existente.id;
        return { ok: true, campos };
      }
    }
    try {
      const nova = await criarFornecedor(empreiteiraId, args.userId, {
        nome: String(pick('nome') ?? '').trim() || 'Fornecedor',
        empresa: (campos.empresa !== undefined ? campos.empresa : args.atual?.empresa) ?? null,
        documento,
        telefone: (pick('telefone') as string | null | undefined) || null,
        email: ((pick('email') as string | null | undefined) || null)?.toLowerCase() ?? null,
        servico: (pick('papel') as string | undefined)?.trim() || null,
        pixChave: args.podeVerContrato ? ((pick('pixChave') as string | null | undefined) || null) : null,
        registro: (pick('registro') as string | null | undefined) || null,
        observacao: null,
      });
      campos.fornecedorCatalogoId = nova.id;
    } catch (erro) {
      if (erro instanceof FornecedorServiceError) return { ok: false, status: erro.status, message: erro.message };
      throw erro;
    }
  }
  return { ok: true, campos };
}
