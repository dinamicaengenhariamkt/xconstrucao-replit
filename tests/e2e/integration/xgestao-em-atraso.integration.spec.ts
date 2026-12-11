import { expect, test, type APIRequestContext } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { assinaturaEventos, assinaturas, notificacoes, sessions, users } from '@shared/db/schema';
import { aplicarEventoWebhook } from '@features/planos/assinatura-service';
import { _overrideGatewayForTest, type PaymentGateway } from '@features/planos/gateway';
import { ManualGateway } from '@features/planos/gateway/manual-gateway';
import { prepararRegularizacao } from '@features/xgestao/server/regularizar-pagamento';
import { somarMeses } from '@features/xgestao/lib/acesso-plano';
import { fetchCapturedEmails, linkDeSenhaNova, loginAs, uniqueEmail, uniqueUsername } from '../helpers';
import { novoAssinanteHomologacao } from '../helpers-xgestao-homologacao';

/**
 * 10/12/2026 — pagamento em atraso no xgestão (decisão do Ramon): ninguém é
 * obrigado a continuar, quem não paga é avisado e fica só com leitura, e quem
 * volta paga dali em diante. E "esqueci a senha" desconecta os aparelhos.
 */
const DIA = 86_400_000;
/** Conta só do marketplace, para provar que nada mudou lá. */
async function contaMarketplace(request: APIRequestContext, rotulo: string) {
  const email = uniqueEmail(rotulo);
  const r = await request.post('/api/auth/register', {
    data: {
      name: 'E2E Marketplace', email, username: uniqueUsername('mkt'), password: 'Xconstr@E2E2026!', role: 'contratante',
      phone: '11988880000', cpfCnpj: '52998224725', acceptTerms: true, website: '', mountedAt: Date.now() - 5_000,
    },
  });
  expect(r.status(), await r.text()).toBeLessThan(300);
  await loginAs(request, email);
  return { email };
}
const uid = (r: string) => `atraso_${r}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const perfil = async (request: APIRequestContext) => {
  const r = await request.get('/api/perfil/plano?persona=xgestao');
  expect(r.status(), await r.text()).toBe(200);
  return r.json();
};
const assinaturaDe = async (userId: string) => (await db.select().from(assinaturas).where(and(
  eq(assinaturas.userId, userId), eq(assinaturas.persona, 'xgestao'),
))).filter((a) => a.gatewayProvider !== 'trial').sort((a, b) => b.createdAt!.getTime() - a.createdAt!.getTime())[0];

/** Assinante com a cobrança vencida há `dias`, pelo mesmo evento que o Asaas manda. */
async function emAtraso(request: APIRequestContext, rotulo: string, dias: number) {
  const conta = await novoAssinanteHomologacao(request, rotulo, { assinar: 'basic' });
  const a = await assinaturaDe(conta.userId);
  const renovaEm = new Date(Date.now() - dias * DIA);
  await db.update(assinaturas).set({ renovaEm, primeiroPagamentoEm: somarMeses(renovaEm, -1) }).where(eq(assinaturas.id, a.id));
  await aplicarEventoWebhook({ eventId: uid('falha'), type: 'payment_failed', gatewaySubscriptionId: a.gatewaySubscriptionId!, paymentId: uid('pay') });
  return { ...conta, assinaturaId: a.id, sub: a.gatewaySubscriptionId!, renovaEm };
}
const cancelar = (request: APIRequestContext, data = {}) => request.post('/api/assinaturas/cancelar', { data: { persona: 'xgestao', ...data } });
const regularizar = (request: APIRequestContext) => request.post('/api/xgestao/assinatura/regularizar');

test.describe('xgestão em atraso', () => {
  test('avisa na hora, com a data, e o link leva ao plano do xgestão', async ({ request }) => {
    const { userId, renovaEm } = await emAtraso(request, 'atraso-aviso', 1);
    const ate = new Date(renovaEm.getTime() + 7 * DIA);
    expect((await perfil(request)).emAtraso).toMatchObject({ planoNome: 'Basic', ciclo: 'mensal', bloqueada: false, ate: ate.toISOString() });
    await expect.poll(async () => (await db.select().from(notificacoes).where(and(eq(notificacoes.userId, userId), eq(notificacoes.tipo, 'alerta')))).map((n) => [n.titulo, n.href]))
      .toEqual([['Pagamento não confirmado', '/xgestao/configuracoes?tab=plano']]);
    const [aviso] = await db.select().from(notificacoes).where(and(eq(notificacoes.userId, userId), eq(notificacoes.tipo, 'alerta')));
    expect(aviso.descricao).toContain(ate.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }));
  });

  test('cancela na carência: acaba na hora, sem dívida, com motivo e e-mail próprio', async ({ request }) => {
    const { userId, email, assinaturaId } = await emAtraso(request, 'atraso-cancela', 2);
    const r = await cancelar(request, { motivo: 'preco_alto' });
    expect(r.status(), await r.text()).toBe(200);
    expect((await r.json()).acessoAte ?? null).toBeNull();
    const a = await assinaturaDe(userId);
    expect(a).toMatchObject({ id: assinaturaId, status: 'cancelada', motivoCancelamento: 'preco_alto' });
    expect(a.canceladaEm).not.toBeNull();
    expect(await perfil(request)).toMatchObject({ somenteLeitura: true, emAtraso: null, cancelamentoAgendado: false });
    const [evento] = await db.select().from(assinaturaEventos).where(and(eq(assinaturaEventos.assinaturaId, assinaturaId), eq(assinaturaEventos.tipo, 'cancelamento')));
    expect(evento.payloadJson).toMatchObject({ emAtraso: true });
    const tipos = async () => (await fetchCapturedEmails(request, email)).map((e) => e.meta?.kind).filter((k) => String(k).startsWith('xgestao-cancelamento'));
    await expect.poll(tipos, { timeout: 20_000 }).toEqual(['xgestao-cancelamento_imediato']);
    // De novo não faz nada, e a leitura continua funcionando.
    expect((await cancelar(request)).status()).toBe(409);
    expect((await request.get('/xgestao/obras')).status()).toBe(200);
    expect((await request.post('/api/xgestao/obras', { data: { nome: 'Não pode', endereco: 'Rua 1' } })).status()).toBe(403);
    // O pagamento atrasado de uma assinatura cancelada não a ressuscita.
    await aplicarEventoWebhook({ eventId: uid('tarde'), type: 'payment_failed', gatewaySubscriptionId: a.gatewaySubscriptionId! });
    expect((await assinaturaDe(userId)).status).toBe('cancelada');
  });

  for (const status of ['inadimplente', 'pendente_reativacao', 'expirada'] as const) {
    test(`cancela também depois do bloqueio (${status})`, async ({ request }) => {
      const { userId, assinaturaId } = await emAtraso(request, `atraso-bloq-${status.slice(0, 4)}`, 20);
      await db.update(assinaturas).set({ status }).where(eq(assinaturas.id, assinaturaId));
      expect(await perfil(request)).toMatchObject({ somenteLeitura: true, emAtraso: { bloqueada: true, planoNome: 'Basic' } });
      expect((await cancelar(request)).status()).toBe(200);
      expect((await assinaturaDe(userId)).status).toBe('cancelada');
      expect((await perfil(request)).emAtraso).toBeNull();
    });
  }

  test('gateway fora do ar no cancelamento: nada muda, dá para tentar de novo', async ({ request }) => {
    const { userId } = await emAtraso(request, 'atraso-gw', 2);
    const manual = new ManualGateway();
    const quebrado = Object.assign(Object.create(manual) as PaymentGateway, { provider: 'manual', cancelSubscription: async () => { throw new Error('fora do ar'); } });
    const { cancelarAssinatura } = await import('@features/planos/assinatura-service');
    _overrideGatewayForTest(quebrado);
    try {
      await expect(cancelarAssinatura(userId, 'xgestao')).rejects.toThrow('fora do ar');
    } finally {
      _overrideGatewayForTest(null);
    }
    expect(await assinaturaDe(userId)).toMatchObject({ status: 'inadimplente', canceladaEm: null });
    expect((await cancelar(request)).status()).toBe(200);
  });

  test('regularizar: fatura na carência, nova assinatura depois do bloqueio, e nada em dia', async ({ request }) => {
    const { userId, sub, assinaturaId, renovaEm } = await emAtraso(request, 'atraso-paga', 3);
    const pedidos: Array<[string, string]> = [];
    let resposta: Awaited<ReturnType<NonNullable<PaymentGateway['faturaEmAtraso']>>> = {
      situacao: 'aberta', id: 'pay_1', valor: 99, vencimento: '2026-12-07', url: 'https://sandbox.asaas.com/i/1',
    };
    const gw = Object.assign(Object.create(new ManualGateway()) as PaymentGateway, {
      provider: 'manual', faturaEmAtraso: async (s: string, d: string) => { pedidos.push([s, d]); return resposta; },
    });
    _overrideGatewayForTest(gw);
    try {
      expect(await prepararRegularizacao(userId)).toEqual({ acao: 'fatura', url: 'https://sandbox.asaas.com/i/1', valor: 99, vencimento: '2026-12-07' });
      expect(pedidos).toEqual([[sub, renovaEm.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })]]);
      resposta = { situacao: 'paga' };
      expect(await prepararRegularizacao(userId)).toEqual({ acao: 'processando' });
      resposta = null;
      expect(await prepararRegularizacao(userId)).toMatchObject({ acao: 'assinar', ciclo: 'mensal' });
      // Bloqueada: nem consulta a fatura antiga, assina de novo.
      pedidos.length = 0;
      await db.update(assinaturas).set({ renovaEm: new Date(Date.now() - 9 * DIA) }).where(eq(assinaturas.id, assinaturaId));
      expect(await prepararRegularizacao(userId)).toMatchObject({ acao: 'assinar' });
      expect(pedidos).toEqual([]);
    } finally {
      _overrideGatewayForTest(null);
    }
    // Pela rota: assina de novo, a antiga sai e a conta volta a editar.
    const r = await regularizar(request);
    expect(r.status(), await r.text()).toBe(200);
    const plano = await r.json();
    const nova = await request.post('/api/assinaturas/checkout', { data: { planoId: plano.planoId, ciclo: plano.ciclo, persona: 'xgestao' } });
    expect(nova.status(), await nova.text()).toBe(201);
    expect(await perfil(request)).toMatchObject({ somenteLeitura: false, plano: 'basic', emAtraso: null });
    const antiga = (await db.select().from(assinaturas).where(eq(assinaturas.id, assinaturaId)))[0];
    expect(antiga.status).toBe('cancelada');
    expect(await (await regularizar(request)).json()).toEqual({ acao: 'em_dia' });
  });

  test('pagar a fatura atrasada mantém o vencimento: atrasar não ganha dias', async ({ request }) => {
    const { userId, sub, renovaEm } = await emAtraso(request, 'atraso-venc', 5);
    const vencimento = renovaEm.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    await aplicarEventoWebhook({ eventId: uid('pago'), type: 'payment_succeeded', gatewaySubscriptionId: sub, paymentId: uid('pay'), valor: 99, dueDate: vencimento });
    const a = await assinaturaDe(userId);
    expect(a.status).toBe('ativa');
    expect(a.renovaEm!.getTime()).toBeLessThan(somarMeses(new Date(), 1).getTime() - 4 * DIA);
    expect(a.renovaEm!.getTime()).toBeGreaterThan(Date.now() + 20 * DIA);
  });

  test('rotina diária: aviso, último aviso e conta travada, uma vez cada, sem o e-mail do marketplace', async ({ request }) => {
    test.setTimeout(180_000);
    const { userId, email, assinaturaId } = await emAtraso(request, 'atraso-rotina', 1);
    const rodar = async () => {
      const r = await request.post('/api/cron/xgestao-diario', {
        headers: { Authorization: `Bearer ${process.env.E2E_CRON_SECRET ?? 'e2e-cron-secret-local'}` },
        data: { somenteUsuarios: [userId] },
      });
      expect(r.status(), await r.text()).toBe(200);
      return (await r.json()).emails.porTipo;
    };
    const ha = (dias: number) => db.update(assinaturas).set({ renovaEm: new Date(Date.now() - dias * DIA) }).where(eq(assinaturas.id, assinaturaId));
    expect(await rodar()).toEqual({ cobranca_atraso: 1 });
    expect(await rodar()).toEqual({});
    await ha(5);
    expect(await rodar()).toEqual({ cobranca_ultimo_aviso: 1 });
    expect(await rodar()).toEqual({});
    await ha(8);
    expect(await rodar()).toEqual({ cobranca_bloqueio: 1 });
    expect(await rodar()).toEqual({});
    const tipos = (await fetchCapturedEmails(request, email)).map((e) => String(e.meta?.kind));
    expect(tipos.filter((t) => t.startsWith('xgestao-cobranca'))).toHaveLength(3);
    expect(tipos).not.toContain('aviso-expiracao');
  });

  test('só o responsável: sem sessão 401, sem xgestão 403, em teste nada em aberto', async ({ request, playwright, baseURL }) => {
    const anonimo = await playwright.request.newContext({ baseURL });
    expect((await regularizar(anonimo)).status()).toBe(401);
    await anonimo.dispose();
    await novoAssinanteHomologacao(request, 'atraso-teste');
    expect(await (await regularizar(request)).json()).toEqual({ acao: 'em_dia' });
    await contaMarketplace(request, 'atraso-mkt');
    expect((await regularizar(request)).status()).toBe(403);
  });
});

test.describe('esqueci a senha', () => {
  const trocar = async (ctx: APIRequestContext, email: string) => ctx.post('/api/auth/reset-password', {
    data: { token: new URL(await linkDeSenhaNova(ctx, email), 'http://x').searchParams.get('token'), newPassword: 'Nov@Senha#2026xg' },
  });

  test('xgestão: desconecta todos os aparelhos e só a senha nova entra', async ({ request, playwright, baseURL }) => {
    const { userId, email } = await novoAssinanteHomologacao(request, 'aparelhos', { iniciarTeste: false });
    const outro = await playwright.request.newContext({ baseURL });
    // O token leva a hora em segundos: no mesmo segundo sairia igual ao do outro aparelho.
    await new Promise((ok) => setTimeout(ok, 1_100));
    await loginAs(outro, email);
    expect((await db.select().from(sessions).where(eq(sessions.userId, userId))).length).toBeGreaterThanOrEqual(2);
    const r = await trocar(outro, email);
    expect(r.status(), await r.text()).toBe(200);
    expect(await r.json()).toMatchObject({ success: true, aparelhosDesconectados: true });
    expect(await db.select().from(sessions).where(eq(sessions.userId, userId))).toHaveLength(0);
    for (const ctx of [request, outro]) expect((await ctx.post('/api/auth/refresh')).status()).toBe(401);
    const entrar = (password: string) => outro.post('/api/auth/login', { data: { email, password, website: '', mountedAt: Date.now() - 5_000 } });
    expect((await entrar('Xconstr@E2E2026!')).status()).toBe(401);
    expect((await entrar('Nov@Senha#2026xg')).status()).toBe(200);
    // Token inválido não derruba ninguém.
    const antes = (await db.select().from(sessions).where(eq(sessions.userId, userId))).length;
    expect((await outro.post('/api/auth/reset-password', { data: { token: 'a.b.c', newPassword: 'Nov@Senha#2026xg' } })).status()).toBe(400);
    expect(await db.select().from(sessions).where(eq(sessions.userId, userId))).toHaveLength(antes);
    await outro.dispose();
  });

  test('marketplace segue como estava: a sessão continua', async ({ request }) => {
    const conta = await contaMarketplace(request, 'senha-mkt');
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, conta.email));
    const antes = (await db.select().from(sessions).where(eq(sessions.userId, u.id))).length;
    const r = await trocar(request, conta.email);
    expect(await r.json()).toEqual({ success: true, message: 'Senha redefinida com sucesso!' });
    expect(await db.select().from(sessions).where(eq(sessions.userId, u.id))).toHaveLength(antes);
    expect((await request.post('/api/auth/refresh')).status()).toBe(200);
  });
});
