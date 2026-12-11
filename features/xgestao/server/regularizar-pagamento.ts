import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { assinaturas, planos } from '@shared/db/schema';
import { gatewayDaAssinatura } from '@features/planos/gateway';
import { assinaturaEmAtraso, fimDaCarencia } from '../lib/acesso-plano';
import { cicloDaAssinatura } from '../lib/ciclo-plano';
import { situacaoPlanoXgestao } from './plano-empresa';

/** O que a tela precisa para oferecer "pagar" ou "cancelar" a quem está em atraso. */
export interface EmAtraso {
  planoId: string;
  planoNome: string;
  ciclo: 'mensal' | 'anual';
  /** Até quando dá para editar sem pagar. */
  ate: string | null;
  /** A carência acabou: a conta já está somente leitura. */
  bloqueada: boolean;
}

export async function emAtrasoDoTitular(
  situacao: Awaited<ReturnType<typeof situacaoPlanoXgestao>>,
): Promise<EmAtraso | null> {
  if (!situacao.assinatura || !assinaturaEmAtraso(situacao.assinatura)) return null;
  const [linha] = await db
    .select({ planoId: planos.id, planoNome: planos.nome, ciclo: assinaturas.ciclo })
    .from(assinaturas)
    .innerJoin(planos, eq(planos.id, assinaturas.planoId))
    .where(eq(assinaturas.id, situacao.assinatura.id))
    .limit(1);
  if (!linha) return null;
  return {
    planoId: linha.planoId,
    planoNome: linha.planoNome,
    ciclo: cicloDaAssinatura(linha.ciclo),
    ate: situacao.assinatura.renovaEm ? fimDaCarencia(situacao.assinatura.renovaEm).toISOString() : null,
    bloqueada: situacao.somenteLeitura,
  };
}

export type Regularizacao =
  /** Sem atraso (já pagou ou cancelou): a tela só precisa se atualizar. */
  | { acao: 'em_dia' }
  /** Dentro do prazo: paga a própria fatura, e o vencimento original continua. */
  | { acao: 'fatura'; url: string; valor: number; vencimento: string }
  /** Pago no gateway, esperando a confirmação chegar. */
  | { acao: 'processando' }
  /** Prazo vencido ou sem fatura para pagar: assina de novo, contando de hoje. */
  | { acao: 'assinar'; planoId: string; ciclo: 'mensal' | 'anual' };

/**
 * 10/12/2026 — como quem está em atraso volta a pagar.
 *
 * Na carência paga-se a fatura vencida, e não uma assinatura nova: o vencimento
 * continua o mesmo, então atrasar todo mês não rende dias de graça. Depois do
 * bloqueio não existe dívida: assina de novo a partir do dia, e a assinatura
 * antiga (com a fatura aberta) sai do gateway quando a nova é paga (PAG-06).
 */
export async function prepararRegularizacao(titularId: string): Promise<Regularizacao> {
  const situacao = await situacaoPlanoXgestao(titularId);
  const atraso = await emAtrasoDoTitular(situacao);
  if (!atraso || !situacao.assinatura) return { acao: 'em_dia' };

  if (!atraso.bloqueada && situacao.assinatura.renovaEm) {
    const [linha] = await db
      .select({ sub: assinaturas.gatewaySubscriptionId, provider: assinaturas.gatewayProvider })
      .from(assinaturas)
      .where(eq(assinaturas.id, situacao.assinatura.id))
      .limit(1);
    const gateway = gatewayDaAssinatura(linha?.provider);
    if (linha?.sub && gateway.faturaEmAtraso) {
      const desde = situacao.assinatura.renovaEm.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
      const fatura = await gateway.faturaEmAtraso(linha.sub, desde);
      if (fatura?.situacao === 'aberta') {
        return { acao: 'fatura', url: fatura.url, valor: fatura.valor, vencimento: fatura.vencimento };
      }
      if (fatura?.situacao === 'paga') return { acao: 'processando' };
    }
  }
  return { acao: 'assinar', planoId: atraso.planoId, ciclo: atraso.ciclo };
}
