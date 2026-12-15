import assert from 'node:assert/strict';
import http from 'node:http';
import { it } from 'node:test';
import { areaDaRota, corpoOtlp, criarFila, rotaSemIds, textoSemDados } from '../../features/observabilidade/lib/otlp';

it('a rota sai sem id, token ou busca', () => {
  assert.equal(rotaSemIds('/'), '/');
  assert.equal(rotaSemIds('/politica-privacidade'), '/politica-privacidade');
  assert.equal(rotaSemIds('/xgestao/obras/8f1c2d3e-0000-4000-8000-123456789abc?aba=etapas'), '/xgestao/obras/:id');
  assert.equal(rotaSemIds('/api/obras/42/etapas/7'), '/api/obras/:id/etapas/:id');
  assert.equal(rotaSemIds('/api/auth/2fa/verify'), '/api/auth/2fa/verify');
  assert.equal(rotaSemIds('/reset-senha?token=segredo'), '/reset-senha');
  // Token só de letras minúsculas também é credencial.
  assert.equal(rotaSemIds('/publico/obra/abcdef'), '/publico/obra/:id');
  assert.equal(rotaSemIds('/api/publico/obra/abcdef/fotos'), '/api/publico/obra/:id/:id');
});

it('separa site, xgestão e marketplace', () => {
  assert.equal(areaDaRota('/'), 'site');
  assert.equal(areaDaRota('/publico/obra/:id'), 'site');
  assert.equal(areaDaRota('/xgestao/obras/:id'), 'xgestao');
  assert.equal(areaDaRota('/admin/xgestao/assinantes'), 'admin-xgestao');
  for (const r of ['/empreiteiro/obras', '/contratante', '/admin/clientes', '/planos/sucesso']) assert.equal(areaDaRota(r), 'marketplace');
});

it('a mensagem de erro sai sem dado pessoal', () => {
  const limpo = textoSemDados('Falha de maria@exemplo.com CPF 123.456.789-09 tel (11) 98765-4321 em https://x.com/a?t=1 "Casa da Maria" 8f1c2d3e-0000-4000-8000-123456789abc');
  for (const dado of ['maria@', '123.456', '98765', 'x.com', 'Casa da Maria', '8f1c2d3e']) assert.ok(!limpo.includes(dado), `${dado} em: ${limpo}`);
});

it('monta o OTLP e o erro vira status 2', () => {
  const corpo = JSON.parse(corpoOtlp('xconstrucao-web', {}, [{ nome: 'api', inicioMs: 1000, fimMs: 1250.5, erro: true, atributos: { a: 1, b: undefined, c: 0.5 } }]));
  const span = corpo.resourceSpans[0].scopeSpans[0].spans[0];
  assert.equal(BigInt(span.endTimeUnixNano) - BigInt(span.startTimeUnixNano), BigInt(250_500_000));
  assert.match(span.traceId, /^[0-9a-f]{32}$/);
  assert.equal(span.status.code, 2);
  assert.deepEqual(span.attributes, [{ key: 'a', value: { intValue: '1' } }, { key: 'c', value: { doubleValue: 0.5 } }]);
});

it('coletor fora do ar não quebra e a fila tem teto', async () => {
  const fila = criarFila(() => Promise.reject(new Error('fora')), 'xconstrucao-web');
  for (let i = 0; i < 1000; i++) fila.registrar({ nome: 'x', inicioMs: 0, fimMs: 0 });
  assert.equal(fila.pendentes(), 300);
  await fila.despachar();
  assert.equal(fila.pendentes(), 0);
});

it('o servidor só mede no app publicado, sem id na rota e sem o marketplace', async () => {
  const { iniciarMedicaoServidor } = await import('../../features/observabilidade/server/servidor');
  const g = globalThis as { __xconMedicao?: ReturnType<typeof criarFila> };
  process.env.NEXT_PUBLIC_OTEL_URL = 'http://127.0.0.1:1';
  process.env.NEXT_PUBLIC_OTEL_KEY = 'teste';
  const antes = process.env.REPLIT_DEPLOYMENT;
  delete process.env.REPLIT_DEPLOYMENT;
  iniciarMedicaoServidor();
  assert.equal(g.__xconMedicao, undefined);
  process.env.REPLIT_DEPLOYMENT = '1';
  iniciarMedicaoServidor();
  const servidor = http.createServer((_q, r) => { r.statusCode = 500; r.end(); });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
  const pedir = (caminho: string, referer?: string) => new Promise<void>((ok, falha) => {
    http.get(base + caminho, { agent: false, headers: referer ? { referer } : {} }, (r) => { r.resume(); r.on('end', ok); }).on('error', falha);
  });
  await pedir('/api/obras/42', 'https://xconstrucao.com.br/xgestao/obras');
  await pedir('/api/obras/42', 'https://xconstrucao.com.br/empreiteiro/obras');
  await pedir('/logo.png');
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(g.__xconMedicao!.pendentes(), 1);
  servidor.close();
  if (antes === undefined) delete process.env.REPLIT_DEPLOYMENT; else process.env.REPLIT_DEPLOYMENT = antes;
});
