import { expect, test } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { assinaturas } from '@shared/db/schema';
import { novoAssinanteHomologacao } from '../helpers-xgestao-homologacao';

/**
 * Pagamento de ponta a ponta no Asaas SANDBOX, com o aviso de verdade chegando
 * pelo webhook: cobrança no cartão de teste → plano ativo → estorno → plano
 * encerrado e assinatura cancelada no Asaas.
 *
 * Só roda de propósito: XGESTAO_ASAAS_SANDBOX_PAGAMENTO=1. Precisa do app de
 * desenvolvimento no ar (endereço público do Replit) com ASAAS_ENVIRONMENT=sandbox.
 * Cria um webhook temporário para o endereço atual e apaga tudo no fim; não mexe
 * no webhook já cadastrado no painel.
 */
const API = 'https://api-sandbox.asaas.com/v3';

async function asaas<T = Record<string, unknown>>(metodo: string, rota: string, corpo?: unknown): Promise<T> {
  const res = await fetch(`${API}${rota}`, {
    method: metodo,
    headers: { access_token: process.env.ASAAS_API_KEY!, 'content-type': 'application/json', 'User-Agent': 'XConstrucao/1.0' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await res.text();
  if (!res.ok) {
    const erros = (JSON.parse(texto || '{}') as { errors?: { code: string; description: string }[] }).errors;
    throw new Error(`Asaas ${metodo} ${rota.split('/')[1]}: HTTP ${res.status} ${JSON.stringify(erros ?? '')}`);
  }
  return (texto ? JSON.parse(texto) : {}) as T;
}

test('pagamento, ativação e estorno reais no sandbox', async ({ request }) => {
  test.skip(process.env.XGESTAO_ASAAS_SANDBOX_PAGAMENTO !== '1', 'Pagamento externo só roda quando pedido');
  test.setTimeout(300_000);
  expect(process.env.ASAAS_ENVIRONMENT).toBe('sandbox');
  expect(process.env.ASAAS_API_KEY?.startsWith('$aact_hmlg_'), 'a chave precisa ser do sandbox').toBe(true);
  const dominio = process.env.XGESTAO_DOMINIO_DEV;
  expect(dominio, 'domínio público do Replit').toMatch(/\.replit\.dev$/);

  const { userId, email } = await novoAssinanteHomologacao(request, 'asaas-pagamento');
  const catalogo = await (await request.get('/api/planos?persona=xgestao')).json() as Array<{ id: string; tier: string; valorMensal: number | string }>;
  const plano = catalogo.find((p) => p.tier === 'basic')!;
  const assinatura = () => db.select().from(assinaturas)
    .where(and(eq(assinaturas.userId, userId), eq(assinaturas.gatewayProvider, 'asaas')));

  const { data: existentes } = await asaas<{ data: { email?: string }[] }>('GET', '/webhooks');
  let webhook = ''; let cliente = ''; let sub = '';
  try {
    webhook = (await asaas<{ id: string }>('POST', '/webhooks', {
      name: 'xgestao-teste-temporario', url: `https://${dominio}/api/webhooks/gateway`,
      email: existentes.find((w) => w.email)?.email, enabled: true, interrupted: false, apiVersion: 3,
      authToken: process.env.ASAAS_WEBHOOK_TOKEN, sendType: 'SEQUENTIALLY',
      events: ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_REFUNDED', 'SUBSCRIPTION_DELETED'],
    })).id;
    cliente = (await asaas<{ id: string }>('POST', '/customers', {
      name: 'Teste Homologacao xgestao', email, cpfCnpj: '24971563792', mobilePhone: '11988880000', notificationDisabled: true,
    })).id;
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const validade = String(new Date().getFullYear() + 3);
    sub = (await asaas<{ id: string }>('POST', '/subscriptions', {
      customer: cliente, billingType: 'CREDIT_CARD', value: Number(plano.valorMensal), nextDueDate: hoje, cycle: 'MONTHLY',
      externalReference: `xconstrucao|${userId}|${plano.id}|mensal`, remoteIp: '127.0.0.1',
      // Cartão de teste publicado pelo Asaas para o sandbox.
      creditCard: { holderName: 'Teste Homologacao', number: '4444444444444444', expiryMonth: '12', expiryYear: validade, ccv: '123' },
      creditCardHolderInfo: { name: 'Teste Homologacao', email, cpfCnpj: '24971563792', postalCode: '01310100', addressNumber: '100', mobilePhone: '11988880000' },
    })).id;

    await expect.poll(async () => (await assinatura())[0]?.status, { timeout: 120_000, intervals: [3_000] }).toBe('ativa');
    const [ativa] = await assinatura();
    expect(ativa.gatewaySubscriptionId).toBe(sub);
    expect(ativa.planoId).toBe(plano.id);
    const perfil = await (await request.get('/api/perfil/plano?persona=xgestao')).json();
    expect(perfil.teste?.emTeste ?? false, 'pagou: deixa de estar em teste').toBe(false);

    const { data: cobrancas } = await asaas<{ data: { id: string; status: string }[] }>('GET', `/payments?subscription=${sub}`);
    const paga = cobrancas.find((c) => ['CONFIRMED', 'RECEIVED'].includes(c.status))!;
    await asaas('POST', `/payments/${paga.id}/refund`, { description: 'Teste de estorno' });
    await expect.poll(async () => (await assinatura())[0]?.status, { timeout: 120_000, intervals: [3_000] }).not.toBe('ativa');
    await expect.poll(async () => {
      const s = await asaas<{ deleted?: boolean; status?: string }>('GET', `/subscriptions/${sub}`).catch(() => ({ deleted: true, status: '' }));
      return s.deleted === true || s.status === 'INACTIVE';
    }, { timeout: 60_000, intervals: [3_000], message: 'estorno precisa parar as próximas cobranças no Asaas' }).toBe(true);
  } finally {
    if (sub) await asaas('DELETE', `/subscriptions/${sub}`).catch(() => undefined);
    if (cliente) await asaas('DELETE', `/customers/${cliente}`).catch(() => undefined);
    if (webhook) await asaas('DELETE', `/webhooks/${webhook}`);
  }
});
