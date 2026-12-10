import { deflateSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';

export const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

/** Computador e celular de verdade: no celular há toque e não existe "passar o mouse". */
export const TELAS = [
  { nome: 'computador', use: { viewport: { width: 1440, height: 900 } } },
  { nome: 'celular', use: { viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true } },
] as const;

/** Login pela tela, com os avisos de primeira visita dispensados. */
export async function entrar(page: Page, email: string, caminho: string, senha = 'Xconstr@E2E2026!') {
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (chave: string) {
      return chave.startsWith('xgestao-tour-') ? '1' : original.call(this, chave);
    };
  });
  await page.goto(`${origemUI}/login?perfil=xgestao&next=${encodeURIComponent(caminho)}`);
  await page.getByTestId('input-email').fill(email);
  await page.getByTestId('input-password').fill(senha);
  await page.waitForTimeout(3_500);
  const login = page.waitForResponse((r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST');
  await page.getByTestId('button-login').click();
  expect((await login).status()).toBe(200);
  await page.waitForURL((url) => url.pathname === caminho, { timeout: 90_000 });
  await dispensarAvisos(page);
}

export async function dispensarAvisos(page: Page) {
  const legal = page.getByRole('dialog', { name: 'Atualizamos nossos documentos' });
  await legal.waitFor({ state: 'visible', timeout: 3_000 }).catch(() => undefined);
  if (await legal.isVisible()) await legal.getByRole('button', { name: 'Agora não' }).click();
  const oferta = page.getByTestId('button-oferta-agora-nao');
  if (await oferta.isVisible().catch(() => false)) await oferta.click();
}

export async function abrirAba(page: Page, nome: string) {
  await page.getByRole('button', { name: nome, exact: true }).click();
}

/** A página não pode rolar para o lado: é o sintoma de algo maior que a tela do celular. */
export async function semRolagemLateral(page: Page) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, 'a tela não pode rolar para o lado').toBeLessThanOrEqual(1);
}

/** PNG válido, para o caminho real de upload. */
export function pngDeTeste(lado = 64): Buffer {
  const crcTabela = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (dados: Buffer) => {
    let c = 0xffffffff;
    for (const b of dados) c = crcTabela[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const bloco = (tipo: string, dados: Buffer) => {
    const corpo = Buffer.concat([Buffer.from(tipo), dados]);
    const tamanho = Buffer.alloc(4);
    tamanho.writeUInt32BE(dados.length);
    const soma = Buffer.alloc(4);
    soma.writeUInt32BE(crc(corpo));
    return Buffer.concat([tamanho, corpo, soma]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0);
  ihdr.writeUInt32BE(lado, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const linha = Buffer.concat([Buffer.from([0]), Buffer.alloc(lado * 3, 0x66)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(Buffer.concat(Array.from({ length: lado }, () => linha)))),
    bloco('IEND', Buffer.alloc(0)),
  ]);
}

/** Botões do painel da aba e da equipe ficam dentro do próprio cartão (defeito visto em 360 px, 10/12). */
export async function nadaForaDoCartao(page: Page, onde: string) {
  const fora = await page.evaluate(() => ['[data-tour="painel-aba"]', '[data-tour="equipe-obra"]'].flatMap((seletor) => {
    const cartao = document.querySelector(seletor);
    if (!cartao) return [`sem ${seletor}`];
    const limite = cartao.getBoundingClientRect().right;
    return [...cartao.querySelectorAll('button, a')]
      .filter((b) => b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().right > limite + 1)
      .filter((b) => !b.closest('.overflow-x-auto, .overflow-auto'))
      .map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim().slice(0, 40));
  }));
  expect(fora, `${onde}: botão para fora do cartão`).toEqual([]);
}
