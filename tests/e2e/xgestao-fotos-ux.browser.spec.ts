import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { loginAs, logout, SEED_ADMIN_EMAIL } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { fecharDocumentosLegais, pularTourEAvisos } from './helpers-tema-painel';

/**
 * Fotos das telas do xgestão (admin e painel) no claro, para revisão visual.
 * Só roda com XG_FOTOS=<pasta>; não faz parte da suíte.
 */
const pasta = process.env.XG_FOTOS;
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

async function foto(page: Page, nome: string, largura: number) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${pasta}/${nome}-${largura}.png`, fullPage: true });
}

test.skip(!pasta, 'só para gerar fotos (XG_FOTOS)');

for (const largura of [1280, 390]) {
  test(`fotos do xgestão no claro, ${largura}px`, async ({ page }) => {
    test.setTimeout(420_000);
    mkdirSync(pasta!, { recursive: true });
    // Alto: o conteúdo rola dentro do layout, então a foto de página inteira não pega o fim.
    await page.setViewportSize({ width: largura, height: largura < 500 ? 2400 : 2000 });
    await page.emulateMedia({ colorScheme: 'light' });

    // Painel do empreiteiro, com uma obra.
    await novoAssinanteHomologacao(page.request, `fotos-${largura}`, { assinar: 'premium' });
    const criada = await page.request.post('/api/xgestao/obras', {
      data: { nome: 'E2E fotos', endereco: 'Rua Augusta 1500', cidade: 'São Paulo', uf: 'SP' },
    });
    expect(criada.status(), await criada.text()).toBe(201);
    const { id: obraId } = (await criada.json()) as { id: string };
    await pularTourEAvisos(page);
    for (const [nome, caminho] of [
      ['painel-dashboard', '/xgestao/dashboard'],
      ['painel-obras', '/xgestao/obras'],
      ['painel-obra', `/xgestao/obras/${obraId}`],
      ['painel-equipe', '/xgestao/equipe'],
      ['painel-config', '/xgestao/configuracoes'],
    ] as const) {
      await page.goto(`${origemUI}${caminho}`);
      await fecharDocumentosLegais(page);
      await foto(page, nome, largura);
    }
    await logout(page.request);

    // Admin do xgestão.
    await loginAs(page.request, SEED_ADMIN_EMAIL);
    const lista = await page.request.get('/api/admin/xgestao/assinantes');
    const corpo = lista.ok() ? ((await lista.json()) as { rows?: Array<{ userId: string }> }) : {};
    const assinanteId = corpo.rows?.[0]?.userId;
    const telas: Array<[string, string]> = [
      ['admin-dashboard', '/admin/xgestao'],
      ['admin-assinantes', '/admin/xgestao/assinantes'],
      ['admin-obras', '/admin/xgestao/obras'],
      ['admin-obra', `/admin/xgestao/obras/${obraId}`],
      ['admin-conversao', '/admin/xgestao/conversao'],
      ['admin-financeiro', '/admin/xgestao/financeiro'],
      ['admin-engajamento', '/admin/xgestao/engajamento'],
      ['admin-historico', '/admin/xgestao/historico'],
      ['admin-config', '/admin/xgestao/configuracoes'],
    ];
    if (assinanteId) telas.push(['admin-assinante', `/admin/xgestao/assinantes/${assinanteId}`]);
    for (const [nome, caminho] of telas) {
      await page.goto(`${origemUI}${caminho}`);
      await fecharDocumentosLegais(page);
      await foto(page, nome, largura);
    }

    // Estados de hover, só no computador.
    if (largura > 500) {
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto(`${origemUI}/admin/xgestao/conversao`);
      await fecharDocumentosLegais(page);
      await page.getByTestId('xgestao-funil-iniciados').hover();
      await foto(page, 'hover-conversao-card', largura);
      await page.goto(`${origemUI}/admin/xgestao/historico`);
      await fecharDocumentosLegais(page);
      await page.locator('[data-sidebar="sidebar"]').first().getByRole('link', { name: /Mês a mês/ }).hover();
      await foto(page, 'hover-historico-menu', largura);
      await page.getByTestId('xgestao-historico-tabela').locator('tbody tr').first().hover();
      await foto(page, 'hover-historico-linha', largura);
    }
  });
}
