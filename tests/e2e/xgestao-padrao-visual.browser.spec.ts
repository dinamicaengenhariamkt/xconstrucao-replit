import { expect, test, type Page } from '@playwright/test';
import { loginAs, SEED_ADMIN_EMAIL } from './helpers';
import { fecharDocumentosLegais } from './helpers-tema-painel';

/**
 * Padrão visual do admin xgestão: menu sem o sufixo "xgestão", dashboard sem os
 * botões de atalho, título igual em todas as telas, cards brancos com borda
 * visível no claro e o mesmo hover em todos, e o filtro de assinantes em select.
 */
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

const TELAS_ADMIN = [
  '/admin/xgestao',
  '/admin/xgestao/obras',
  '/admin/xgestao/assinantes',
  '/admin/xgestao/conversao',
  '/admin/xgestao/financeiro',
  '/admin/xgestao/engajamento',
  '/admin/xgestao/historico',
  '/admin/xgestao/configuracoes',
];

async function abrir(page: Page, caminho: string) {
  await page.goto(`${origemUI}${caminho}`);
  await fecharDocumentosLegais(page);
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 60_000 });
}

async function estiloTitulo(page: Page) {
  return page.locator('main h1, [data-sidebar="inset"] h1, h1').first().evaluate((h) => {
    const s = getComputedStyle(h);
    return { tamanho: s.fontSize, peso: s.fontWeight };
  });
}

/** Cor de fundo efetiva de um elemento (sobe até achar uma opaca). */
async function fundo(page: Page, seletor: string) {
  return page.locator(seletor).first().evaluate((el) => {
    let atual: Element | null = el;
    while (atual) {
      const cor = getComputedStyle(atual).backgroundColor;
      if (cor && cor !== 'rgba(0, 0, 0, 0)' && cor !== 'transparent') return cor;
      atual = atual.parentElement;
    }
    return 'rgb(255, 255, 255)';
  });
}

test('admin xgestão: menu, títulos e cards seguem o mesmo padrão', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
  await loginAs(page.request, SEED_ADMIN_EMAIL);
  await abrir(page, '/admin/xgestao');

  // Menu: "Dashboard" e os demais sem o sufixo.
  const menu = page.locator('[data-sidebar="sidebar"]').first();
  for (const rotulo of ['Dashboard', 'Obras', 'Assinantes', 'Conversão', 'Financeiro', 'Engajamento', 'Mês a mês']) {
    await expect(menu.getByRole('link', { name: rotulo, exact: true })).toBeVisible();
  }
  await expect(menu.getByRole('link', { name: / xgestão$/ })).toHaveCount(0);

  // Dashboard sem os botões de atalho ao lado do título.
  const pagina = page.getByTestId('admin-xgestao-page');
  await expect(pagina.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(pagina.locator('nav')).toHaveCount(0);

  // Card branco sobre a página cinza, com borda que se vê.
  const card = '[data-testid="xgestao-kpi-obras-ativas"]';
  await expect(page.locator(card)).toBeVisible();
  expect(await fundo(page, card)).toBe('rgb(255, 255, 255)');
  const borda = await page.locator(card).evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(borda).toBe('rgb(229, 231, 235)');

  // Mesmo hover nos cards do dashboard e da conversão.
  const hoverDe = async (seletor: string) => {
    const alvo = page.locator(seletor).first();
    await alvo.hover();
    await page.waitForTimeout(400);
    return alvo.evaluate((el) => {
      const s = getComputedStyle(el);
      return { borda: s.borderTopColor, sombra: s.boxShadow !== 'none', sobe: s.translate !== 'none' && s.translate !== '' };
    });
  };
  const hoverDashboard = await hoverDe(card);
  expect(hoverDashboard.sombra && hoverDashboard.sobe).toBe(true);

  // Título igual em todas as telas do admin.
  const estilos = new Map<string, string>();
  for (const caminho of TELAS_ADMIN) {
    await abrir(page, caminho);
    const { tamanho, peso } = await estiloTitulo(page);
    estilos.set(caminho, `${tamanho}/${peso}`);
    if (caminho.endsWith('/conversao')) {
      expect(await hoverDe('[data-testid="xgestao-funil-iniciados"]')).toEqual(hoverDashboard);
      expect(await hoverDe('[data-testid="xgestao-cancel-novas"]')).toEqual(hoverDashboard);
    }
    if (caminho.endsWith('/financeiro')) {
      // Só xgestão aqui: sem texto de marketplace e só os planos vendidos hoje.
      await expect(page.getByText(/marketplace|split/i)).toHaveCount(0);
      // Os três vigentes sempre; plano antigo só aparece se ainda houver alguém nele.
      for (const tier of ['basic', 'basic_plus', 'premium']) {
        await expect(page.getByTestId(`xgestao-distribuicao-${tier}`)).toBeVisible();
      }
      await expect(page.getByTestId('xgestao-distribuicao-free')).toHaveCount(0);
      // Cards de lucro com o mesmo hover do Dashboard.
      expect(await hoverDe('[data-testid="xgestao-lucro-receita"]')).toEqual(hoverDashboard);
    }
  }
  expect(new Set(estilos.values()), JSON.stringify(Object.fromEntries(estilos))).toEqual(new Set(['30px/800']));
});

test('assinantes: situação em select e mais filtros num painel que cabe no celular', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page.request, SEED_ADMIN_EMAIL);
  await abrir(page, '/admin/xgestao/assinantes');

  // Os botões de situação viraram um select.
  await expect(page.locator('[data-testid^="xgestao-assinantes-filtro-"]')).toHaveCount(0);
  await page.getByTestId('xgestao-assinantes-situacao').click();
  await page.getByTestId('xgestao-assinantes-filtro-em_teste').click();
  await page.waitForURL(/situacao=em_teste/);
  await expect(page.getByTestId('xgestao-assinantes-filtros-ativos')).toBeVisible();

  // Mais filtros: abre por cima, sem passar da largura da tela.
  await page.getByTestId('xgestao-assinantes-mais-filtros').click();
  const painel = page.locator('[data-radix-popper-content-wrapper]').last();
  await expect(painel).toBeVisible();
  const caixa = await painel.boundingBox();
  expect(caixa!.x).toBeGreaterThanOrEqual(0);
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(390);
  await page.getByTestId('xgestao-assinantes-nunca-contatado').click();
  await page.waitForURL(/contato=nunca/);
  await expect(page.getByTestId('xgestao-assinantes-nunca-contatado')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');

  // Limpar tira tudo da URL.
  await page.getByTestId('xgestao-assinantes-limpar').click();
  await page.waitForURL((url) => !url.search.includes('situacao') && !url.search.includes('contato'));
  await expect(page.getByTestId('xgestao-assinantes-filtros-ativos')).toHaveCount(0);

  // Nenhuma tela do admin rola para o lado no celular.
  for (const caminho of TELAS_ADMIN) {
    await abrir(page, caminho);
    const largura = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(largura, caminho).toBeLessThanOrEqual(390);
  }
});
