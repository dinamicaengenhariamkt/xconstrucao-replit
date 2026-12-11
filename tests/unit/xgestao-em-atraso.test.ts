import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { assinaturaEmAtraso, assinaturaXgestaoVigente, fimDaCarencia } from '../../features/xgestao/lib/acesso-plano';
import { emailsDoDia, type LinhaRotinaEmail } from '../../features/xgestao/marketing/lib/regras-emails';
import { conteudoEmail } from '../../features/xgestao/marketing/lib/textos-emails';
import { AsaasGateway } from '../../features/planos/gateway/asaas-gateway';

/** 10/12/2026 — pagamento em atraso: avisos, prazo, fatura e cancelamento. */
const DIA = 86_400_000;
const agora = new Date('2026-12-10T15:00:00Z');

test('em atraso: só assinatura paga, sem cancelamento, com pagamento não confirmado', () => {
  const a = (status: string, provider = 'asaas', canceladaEm: Date | null = null) => assinaturaEmAtraso({ status, provider, canceladaEm });
  for (const s of ['inadimplente', 'pendente_reativacao', 'expirada']) assert.equal(a(s), true, s);
  for (const s of ['ativa', 'cancelada']) assert.equal(a(s), false, s);
  assert.equal(a('expirada', 'trial'), false, 'teste vencido não é atraso');
  assert.equal(a('inadimplente', 'asaas', agora), false, 'já cancelou');
  assert.equal(assinaturaEmAtraso(null), false);
});

test('a data mostrada é a mesma em que a edição trava', () => {
  const renovaEm = new Date(agora.getTime() - 2 * DIA);
  const fim = fimDaCarencia(renovaEm);
  const s = { status: 'inadimplente', provider: 'asaas', preco: 99, renovaEm };
  assert.equal(assinaturaXgestaoVigente(s, new Date(fim.getTime() - 1)), true);
  assert.equal(assinaturaXgestaoVigente(s, fim), false);
});

function linha(p: Partial<LinhaRotinaEmail>): LinhaRotinaEmail {
  return {
    userId: 'u', email: 'a@b.c', nome: 'Ana', role: 'empreiteiro', ativo: true, contaInterna: false,
    marketing: { consentimentoEm: null, revogadoEm: null }, avisosAssinatura: true,
    situacao: { codigo: 'inadimplente', ate: new Date(agora.getTime() + 6 * DIA).toISOString(), diasRestantes: 6 },
    cancelamentoPedidoEm: null, entradaEm: new Date(agora.getTime() - 200 * DIA), obrasGerenciadas: 1, saidaEm: null, ...p,
  };
}
const tipos = (p: Partial<LinhaRotinaEmail>) => emailsDoDia(linha(p), agora).map((e) => e.tipo);
const atraso = (dias: number) => ({ situacao: { codigo: 'inadimplente' as const, ate: new Date(agora.getTime() + dias * DIA).toISOString(), diasRestantes: dias } });

test('avisos: um no começo, um a 3 dias do fim e um quando trava', () => {
  for (const d of [7, 5, 4]) assert.deepEqual(tipos(atraso(d)), ['cobranca_atraso'], `${d} dias`);
  for (const d of [3, 2, 1, 0]) assert.deepEqual(tipos(atraso(d)), ['cobranca_ultimo_aviso'], `${d} dias`);
  const travada = (dias: number, porAtraso = true) => ({
    situacao: { codigo: 'somente_leitura' as const, ate: null, diasRestantes: null },
    saidaEm: new Date(agora.getTime() - dias * DIA), bloqueadaPorAtraso: porAtraso,
  });
  assert.deepEqual(tipos(travada(0.5)), ['cobranca_bloqueio']);
  assert.deepEqual(tipos(travada(5)), ['cobranca_bloqueio']);
  assert.deepEqual(tipos(travada(6)), [], 'saída antiga não recebe');
  assert.deepEqual(tipos(travada(0.5, false)), [], 'quem cancelou não recebe cobrança');
  assert.deepEqual(tipos({ ...atraso(2), avisosAssinatura: false }), [], 'respeita a preferência');
});

test('textos: avisam o que desliga, que nada é apagado e como sair', () => {
  const t = (tipo: Parameters<typeof conteudoEmail>[0]) => conteudoEmail(tipo, { nome: 'Ana', data: '17/12/2026' }).paragrafos.join(' ');
  assert.match(t('cobranca_atraso'), /até 17\/12\/2026.*desativados.*somente leitura.*cancelar/);
  assert.match(t('cobranca_ultimo_aviso'), /Em 17\/12\/2026, criar e editar serão desativados.*Nada é apagado/);
  assert.match(t('cobranca_bloqueio'), /sem pagar os dias parados/);
  assert.match(t('cancelamento_imediato'), /descartada/);
  assert.doesNotMatch(t('cancelamento_imediato'), /acesso completo/);
});

const fetchOriginal = global.fetch;
afterEach(() => { global.fetch = fetchOriginal; });

function comCobrancas(data: unknown[], status = 200) {
  process.env.ASAAS_API_KEY = 'test-api-key-unit';
  process.env.ASAAS_ENVIRONMENT = 'sandbox';
  const urls: string[] = [];
  global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    urls.push(`${init?.method ?? 'GET'} ${String(url)}`);
    return new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return urls;
}
const pg = (status: string, dueDate: string, extra = {}) => ({ id: `pay_${dueDate}`, status, dueDate, value: 99, invoiceUrl: `https://sandbox.asaas.com/i/${dueDate}`, ...extra });

test('Asaas: devolve a fatura vencida mais recente, só com leitura', async () => {
  const urls = comCobrancas([pg('RECEIVED', '2026-10-08'), pg('OVERDUE', '2026-11-08'), pg('OVERDUE', '2026-12-08'), pg('PENDING', '2027-01-08')]);
  const f = await new AsaasGateway().faturaEmAtraso('sub_1', '2026-12-08');
  assert.deepEqual(f, { situacao: 'aberta', id: 'pay_2026-12-08', valor: 99, vencimento: '2026-12-08', url: 'https://sandbox.asaas.com/i/2026-12-08' });
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^GET .*\/subscriptions\/sub_1\/payments/);
});

test('Asaas: paga e sem webhook é "paga"; pagamento antigo, link inseguro ou nada é null', async () => {
  comCobrancas([pg('CONFIRMED', '2026-12-08')]);
  assert.deepEqual(await new AsaasGateway().faturaEmAtraso('s', '2026-12-08'), { situacao: 'paga' });
  comCobrancas([pg('RECEIVED', '2026-11-08')]);
  assert.equal(await new AsaasGateway().faturaEmAtraso('s', '2026-12-08'), null);
  comCobrancas([pg('OVERDUE', '2026-12-08', { invoiceUrl: 'http://x' })]);
  assert.equal(await new AsaasGateway().faturaEmAtraso('s', '2026-12-08'), null);
  comCobrancas([]);
  assert.equal(await new AsaasGateway().faturaEmAtraso('s', '2026-12-08'), null);
});

test('Asaas fora do ar: erro, e não "assine de novo"', async () => {
  comCobrancas([], 500);
  await assert.rejects(new AsaasGateway().faturaEmAtraso('s', '2026-12-08'));
});
