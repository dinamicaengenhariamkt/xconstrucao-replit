import { expect, test, type APIRequestContext } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { assinaturas } from '@shared/db/schema';
import { aplicarEventoWebhook } from '@features/planos/assinatura-service';
import { AsaasGateway } from '@features/planos/gateway/asaas-gateway';
import { guardarReferenciaCheckout } from '@features/planos/gateway/referencia-checkout';
import { somarMeses } from '@features/xgestao/lib/acesso-plano';
import { bootstrapXgestaoCheckoutsSchema } from '../../../server/bootstrap-xgestao-checkouts';
import { novoAssinanteHomologacao } from '../helpers-xgestao-homologacao';

/**
 * 30/12/2026 — checkout hospedado do Asaas: a cobrança e a assinatura que ele
 * cria chegam no webhook SEM externalReference, só com `checkoutSession`.
 * Antes o evento era ignorado e o plano nunca ativava (visto no sandbox).
 * O evento passa pelo parse real do Asaas e pelo mesmo `aplicarEventoWebhook`
 * do handler, no processo do teste: nada vai ao Asaas.
 */
function uid(rotulo: string) {
  return `xgcs_${rotulo}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
const diaSp = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const cabecalho = { 'asaas-access-token': process.env.ASAAS_WEBHOOK_TOKEN ?? '' };

async function planoBasic(request: APIRequestContext) {
  const catalogo = await (await request.get('/api/planos?persona=xgestao')).json() as Array<{ id: string; tier: string }>;
  return catalogo.find((p) => p.tier === 'basic')!.id;
}

function corpo(checkoutSession: string, subscription: string, dueDate: string) {
  return JSON.stringify({
    id: uid('evt'), event: 'PAYMENT_CREATED',
    payment: { id: uid('pay'), subscription, checkoutSession, externalReference: null, value: 99, dueDate, billingType: 'CREDIT_CARD' },
  });
}

test.describe('xgestão — webhook do checkout hospedado (checkoutSession)', () => {
  test.beforeAll(async () => { await bootstrapXgestaoCheckoutsSchema(); });

  test('PAYMENT_CREATED só com checkoutSession ativa o plano de quem abriu o checkout', async ({ request }) => {
    const { userId } = await novoAssinanteHomologacao(request, 'checkout-sessao');
    const basic = await planoBasic(request);
    const [teste] = await db.select().from(assinaturas).where(and(eq(assinaturas.userId, userId), eq(assinaturas.gatewayProvider, 'trial')));
    const ref = `xconstrucao|${userId}|${basic}|mensal`;
    const checkoutId = uid('chk');
    await guardarReferenciaCheckout(checkoutId, ref, userId);

    const sub = uid('sub');
    const evt = await new AsaasGateway().parseWebhook(corpo(checkoutId, sub, diaSp(somarMeses(teste.renovaEm!, 1))), cabecalho);
    expect(evt.externalReference).toBe(ref);
    expect(evt.type).toBe('payment_created');

    await aplicarEventoWebhook(evt);
    const ativas = await db.select().from(assinaturas).where(and(
      eq(assinaturas.userId, userId), eq(assinaturas.persona, 'xgestao'), eq(assinaturas.status, 'ativa'),
    ));
    expect(ativas).toHaveLength(1);
    expect(ativas[0].gatewaySubscriptionId).toBe(sub);
    expect(ativas[0].planoId).toBe(basic);
  });

  test('checkoutSession desconhecido continua ignorado', async () => {
    const evt = await new AsaasGateway().parseWebhook(corpo(uid('chk-desconhecido'), uid('sub'), diaSp(somarMeses(new Date(), 2))), cabecalho);
    expect(evt.externalReference).toBeUndefined();
    expect(evt.type).toBe('ignored');
  });
});
