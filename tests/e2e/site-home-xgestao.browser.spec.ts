import { expect, test, type Page } from '@playwright/test';

/**
 * Home do site (13/12/2026): menu com as seções, animações das seções Soluções e
 * Inovação e a vitrine de planos do xgestão. Só xgestão; nada do marketplace muda.
 */
const semRolagemLateral = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('home do site', () => {
  test('vitrine pública de planos: sem login, só dados públicos e com cache curto', async ({ request }) => {
    const r = await request.get('/api/plataforma/planos-xgestao');
    expect(r.status()).toBe(200);
    expect(r.headers()['cache-control']).toContain('s-maxage=300');
    const corpo = (await r.json()) as { planos: Array<Record<string, unknown>>; teste: { dias: number; plano: string } };
    expect(corpo.planos.map((p) => p.tier)).toEqual(['basic', 'basic_plus', 'premium']);
    for (const p of corpo.planos) expect(Object.keys(p).sort()).toEqual(['features', 'nome', 'tier', 'valorMensal']);
    expect(corpo.teste).toEqual({ dias: 90, plano: 'basic' });
  });

  test('computador: menu leva às seções e destaca a seção da tela', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const menu = page.locator('header nav');
    await expect(menu.getByRole('link')).toContainText(['Início', 'Soluções', 'Inovação', 'Planos', 'App']);
    for (const [nome, id] of [['Inovação', 'inovacao'], ['Planos', 'planos'], ['App', 'instalar-app'], ['Soluções', 'solucoes']]) {
      await menu.getByRole('link', { name: nome, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      await expect(menu.getByRole('link', { name: nome, exact: true })).toHaveAttribute('aria-current', 'location');
    }
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1);
  });

  test('planos com preço do banco, teste grátis no Basic e Basic Plus em destaque', async ({ page, request }) => {
    test.setTimeout(180_000);
    const { planos } = (await (await request.get('/api/plataforma/planos-xgestao')).json()) as { planos: Array<{ tier: string; valorMensal: number }> };
    await page.goto('/#planos');
    for (const p of planos) {
      const cartao = page.getByTestId(`home-plano-${p.tier}`);
      await expect(cartao).toContainText(p.valorMensal.toLocaleString('pt-BR'));
      await expect(page.getByTestId(`home-plano-${p.tier}-cta`)).toHaveAttribute('href', '/cadastro?perfil=xgestao');
    }
    await expect(page.getByTestId('home-plano-basic')).toContainText('90 dias grátis');
    await expect(page.getByTestId('home-plano-basic-cta')).toHaveText(/Testar 90 dias grátis/);
    await expect(page.getByTestId('home-plano-basic_plus')).toContainText('Mais escolhido');
    await expect(page.getByTestId('home-plano-premium')).not.toContainText('Mais escolhido');
  });

  test('animações tocam só na tela; com menos movimento mostram o quadro final', async ({ page, browser }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    const fluxo = page.getByTestId('animacao-fluxo-inovacao');
    const obra = page.getByTestId('animacao-obra-ao-vivo');
    await expect(fluxo).not.toHaveAttribute('data-tocando');
    await fluxo.scrollIntoViewIfNeeded();
    await expect(fluxo).toHaveAttribute('data-tocando', '');
    await expect(obra).not.toHaveAttribute('data-tocando');
    await obra.scrollIntoViewIfNeeded();
    await expect(obra).toHaveAttribute('data-tocando', '');
    await expect(fluxo).not.toHaveAttribute('data-tocando');

    const calma = await browser.newPage({ reducedMotion: 'reduce' });
    await calma.goto('/');
    const fluxoCalmo = calma.getByTestId('animacao-fluxo-inovacao');
    await fluxoCalmo.scrollIntoViewIfNeeded();
    await expect(fluxoCalmo.getByText('Tudo conectado na mesma plataforma.')).toBeVisible();
    await expect(fluxoCalmo).not.toHaveAttribute('data-tocando');
    expect(await fluxoCalmo.evaluate((el) => [...el.querySelectorAll('*')].filter((n) => getComputedStyle(n).animationName !== 'none').length)).toBe(0);
    await calma.close();
  });

  for (const [nome, width, height] of [['celular', 360, 780], ['iPad', 820, 1180]] as const) {
    test(`${nome}: menu em gaveta com as seções e nada vazando para o lado`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await page.getByRole('button', { name: 'Menu' }).click();
      const gaveta = page.getByRole('dialog');
      await expect(gaveta.getByRole('link')).toContainText(['Início', 'Soluções', 'Inovação', 'Planos', 'App']);
      await gaveta.getByRole('link', { name: 'Planos', exact: true }).click();
      await expect(gaveta).toBeHidden();
      await expect(page).toHaveURL(/#planos$/);
      for (const id of ['animacao-obra-ao-vivo', 'animacao-fluxo-inovacao', 'home-secao-planos']) {
        await page.getByTestId(id).scrollIntoViewIfNeeded();
        expect(await semRolagemLateral(page), id).toBeLessThanOrEqual(1);
      }
    });
  }
});
