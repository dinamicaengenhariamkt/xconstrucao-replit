import { expect, test, type Page } from '@playwright/test';
import { loginAs, SEED_ADMIN_EMAIL } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { fecharDocumentosLegais, pularTourEAvisos } from './helpers-tema-painel';

/**
 * Barra de cima e menu lateral do xgestão: a mesma peça no painel do empreiteiro
 * e no admin xgestão. Na barra fica só o nome e a foto; o contexto, o plano e o
 * tema aparecem ao abrir o menu da conta. O admin do marketplace não muda.
 */
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

async function conferirBarra(page: Page, esperado: { subtitulo: string; contexto: string; area: string; comPlano: boolean; sairLateral: string; abreEm: string }) {
  const barra = page.locator('header').filter({ has: page.getByRole('button', { name: 'Abrir menu da conta' }) });
  await expect(barra.getByText(esperado.subtitulo)).toBeVisible();
  const conta = page.getByRole('button', { name: 'Abrir menu da conta' });
  // Na barra: só o nome (sem a linha do contexto, sem selo de plano).
  await expect(conta).not.toContainText(esperado.contexto);
  expect((await conta.innerText()).trim().split('\n').filter(Boolean).length).toBeLessThanOrEqual(2); // nome + iniciais
  // Sem busca, sino ou divisor do admin do marketplace.
  await expect(barra.getByTestId('button-search')).toHaveCount(0);
  await expect(barra.getByRole('button', { name: 'Notificações' })).toHaveCount(0);

  await conta.click();
  await expect(page.getByTestId('painel-conta-contexto')).toHaveText(esperado.contexto);
  await expect(page.getByTestId('painel-conta-plano')).toHaveCount(esperado.comPlano ? 1 : 0);
  // Tema: só a opção escolhida; as três aparecem ao tocar nela.
  await expect(page.getByTestId('painel-tema-atual')).toContainText('Tema: Automático');
  await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  await page.getByTestId('painel-tema-atual').click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(3);
  await page.keyboard.press('Escape');

  // Menu lateral: rótulo da área, logo e Sair no rodapé.
  const lateral = page.locator('[data-sidebar="sidebar"]').first();
  await expect(lateral.getByText(esperado.area, { exact: true })).toBeVisible();
  await expect(page.getByTestId(esperado.sairLateral)).toBeVisible();
  // "Instalar app" nos dois, dizendo onde o app abre para essa pessoa.
  await lateral.getByTestId('xgestao-sidebar-instalar-app').click();
  await expect(page.getByTestId('dialog-instalar-app')).toContainText(`abre direto ${esperado.abreEm}.`);
  await page.keyboard.press('Escape');
  return {
    fundo: await barra.evaluate((el) => getComputedStyle(el).backgroundColor),
    altura: await barra.evaluate((el) => Math.round(el.getBoundingClientRect().height)),
  };
}

test('barra de cima e menu lateral iguais no painel e no admin xgestão', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await novoAssinanteHomologacao(page.request, 'barras');
  await pularTourEAvisos(page);
  await page.goto(`${origemUI}/xgestao/dashboard`);
  await fecharDocumentosLegais(page);
  const painel = await conferirBarra(page, {
    subtitulo: 'Gestão das suas próprias obras',
    contexto: 'Conta xgestão',
    area: 'Área xgestão',
    comPlano: true,
    sairLateral: 'xgestao-sidebar-logout',
    abreEm: 'nas suas obras',
  });

  await page.context().clearCookies();
  await loginAs(page.request, SEED_ADMIN_EMAIL);
  await page.goto(`${origemUI}/admin/xgestao`);
  await fecharDocumentosLegais(page);
  const admin = await conferirBarra(page, {
    subtitulo: 'Gestão da plataforma',
    contexto: 'Administrador xgestão',
    area: 'Admin xgestão',
    comPlano: false,
    sairLateral: 'admin-sidebar-logout',
    abreEm: 'na administração do xgestão',
  });
  expect(admin).toEqual(painel);

  // O app instalado abre /xgestao/dashboard: o admin já logado vai para a área dele, sem passar pelo login.
  await page.goto(`${origemUI}/xgestao/dashboard`);
  await expect(page).toHaveURL(/\/admin\/xgestao$/);
});

test('admin do marketplace continua com a barra dele', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAs(page.request, SEED_ADMIN_EMAIL);
  await page.goto(`${origemUI}/admin/saude`);
  await fecharDocumentosLegais(page);
  await expect(page.getByTestId('button-search')).toBeVisible();
  await expect(page.getByTestId('painel-conta-contexto')).toHaveCount(0);
  await page.locator('[aria-label="Abrir menu da conta"]').click();
  await expect(page.getByTestId('painel-tema-atual')).toHaveCount(0);
});
