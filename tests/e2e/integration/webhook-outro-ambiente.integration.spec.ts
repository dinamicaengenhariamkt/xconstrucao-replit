import { expect, test, type APIRequestContext } from '@playwright/test';
import { sql } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { retryPendingWebhookEvents } from '@features/planos/webhook-retry-job';

/**
 * XG56 — rota REAL `/api/webhooks/gateway` (o gateway manual faz o parse no
 * formato do Asaas): referência de usuário/plano que não existe neste banco
 * responde 200 ignorado, fica como `ignored` no log e não grava mais nada.
 */
const uid = (r: string) => `xg56_${r}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const futuro = () => new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);

async function existentes(request: APIRequestContext) {
  const usuario = (await db.execute<{ id: string }>(sql`select id from users where email = 'maria@empreiteira.com'`)).rows[0].id;
  const plano = (await db.execute<{ id: string }>(sql`select id from planos where persona = 'xgestao' and tier = 'basic' and ativo limit 1`)).rows[0].id;
  return { usuario, plano };
}

async function enviar(request: APIRequestContext, event: string, payment: Record<string, unknown>) {
  const r = await request.post('/api/webhooks/gateway', { data: { event, payment } });
  expect(r.status(), await r.text()).toBe(200);
  return r.json();
}

async function logDo(paymentId: string) {
  return (await db.execute<{ status: string; last_error: string | null; event_type: string }>(
    sql`select status, last_error, event_type from webhook_delivery_log where raw_body like ${`%${paymentId}%`} order by created_at`,
  )).rows;
}

async function gravados(userIds: string[], paymentId: string, sub: string) {
  const r = await db.execute<{ total: number }>(sql`
    select ((select count(*) from assinaturas where gateway_subscription_id = ${sub})
      + (select count(*) from financeiro where origem_id = ${paymentId} or pagador_user_id in (${sql.join(userIds.map((u) => sql`${u}`), sql`, `)}))
      + (select count(*) from assinatura_eventos where payload_json->>'paymentId' = ${paymentId}
           or gateway_event_id like ${`%${paymentId}%`})
      + (select count(*) from notificacoes where user_id in (${sql.join(userIds.map((u) => sql`${u}`), sql`, `)})))::int as total`);
  return r.rows[0].total;
}

test.describe('XG56 — webhook com referência de outro ambiente', () => {
  for (const caso of ['usuário e plano', 'só o usuário', 'só o plano'] as const) {
    test(`inexistente: ${caso} → 200 ignorado em todos os eventos de cobrança`, async ({ request }) => {
      const real = await existentes(request);
      const fantasma = uid('user');
      const userId = caso === 'só o plano' ? real.usuario : fantasma;
      const planoId = caso === 'só o usuário' ? real.plano : uid('plano');
      const notificacoesAntes = await gravados([userId], 'nenhum', 'nenhum');

      for (const event of ['PAYMENT_CREATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_DELETED', 'PAYMENT_REFUNDED']) {
        const paymentId = uid('pay');
        const sub = uid('sub');
        const payment = {
          id: paymentId, subscription: sub, value: 99,
          externalReference: `xconstrucao|${userId}|${planoId}|mensal`,
          dueDate: event === 'PAYMENT_CREATED' ? futuro() : hoje(),
        };
        expect(await enviar(request, event, payment), event).toEqual({ received: true, processed: false });
        // Reentrega continua ignorada.
        expect(await enviar(request, event, payment), event).toEqual({ received: true, processed: false });
        const linhas = await logDo(paymentId);
        expect(linhas, event).toHaveLength(1);
        expect(linhas[0].status, event).toBe('ignored');
        expect(linhas[0].last_error, event).toContain('não existe neste banco');
        expect(await gravados([userId], paymentId, sub), event).toBe(notificacoesAntes);
      }
    });
  }

  test('o reprocessamento automático também marca como ignored', async () => {
    const eventId = uid('retry');
    const raw = JSON.stringify({
      event: 'PAYMENT_CONFIRMED',
      id: eventId,
      payment: { id: eventId, subscription: uid('sub'), value: 99, dueDate: hoje(), externalReference: `xconstrucao|${uid('u')}|${uid('p')}|mensal` },
    });
    await db.execute(sql`
      insert into webhook_delivery_log (gateway_event_id, event_type, raw_body, status)
      values (${eventId}, 'payment_succeeded', ${raw}, 'pending')`);
    await retryPendingWebhookEvents(null, 50);
    const [linha] = await logDo(eventId);
    expect(linha.status).toBe('ignored');
    expect(linha.last_error).toContain('não existe neste banco');
  });
});
