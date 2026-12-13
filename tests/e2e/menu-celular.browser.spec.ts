import { expect, test, type Page } from '@playwright/test';
import { loginAs, SEED_ADMIN_EMAIL } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';

/**
 * 13/11/2026 — no celular o menu lateral é uma gaveta. Ao tocar num item ela
 * precisa fechar, senão parece que o toque não funcionou (relato do Guilherme).
 */
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';
const gaveta = (page: Page) => page.locator('[data-sidebar="sidebar"][data-mobile="true"]');

async function pularTourEAvisos(page: Page) {
  // O selo do Next em desenvolvimento fica por cima da barra; não existe no site publicado.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const estilo = document.createElement('style');
      estilo.textContent = 'nextjs-portal { display: none !important; }';
      document.head.append(estilo);
    });
  });
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (chave: string) {
      if (chave.startsWith('xgestao-tour-') || chave === 'xgestao:instalar-app-dispensado') return '1';
      return original.call(this, chave);
    };
  });
}

async function fecharDocumentosLegais(page: Page) {
  const legal = page.getByRole('dialog', { name: 'Atualizamos nossos documentos' });
  await legal.waitFor({ state: 'visible', timeout: 3000 }).catch(() => undefined);
  if (await legal.isVisible()) await legal.getByRole('button', { name: 'Agora não' }).click();
}

test.describe('menu lateral no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('xgestão: barra de baixo troca de tela num toque e o Mais leva ao resto', async ({ page }) => {
    const { email } = await novoAssinanteHomologacao(page.request, 'menu-celular');
    await pularTourEAvisos(page);
    await page.goto(`${origemUI}/login?perfil=xgestao&next=${encodeURIComponent('/xgestao/dashboard')}`);
    await page.getByTestId('input-email').fill(email);
    await page.getByTestId('input-password').fill('Xconstr@E2E2026!');
    await page.waitForTimeout(3500);
    await page.getByTestId('button-login').click();
    await page.waitForURL('**/xgestao/**');
    await fecharDocumentosLegais(page);

    // 10/12/2026: no xgestão a gaveta deu lugar à barra de baixo.
    const barra = page.getByRole('navigation', { name: 'Navegação principal' });
    await expect(page.locator('[data-sidebar="trigger"]')).toBeHidden();
    await expect(barra.getByRole('link')).toHaveText(['Início', 'Obras', 'Equipe', 'Fornecedores']);
    for (const [nome, caminho] of [['Obras', 'obras'], ['Equipe', 'equipe'], ['Fornecedores', 'fornecedores'], ['Início', 'dashboard']]) {
      await barra.getByRole('link', { name: nome }).click();
      await expect(page).toHaveURL(new RegExp(`/xgestao/${caminho}$`));
      await expect(barra.locator('[aria-current="page"]')).toHaveText([nome]);
      await expect(barra).toBeInViewport({ ratio: 1 });
    }

    // Tocar na tela em que já está volta ao topo.
    const rolagem = () => page.evaluate(() => document.querySelector('[data-app="xgestao"] main')!.scrollTop);
    await page.evaluate(() => {
      const main = document.querySelector('[data-app="xgestao"] main')!;
      main.firstElementChild!.setAttribute('style', 'min-height: 3000px');
      main.scrollTo(0, 900);
    });
    expect(await rolagem()).toBeGreaterThan(0);
    await barra.getByRole('link', { name: 'Início' }).click();
    await expect.poll(rolagem).toBe(0);

    // "Mais": cada item fecha o menu e abre a tela certa.
    const mais = page.getByTestId('xgestao-menu-mais');
    for (const [nome, busca] of [['Meu perfil', '?tab=perfil'], ['Plano e uso', '?tab=plano'], ['Configurações', '']]) {
      await page.getByTestId('xgestao-barra-mais').click();
      await mais.getByRole('link', { name: nome }).click();
      await expect(mais).toBeHidden();
      await expect.poll(() => { const u = new URL(page.url()); return u.pathname + u.search; }).toBe(`/xgestao/configuracoes${busca}`);
    }

    await page.getByTestId('xgestao-barra-mais').click();
    await mais.getByRole('radio', { name: 'Escuro' }).click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await mais.getByRole('radio', { name: 'Claro' }).click();
    await expect(page.locator('body')).not.toHaveClass(/dark/);

    // Teclado aberto: a barra sai para sobrar tela; volta ao terminar.
    await page.keyboard.press('Escape');
    await barra.getByRole('link', { name: 'Obras' }).click();
    await expect(page).toHaveURL(/obras$/);
    const campo = page.locator('[data-app="xgestao"] main input').first();
    await campo.focus();
    await page.setViewportSize({ width: 390, height: 500 });
    await expect(barra).toBeHidden();
    await campo.blur();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(barra).toBeVisible();

    // Telas estreitas: os nomes cabem inteiros.
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 700 });
      expect(await barra.evaluate((n) => [...n.querySelectorAll('a, button')].filter((e) => e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }

    // iPad em pé: igual ao celular, sem o menu lateral ocupando a tela.
    const lateral = page.locator('[data-slot="sidebar"]').getByRole('link', { name: 'Minhas Obras' });
    for (const [width, height] of [[768, 1024], [820, 1180]]) {
      await page.setViewportSize({ width, height });
      await expect(barra).toBeVisible();
      await expect(lateral).toBeHidden();
      expect(await page.evaluate(() => document.querySelector('[data-app="xgestao"] main')!.getBoundingClientRect().left)).toBe(0);
    }

    // Tablet deitado, notebook e computador seguem com o menu lateral.
    for (const [width, height] of [[1024, 768], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await expect(barra).toBeHidden();
      await expect(lateral).toBeVisible();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('xgestao-barra-mais').click();
    await page.getByTestId('xgestao-mais-sair').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/xgestao/'));
  });

  test('admin: tocar num item fecha a gaveta', async ({ page }) => {
    await loginAs(page.request, SEED_ADMIN_EMAIL);
    await page.goto(`${origemUI}/admin/xgestao`);
    await fecharDocumentosLegais(page);
    await page.locator('[data-sidebar="trigger"]').first().click();
    await expect(gaveta(page)).toBeVisible();
    const link = gaveta(page).getByRole('link').nth(1);
    await link.click();
    await expect(gaveta(page)).toBeHidden();
  });
});
