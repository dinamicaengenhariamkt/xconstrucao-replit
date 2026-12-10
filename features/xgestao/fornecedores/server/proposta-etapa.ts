import 'server-only';

import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@shared/db/db';
import { obraEquipe, obraEtapas, userFiles } from '@shared/db/schema';
import { canAccessObraContrato, type ObraAccess } from '@features/obras/api/access';
import { validarContratoMembro } from '@features/obras/api/validar-contrato-membro';
import { dinheiroApiValido } from '@features/xgestao/lib/dinheiro';
import { ehObraXgestao, erroVinculoArquivoXgestao, urlDeArquivo } from '@features/xgestao/server/arquivos-obra';

/**
 * Serviço terceirizado da etapa (ajustes 09/12/2026, item 4): quem executa e a
 * proposta dele (valor + PDF/foto ou link).
 *
 * - Só na obra do xgestão. No marketplace o escopo é do contratante e a API de
 *   etapas segue como estava.
 * - O fornecedor é alguém da equipe desta obra (`obra_equipe.id`), o mesmo
 *   vínculo que o financeiro usa para "quanto paguei para ele".
 * - Valor e anexo são dado financeiro: só lê e grava quem vê o contrato da obra
 *   (`canAccessObraContrato`, a regra do contrato do prestador, EMP-06).
 * - O link público do cliente não mostra nada disto: a projeção pública
 *   seleciona colunas uma a uma e não inclui estas.
 */
export const propostaEtapaFields = {
  fornecedorId: z.string().trim().min(8).max(64).nullable().optional(),
  propostaValor: z.coerce
    .number()
    .nonnegative('O valor da proposta não pode ser negativo.')
    .max(999_999_999.99)
    .nullable()
    .optional(),
  propostaFileId: z.string().trim().min(8).max(64).nullable().optional(),
  propostaLinkUrl: z.string().trim().url('Link inválido.').max(2000).nullable().optional(),
};

export const CAMPOS_PROPOSTA = ['propostaValor', 'propostaFileId', 'propostaLinkUrl'] as const;

interface DadosServico {
  fornecedorId?: string | null;
  propostaValor?: number | null;
  propostaFileId?: string | null;
  propostaLinkUrl?: string | null;
}

interface EtapaAtual {
  fornecedorId: string | null;
  propostaValor: string | null;
  propostaFileId: string | null;
  propostaLinkUrl: string | null;
}

export type ResultadoServico =
  | { ok: true; campos: Record<string, unknown>; arquivoSubstituido: string | null }
  | { ok: false; status: number; body: Record<string, unknown> };

const erro = (status: number, message: string): ResultadoServico => ({ ok: false, status, body: { message } });

/**
 * Valida o pedaço "serviço terceirizado" de um POST/PATCH de etapa e devolve as
 * colunas a gravar. A regra "arquivo OU link" e "proposta pede fornecedor" vale
 * sobre o estado final (o que já está gravado + o que chegou), como no PATCH da
 * equipe.
 */
export async function validarServicoTerceirizado(args: {
  access: ObraAccess;
  obraId: string;
  userId: string;
  dados: DadosServico;
  atual?: EtapaAtual;
}): Promise<ResultadoServico> {
  const { access, obraId, userId, dados, atual } = args;
  const veio = (k: keyof DadosServico) => dados[k] !== undefined;
  const mexe = veio('fornecedorId') || CAMPOS_PROPOSTA.some(veio);
  if (!mexe) return { ok: true, campos: {}, arquivoSubstituido: null };
  if (!ehObraXgestao(access.obra)) return erro(400, 'Serviço terceirizado só está disponível no xgestão.');
  if (CAMPOS_PROPOSTA.some(veio) && !canAccessObraContrato(access)) {
    return erro(403, 'Sem permissão para alterar a proposta do fornecedor.');
  }

  const campos: Record<string, unknown> = {};
  if (veio('fornecedorId')) {
    if (dados.fornecedorId) {
      const [membro] = await db
        .select({ id: obraEquipe.id })
        .from(obraEquipe)
        .where(and(eq(obraEquipe.id, dados.fornecedorId), eq(obraEquipe.obraId, obraId)));
      if (!membro) return erro(400, 'Fornecedor não encontrado na equipe desta obra.');
    }
    campos.fornecedorId = dados.fornecedorId ?? null;
  }
  if (veio('propostaValor')) {
    if (dados.propostaValor != null && !dinheiroApiValido(dados.propostaValor)) {
      return erro(400, 'Informe a proposta com no máximo duas casas decimais.');
    }
    campos.propostaValor = dados.propostaValor == null ? null : String(dados.propostaValor);
  }
  if (veio('propostaFileId')) campos.propostaFileId = dados.propostaFileId ?? null;
  if (veio('propostaLinkUrl')) campos.propostaLinkUrl = dados.propostaLinkUrl ?? null;

  const final = <K extends keyof EtapaAtual>(k: K) =>
    (k in campos ? campos[k] : atual?.[k] ?? null) as EtapaAtual[K];
  const arquivo = final('propostaFileId');
  const link = final('propostaLinkUrl');
  if (arquivo && link) return erro(400, 'Envie um arquivo OU informe um link da proposta, não os dois.');
  if (link && !/^https?:\/\//i.test(link)) return erro(400, 'O link precisa começar com http:// ou https://.');
  const temProposta = Boolean(arquivo || link || (final('propostaValor') != null && Number(final('propostaValor')) > 0));
  if (temProposta && !final('fornecedorId')) return erro(400, 'Escolha o fornecedor da proposta.');

  if (dados.propostaFileId && dados.propostaFileId !== atual?.propostaFileId) {
    const invalido = await validarContratoMembro(dados.propostaFileId, userId, {
      naoEncontrado: 'Proposta não encontrada.',
      invalido: 'Arquivo da proposta inválido.',
    });
    if (invalido) return erro(400, invalido);
    const vinculo = await erroVinculoArquivoXgestao(obraId, dados.propostaFileId);
    if (vinculo) return { ok: false, status: vinculo.status, body: vinculo.body };
  }

  const arquivoSubstituido =
    veio('propostaFileId') && atual?.propostaFileId && atual.propostaFileId !== dados.propostaFileId
      ? atual.propostaFileId
      : null;
  return { ok: true, campos, arquivoSubstituido };
}

/** Tira valor e anexo da proposta de quem não vê o contrato da obra. */
export function ocultarProposta<T extends object>(etapa: T): T {
  const copia = { ...etapa } as Record<string, unknown>;
  for (const campo of [...CAMPOS_PROPOSTA, 'propostaUrl', 'propostaNome']) delete copia[campo];
  return copia as T;
}

/**
 * Etapas da obra com o nome do fornecedor e a URL da proposta (assinada quando
 * é arquivo privado). Um join só, sem N+1 por etapa.
 */
export async function listarEtapasComServico(obraId: string, podeVerContrato: boolean) {
  const linhas = await db
    .select({
      etapa: obraEtapas,
      fornecedorNome: obraEquipe.nome,
      fornecedorEmpresa: obraEquipe.empresa,
      bucketKey: userFiles.bucketKey,
      visibility: userFiles.visibility,
      publicUrl: userFiles.publicUrl,
      originalName: userFiles.originalName,
    })
    .from(obraEtapas)
    .leftJoin(obraEquipe, eq(obraEquipe.id, obraEtapas.fornecedorId))
    .leftJoin(userFiles, eq(userFiles.id, obraEtapas.propostaFileId))
    .where(eq(obraEtapas.obraId, obraId))
    .orderBy(asc(obraEtapas.ordem), asc(obraEtapas.createdAt));

  return Promise.all(linhas.map(async (l) => {
    const base = {
      ...l.etapa,
      fornecedorNome: l.fornecedorNome ?? null,
      fornecedorEmpresa: l.fornecedorEmpresa ?? null,
    };
    if (!podeVerContrato) return ocultarProposta(base);
    const propostaUrl = l.etapa.propostaLinkUrl
      ? l.etapa.propostaLinkUrl
      : l.bucketKey
        ? await urlDeArquivo({
            bucketKey: l.bucketKey,
            visibility: l.visibility,
            publicUrl: l.publicUrl,
            originalName: l.originalName,
          })
        : null;
    return {
      ...base,
      propostaUrl,
      propostaNome: l.etapa.propostaLinkUrl ? 'Proposta (link)' : (l.originalName ?? null),
    };
  }));
}
