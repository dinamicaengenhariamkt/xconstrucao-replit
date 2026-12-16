import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { obras, users } from '@shared/db/schema';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { loginAs, SEED_ADMIN_EMAIL } from './helpers';
import { abrirAba, dispensarAvisos, entrar } from './helpers-xgestao-tela';

/**
 * Jornada no PostHog: quais passos saem e, principalmente, o que NÃO sai.
 * A medição só liga no domínio publicado, então o navegador resolve esse domínio
 * para o servidor de teste. Nada chega ao PostHog: o envio é interceptado aqui.
 */
const PORTA = process.env.E2E_PORT ?? '3010';
const PORTA_HTTPS = Number(PORTA) + 433;
const SITE = `https://xconstrucao.com.br:${PORTA_HTTPS}`;

/** Os cookies da sessão só valem em HTTPS: um repassador local com certificado descartável. */
function abrirHttps(): Promise<https.Server> {
  const pasta = mkdtempSync(path.join(tmpdir(), 'jornada-'));
  const [chave, cert] = ['chave.pem', 'cert.pem'].map((f) => path.join(pasta, f));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=xconstrucao.com.br', '-keyout', chave, '-out', cert], { stdio: 'ignore' });
  const servidor = https.createServer({ key: readFileSync(chave), cert: readFileSync(cert) }, (req, res) => {
    const destino = http.request({ host: '127.0.0.1', port: PORTA, path: req.url, method: req.method, headers: { ...req.headers, 'x-forwarded-proto': 'https' } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    destino.on('error', () => res.destroy());
    req.pipe(destino);
  });
  // O Next em desenvolvimento só termina de montar a página com o WebSocket dele ligado.
  servidor.on('upgrade', (req, socket, inicio) => {
    const destino = net.connect(Number(PORTA), '127.0.0.1', () => {
      destino.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${String(v)}`).join('\r\n')}\r\n\r\n`);
      destino.write(inicio);
      destino.pipe(socket).pipe(destino);
    });
    destino.on('error', () => socket.destroy());
    socket.on('error', () => destino.destroy());
  });
  rmSync(pasta, { recursive: true });
  return new Promise((ok) => servidor.listen(PORTA_HTTPS, '127.0.0.1', () => ok(servidor)));
}

let servidor: https.Server;
test.beforeAll(async () => { servidor = await abrirHttps(); });
test.afterAll(() => { servidor.closeAllConnections(); servidor.close(); });

test.use({
  baseURL: SITE,
  ignoreHTTPSErrors: true,
  // A biblioteca descarta navegador automatizado: bom em produção, aqui é preciso passar por pessoa.
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  launchOptions: {
    executablePath: process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ['--host-resolver-rules=MAP xconstrucao.com.br 127.0.0.1', '--disable-blink-features=AutomationControlled'],
  },
});

type Evento = { event: string; properties: Record<string, unknown> };

async function interceptar(page: Page) {
  const eventos: Evento[] = [];
  const bruto: string[] = [];
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgentData', { value: undefined }));
  await page.context().route(/otel\./, (rota) => rota.abort());
  await page.context().route(/posthog\.com/, async (rota) => {
    const corpo = rota.request().postDataBuffer();
    if (corpo) {
      const texto = (corpo[0] === 0x1f && corpo[1] === 0x8b ? gunzipSync(corpo) : corpo).toString('utf8');
      bruto.push(texto);
      const dados = JSON.parse(texto) as Evento | Evento[] | { batch: Evento[] };
      eventos.push(...(Array.isArray(dados) ? dados : 'batch' in dados ? dados.batch : [dados]));
    }
    await rota.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"status":"Ok"}' });
  });
  const ver = (nome: string) => eventos.filter((e) => e.event === nome);
  return { eventos, bruto, ver };
}

test('a jornada sai com os passos certos e sem dado pessoal', async ({ page, playwright }) => {
  test.setTimeout(300_000);
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORTA}` });
  const { email } = await novoAssinanteHomologacao(request, 'jornada', { assinar: 'premium' });
  const criada = await request.post('/api/xgestao/obras', { data: { nome: 'E2E Casa da Maria', endereco: 'Rua Sigilosa, 15' } });
  const obraId = ((await criada.json()) as { id: string }).id;
  const [dono] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  const { eventos, bruto, ver } = await interceptar(page);
  page.setDefaultTimeout(30_000);
  try {
    await page.goto('/verificar-email?email=pessoa@exemplo.com');
    await expect.poll(() => ver('$pageview').length, { timeout: 60_000 }).toBeGreaterThan(0);
    const fluxo = (evento: string, nome: string) => ver(evento).filter((e) => e.properties.fluxo === nome);

    // Senha errada: erro no fluxo de entrar, com o código da resposta.
    await page.goto('/login?perfil=xgestao');
    await page.getByTestId('input-email').fill(email);
    await page.getByTestId('input-password').fill('senha-errada-1A!');
    await page.waitForTimeout(8_000);
    await page.getByTestId('button-login').click();
    await expect.poll(() => fluxo('fluxo_erro', 'entrar').length, { timeout: 60_000 }).toBe(1);
    expect(fluxo('fluxo_erro', 'entrar')[0].properties).toMatchObject({ status: 401, papel: 'visitante' });

    await entrar(page, email, `/xgestao/obras/${obraId}`);
    await expect.poll(() => ver('xgestao_aberto').length, { timeout: 60_000 }).toBeGreaterThan(0);
    await expect.poll(() => fluxo('fluxo_concluido', 'entrar').length, { timeout: 30_000 }).toBeGreaterThan(0);
    expect(ver('$identify')[0].properties.distinct_id).toBe(dono.id);
    await page.waitForTimeout(3_000);
    // Quem entrou não desistiu.
    expect(fluxo('fluxo_abandonado', 'entrar')).toEqual([]);

    // Abriu e desistiu.
    await abrirAba(page, 'Etapas');
    const nova = page.getByRole('button', { name: /Nova etapa|Adicionar etapa/i }).first();
    await nova.click();
    await expect.poll(() => fluxo('fluxo_iniciado', 'etapa_criar').length, { timeout: 30_000 }).toBe(1);
    await page.keyboard.press('Escape');
    await expect.poll(() => fluxo('fluxo_abandonado', 'etapa_criar').length, { timeout: 30_000 }).toBe(1);

    // Abriu e concluiu: não conta como desistência.
    await nova.click();
    await page.getByTestId('input-etapa-nome').fill('Reboco sigiloso');
    await page.getByTestId('button-criar-etapa').click();
    await expect.poll(() => fluxo('fluxo_concluido', 'etapa_criar').length, { timeout: 60_000 }).toBe(1);
    await page.waitForTimeout(4_000);
    expect(fluxo('fluxo_abandonado', 'etapa_criar')).toHaveLength(1);
    expect(fluxo('fluxo_concluido', 'etapa_criar')[0].properties).toMatchObject({
      area: 'xgestao', papel: 'assinante', status: 201, $pathname: '/xgestao/obras/:id', distinct_id: dono.id,
    });

    // Marketplace fora: abrir uma área dele não gera evento.
    await page.waitForTimeout(4_000);
    const antes = eventos.length;
    await page.goto('/cadastro?perfil=contratante');
    await page.waitForTimeout(8_000);
    expect(eventos.slice(antes).filter((e) => e.event !== '$pageleave').map((e) => e.event)).toEqual([]);

    const tudo = bruto.join('\n');
    for (const dado of [email, 'pessoa@exemplo.com', 'Maria', 'Sigilosa', 'sigiloso', obraId, 'email=']) {
      expect(tudo.includes(dado), `vazou: ${dado}`).toBe(false);
    }
    expect((await page.context().cookies()).filter((c) => c.name.startsWith('ph_'))).toEqual([]);
    console.log('eventos:', eventos.map((e) => `${e.event}${e.properties.fluxo ? ':' + String(e.properties.fluxo) : ''}`).join(', '), '| campos:', [...new Set(eventos.flatMap((e) => Object.keys(e.properties)))].join(', '));
  } finally {
    await db.delete(obras).where(eq(obras.id, obraId));
    await request.dispose();
  }
});

test('o admin do xgestão é medido à parte, e fora dele nada sai', async ({ page, context, playwright }) => {
  test.setTimeout(300_000);
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORTA}` });
  await loginAs(request, SEED_ADMIN_EMAIL);
  const { cookies } = await request.storageState();
  await context.addCookies(cookies.map((c) => ({ ...c, domain: 'xconstrucao.com.br' })));
  const { eventos, bruto, ver } = await interceptar(page);
  page.setDefaultTimeout(60_000);
  await page.goto('/admin/xgestao/configuracoes');
  await dispensarAvisos(page);
  await expect.poll(() => ver('$identify').length, { timeout: 60_000 }).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Administradores' }).or(page.getByRole('tab', { name: 'Administradores' })).first().click();
  await page.getByRole('button', { name: /Adicionar administrador/i }).first().click();
  await expect.poll(() => ver('fluxo_iniciado').map((e) => e.properties.fluxo), { timeout: 30_000 }).toContain('admin_administrador_criar');
  await page.keyboard.press('Escape');
  await expect.poll(() => ver('fluxo_abandonado').map((e) => e.properties.fluxo), { timeout: 30_000 }).toContain('admin_administrador_criar');
  expect(ver('$pageview').at(-1)?.properties).toMatchObject({ area: 'admin-xgestao', papel: 'admin' });
  expect(bruto.join().includes(SEED_ADMIN_EMAIL)).toBe(false);

  // Painel da plataforma (marketplace): silêncio.
  await page.waitForTimeout(4_000);
  const antes = eventos.length;
  await page.goto('/admin');
  await page.waitForTimeout(8_000);
  if (new URL(page.url()).pathname === '/admin') {
    expect(eventos.slice(antes).filter((e) => e.event !== '$pageleave').map((e) => e.event)).toEqual([]);
  }
  await request.dispose();
});
