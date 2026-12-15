import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { useAuthStore } from '@features/auth/store/auth-store';
import { fetchWithSessionRefresh, SessionExpiredError } from '@features/auth/utils/authenticated-fetch';
import { apiRequest } from '@shared/lib/queryClient';
import { CABECALHO_ENVIO, EVENTO_SESSAO, fetchSeguro, MENSAGEM_SESSAO_ENCERRADA } from '@features/xgestao/sincronia/envio';

/** 15/12/2026 — acesso vencido (15 min) no meio do uso do xgestão. */
const global = globalThis as unknown as { window?: unknown };
const fetchOriginal = globalThis.fetch;
const estadoOriginal = useAuthStore.getState();
const usuario = { id: 'u1', email: 'a@example.invalid', name: 'A', role: 'empreiteiro' };
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });

let eventos: boolean[] = [];
let renovacoes = 0;
function cenario(pathname: string, renova: boolean, respostas: Response[]) {
  const alvo = new EventTarget();
  eventos = [];
  renovacoes = 0;
  alvo.addEventListener(EVENTO_SESSAO, (e) => eventos.push((e as CustomEvent<boolean>).detail));
  global.window = Object.assign(alvo, { location: { pathname } });
  useAuthStore.setState({ user: usuario, refreshToken: async () => { renovacoes += 1; return renova; } });
  const chamadas: Headers[] = [];
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    chamadas.push(new Headers(init?.headers));
    return respostas.shift() ?? json(200, {});
  }) as typeof fetch;
  return chamadas;
}

describe('sessão vencida no xgestão', () => {
  beforeEach(() => { eventos = []; });
  afterEach(async () => {
    // A faixa guarda estado no módulo: um sucesso devolve ao normal.
    globalThis.fetch = (async () => json(200, {})) as typeof fetch;
    await fetchSeguro('/api/ok');
    globalThis.fetch = fetchOriginal;
    delete global.window;
    useAuthStore.setState({ user: estadoOriginal.user, refreshToken: estadoOriginal.refreshToken });
  });

  for (const pathname of ['/xgestao/obras/1', '/admin/xgestao']) {
    it(`${pathname}: renova e repete uma vez, sem a pessoa perceber`, async () => {
      const chamadas = cenario(pathname, true, [json(401, { error: 'Não autenticado' }), json(200, { ok: true })]);
      const r = await fetchSeguro('/api/obras/1/etapas/2', { method: 'PATCH', body: '{}' });
      assert.equal(r.status, 200);
      assert.equal(chamadas.length, 2);
      assert.equal(renovacoes, 1);
      assert.deepEqual(eventos, []);
    });
  }

  it('a criação repetida leva a MESMA chave de envio', async () => {
    const chamadas = cenario('/xgestao', true, [json(401, {}), json(201, { id: '1' })]);
    await fetchSeguro('/api/obras/1/equipe', { method: 'POST', body: '{"nome":"A"}' });
    assert.ok(chamadas[0].get(CABECALHO_ENVIO));
    assert.equal(chamadas[0].get(CABECALHO_ENVIO), chamadas[1].get(CABECALHO_ENVIO));
  });

  it('renovação recusada: frase clara, aviso na tela e nenhuma insistência', async () => {
    const chamadas = cenario('/xgestao', false, [json(401, { error: 'Não autenticado' })]);
    const r = await fetchSeguro('/api/x', { method: 'PATCH', body: '{}' });
    assert.equal(r.status, 401);
    assert.equal((await r.json()).message, MENSAGEM_SESSAO_ENCERRADA);
    assert.deepEqual(eventos, [true]);
    assert.equal(chamadas.length, 1);
    // Entrou de novo em outra aba: a próxima ação que dá certo tira o aviso.
    await fetchSeguro('/api/x');
    assert.deepEqual(eventos, [true, false]);
  });

  it('os outros helpers não renovam de novo por cima', async () => {
    cenario('/xgestao', false, [json(401, {})]);
    await assert.rejects(() => fetchWithSessionRefresh('/api/x'), SessionExpiredError);
    assert.equal(renovacoes, 1);
    cenario('/xgestao', false, [json(401, {})]);
    await assert.rejects(() => apiRequest('GET', '/api/x'), /Sua sessão terminou/);
    assert.equal(renovacoes, 1);
  });

  it('nenhuma recusa chega sem mensagem; as que têm ficam intactas', async () => {
    const mensagem = async (resposta: Response) => {
      cenario('/xgestao', true, [resposta]);
      return (await fetchSeguro('/api/x')).json() as Promise<Record<string, unknown>>;
    };
    assert.match(String((await mensagem(new Response('<html>erro</html>', { status: 500 }))).message), /Tente de novo/);
    assert.equal((await mensagem(json(404, { error: 'Obra não encontrada' }))).message, 'Obra não encontrada');
    const comCodigo = await mensagem(json(403, { error: 'EMAIL_NOT_VERIFIED' }));
    assert.equal(comCodigo.error, 'EMAIL_NOT_VERIFIED');
    assert.match(String(comCodigo.message), /Tente de novo/);
    assert.deepEqual(await mensagem(json(409, { code: 'X', message: 'Conflito' })), { code: 'X', message: 'Conflito' });
  });

  it('marketplace segue com o fetch puro', async () => {
    const chamadas = cenario('/empreiteiro/minhas-obras', true, [json(401, { error: 'Não autenticado' })]);
    const r = await fetchSeguro('/api/x', { method: 'POST', body: '{}' });
    assert.deepEqual(await r.json(), { error: 'Não autenticado' });
    assert.equal(chamadas.length, 1);
    assert.equal(renovacoes, 0);
  });
});
