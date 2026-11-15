import { expect, test, type Page } from '@playwright/test';
import { loginAs, SEED_ADMIN_EMAIL } from './helpers';
import { fecharDocumentosLegais } from './helpers-tema-painel';

/**
 * Duas abas abertas ao mesmo tempo renovam a sessão juntas. Antes, uma delas
 * levava "Sessão revogada" (401) e ia para o login. Com a trava entre abas, as
 * duas renovam em fila e continuam logadas.
 */
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

test('duas abas abertas juntas continuam logadas', async ({ context, page }) => {
  test.setTimeout(240_000);
  await loginAs(page.request, SEED_ADMIN_EMAIL);
  // Aquece a rota para as duas abas não disputarem a compilação do dev server.
  await page.goto(`${origemUI}/admin/xgestao`);
  await fecharDocumentosLegais(page);
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 90_000 });

  const outra = await context.newPage();
  const recusas: string[] = [];
  const vigiar = (aba: Page, nome: string) =>
    aba.on('response', (r) => {
      if (r.url().includes('/api/auth/refresh') && r.status() !== 200) recusas.push(`${nome}:${r.status()}`);
    });
  vigiar(page, 'A');
  vigiar(outra, 'B');

  for (let rodada = 0; rodada < 3; rodada += 1) {
    // As duas abas carregam juntas: cada uma renova a sessão ao abrir.
    await Promise.all([page.goto(`${origemUI}/admin/xgestao`), outra.goto(`${origemUI}/admin/xgestao`)]);
    // E voltam ao foco juntas: cada uma renova de novo.
    await Promise.all([page, outra].map((aba) => aba.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))));
    for (const aba of [page, outra]) {
      await fecharDocumentosLegais(aba);
      await expect(aba.locator('h1').first()).toBeVisible({ timeout: 60_000 });
      await expect(aba).toHaveURL(/\/admin\/xgestao/);
    }
  }
  await page.waitForTimeout(1_500);
  expect(recusas).toEqual([]);
  // Conferido de dentro de cada aba (o cookie é `secure`; a API do Playwright não o manda em http).
  for (const aba of [page, outra]) {
    expect(await aba.evaluate(async () => (await fetch('/api/auth/me', { credentials: 'include' })).status)).toBe(200);
  }
});
