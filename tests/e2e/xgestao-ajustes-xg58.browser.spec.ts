import { expect, test, type Page } from '@playwright/test';
import { loginAs, uniqueEmail } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';

/** XG58 (30/12/2026) — fornecedores, especialidades, capa, acesso da equipe na obra e cursor. */
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

async function entrar(page: Page, email: string) {
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (chave: string) {
      return chave.startsWith('xgestao-tour-') ? '1' : original.call(this, chave);
    };
  });
  await loginAs(page.request, email);
}

test('XG58 fornecedores: desativar some da escolha, filtro mostra; lixeira vermelha', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg58-nav-forn');
  const a = await (await request.post('/api/xgestao/fornecedores', { data: { nome: 'Alfa Pinturas', servico: 'Pintura' } })).json();
  await request.post('/api/xgestao/fornecedores', { data: { nome: 'Beta Hidráulica', servico: 'Hidráulica' } });
  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/fornecedores`);
  await expect(page.getByTestId(`xgestao-fornecedor-excluir-${a.row.id}`)).toHaveClass(/text-red-600/);
  await page.getByTestId(`xgestao-fornecedor-situacao-${a.row.id}`).click();
  await expect(page.locator('[data-variante="success"]').filter({ hasText: 'Alfa Pinturas desativado' })).toBeVisible();
  await expect(page.getByTestId(`xgestao-fornecedor-desativado-${a.row.id}`)).toBeVisible();
  await page.getByTestId('xgestao-fornecedor-filtro-ativos').click();
  await expect(page.getByTestId(`xgestao-fornecedor-${a.row.id}`)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Beta Hidráulica' })).toBeVisible();
  await page.getByTestId('xgestao-fornecedor-filtro-desativados').click();
  await expect(page.getByTestId(`xgestao-fornecedor-${a.row.id}`)).toBeVisible();
  await page.getByTestId(`xgestao-fornecedor-situacao-${a.row.id}`).click();
  await expect(page.locator('[data-variante="success"]').filter({ hasText: 'Alfa Pinturas reativado' })).toBeVisible();
});

test('XG58 especialidades: selecionar e limpar todas de uma vez', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg58-nav-esp');
  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/configuracoes?tab=empresa`);
  const grupo = page.getByTestId('xgestao-empresa-especialidades');
  const caixas = grupo.getByRole('checkbox');
  await page.getByTestId('xgestao-especialidades-todas').click();
  const total = await caixas.count();
  expect(total).toBeGreaterThan(3);
  for (let i = 0; i < total; i++) await expect(caixas.nth(i)).toBeChecked();
  await expect(page.getByTestId('xgestao-especialidades-todas')).toHaveText('Limpar todas');
  await page.getByTestId('xgestao-especialidades-todas').click();
  for (let i = 0; i < total; i++) await expect(caixas.nth(i)).not.toBeChecked();
});

test('XG58 obra sem capa convida a pôr a foto; equipe da empresa ganha acesso pela obra; menu com mãozinha', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg58-nav-obra', { assinar: 'basic_plus' });
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG58 obra', endereco: 'Rua de Teste, 58' } })).json() as { id: string };
  const email = uniqueEmail('xg58-nav-colab');
  const convite = await request.post('/api/xgestao/membros', { data: { nome: 'Rafa Colab', email, papel: 'colaborador', obras: [] } });
  expect(convite.status()).toBe(201);
  const membroId = ((await convite.json()) as { row: { id: string } }).row.id;

  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/obras`);
  await expect(page.getByTestId(`obra-card-sem-capa-${obra.id}`)).toContainText('Adicionar foto de capa');

  // Cursor de clique nos itens do menu da conta.
  await page.getByLabel('Abrir menu da conta').first().click();
  const item = page.getByRole('menuitem').first();
  await expect(item).toBeVisible();
  expect(await item.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
  await page.keyboard.press('Escape');

  await page.goto(`${origemUI}/xgestao/obras/${obra.id}`);
  await expect(page.getByTestId('xgestao-capa-vazia')).toContainText('Adicionar foto de capa');
  await expect(page.getByTestId('xgestao-trocar-capa')).toHaveAttribute('data-sem-capa', 'true');
  await expect(page.getByTestId('xgestao-trocar-capa')).toContainText('Adicionar capa');

  const secao = page.getByTestId('xgestao-obra-acessos');
  await secao.scrollIntoViewIfNeeded();
  await expect(secao).toContainText('Ninguém da equipe acessa esta obra');
  await page.locator('[data-tour="equipe-obra"]').getByRole('button', { name: 'Adicionar Membro' }).first().click();
  await page.getByTestId('membro-escolher-equipe').getByRole('button', { name: 'Escolher da equipe' }).click();
  const janela = page.getByTestId('xgestao-obra-dar-acesso-dialog');
  await janela.getByTestId('xgestao-obra-dar-acesso-pessoa').selectOption(membroId);
  await janela.getByRole('button', { name: 'Ver e editar' }).click();
  await janela.getByTestId('xgestao-obra-dar-acesso-confirmar').click();
  await expect(page.locator('[data-variante="success"]').filter({ hasText: 'Acesso liberado' })).toBeVisible();
  await expect(page.getByTestId(`xgestao-obra-acesso-${membroId}`)).toContainText('Rafa Colab');
  await expect(page.getByTestId(`xgestao-obra-acesso-permissao-${membroId}`)).toHaveValue('editar');
  await page.getByTestId(`xgestao-obra-acesso-permissao-${membroId}`).selectOption('visualizar');
  await expect(page.locator('[data-variante="success"]').filter({ hasText: 'Permissão alterada' })).toBeVisible();
  const membros = await (await request.get('/api/xgestao/membros')).json() as { rows: Array<{ id: string; obras: Array<{ permissao: string }> }> };
  expect(membros.rows.find((m) => m.id === membroId)?.obras[0]?.permissao).toBe('visualizar');
});
