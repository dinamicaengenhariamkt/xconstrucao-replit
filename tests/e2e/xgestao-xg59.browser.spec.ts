import { expect, test, type Page } from '@playwright/test';
import { loginAs, uniqueEmail } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';

/** XG59 (01/01/2027) — links, detalhes da obra, equipe na obra e vagas. */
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
const toast = (page: Page, texto: string) => page.locator('[data-variante="success"]').filter({ hasText: texto });

test.use({ viewport: { width: 1440, height: 900 } });

test('XG59 links: modal largo, desativar/reativar e excluir pelo card da obra', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg59-nav-link', { assinar: 'basic_plus' });
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG59 links', endereco: 'Rua de Teste, 59' } })).json() as { id: string };
  const a = ((await (await request.post(`/api/xgestao/obras/${obra.id}/share`, { data: { nome: 'Cliente' } })).json()) as { share: { id: string } }).share.id;
  const b = ((await (await request.post(`/api/xgestao/obras/${obra.id}/share`, { data: { nome: 'Arquiteto' } })).json()) as { share: { id: string } }).share.id;

  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/obras/${obra.id}`);
  const bloco = page.getByTestId('detalhes-link-publico');
  await bloco.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('detalhes-link-status')).toHaveText('2 links ativos');

  await page.getByTestId(`link-publico-desativar-${a}`).click();
  await expect(toast(page, 'Link "Cliente" desativado')).toBeVisible();
  await expect(page.getByTestId('detalhes-link-desativado')).toBeVisible();
  await expect(page.getByTestId('detalhes-link-status')).toHaveText('1 link ativo');
  await page.getByTestId(`link-publico-reativar-${a}`).click();
  await expect(toast(page, 'Link "Cliente" reativado')).toBeVisible();

  await page.getByTestId(`link-publico-excluir-${b}`).click();
  await page.getByTestId('link-publico-excluir-confirmar').click();
  await expect(toast(page, 'Link "Arquiteto" excluído')).toBeVisible();
  await expect(page.getByTestId(`detalhes-link-${b}`)).toHaveCount(0);

  // Modal "Compartilhar": no computador, duas colunas lado a lado.
  await page.getByTestId('detalhes-link-gerenciar').click();
  const url = page.getByTestId('xgestao-share-url');
  const secao = page.getByTestId('xgestao-secao-diario');
  await expect(url).toBeVisible();
  const [caixaUrl, caixaSecao] = [await url.boundingBox(), await secao.boundingBox()];
  expect(caixaSecao!.x).toBeGreaterThan(caixaUrl!.x + caixaUrl!.width / 2);
});

test('XG59 detalhes: Salvar só com mudança; excluir obra pede motivo', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg59-nav-obra');
  const nome = `E2E XG59 obra ${Date.now()}`;
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome, endereco: 'Rua de Teste, 59' } })).json() as { id: string };
  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/obras/${obra.id}`);

  await page.getByTestId('detalhes-editar-informacoes').click();
  const salvar = page.getByTestId('modal-salvar-informacoes');
  await expect(salvar).toBeDisabled();
  const campoNome = page.getByRole('dialog').getByLabel(/Nome/).first();
  await campoNome.fill(`${nome} x`);
  await expect(salvar).toBeEnabled();
  await campoNome.fill(nome);
  await expect(salvar).toBeDisabled();
  await page.keyboard.press('Escape');

  await page.getByTestId('detalhes-excluir-obra').click();
  await page.getByTestId('input-confirmar-exclusao').fill(nome);
  await page.getByTestId('button-confirmar-exclusao').click();
  await expect(page.getByTestId('excluir-obra-motivo-erro')).toHaveText('Escolha o motivo da exclusão.');
  await page.getByTestId('excluir-obra-motivo-outro').check();
  await page.getByTestId('button-confirmar-exclusao').click();
  await expect(page.getByTestId('excluir-obra-motivo-erro')).toHaveText('Conte o motivo em poucas palavras.');
  await page.getByTestId('excluir-obra-motivo-texto').fill('Obra de teste');
  const apagou = page.waitForResponse((r) => r.url().includes(`/api/obras/${obra.id}`) && r.request().method() === 'DELETE');
  await page.getByTestId('button-confirmar-exclusao').click();
  expect((await apagou).status()).toBe(200);
});

test('XG59 equipe na obra: aba no Adicionar; gestor "todas as obras"; cartão de vagas', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg59-nav-equipe', { assinar: 'basic_plus' });
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG59 equipe', endereco: 'Rua de Teste, 59' } })).json() as { id: string };
  const colab = await request.post('/api/xgestao/membros', { data: { nome: 'Rafa Colab', email: uniqueEmail('xg59-colab'), papel: 'colaborador', obras: [] } });
  const gestor = await request.post('/api/xgestao/membros', { data: { nome: 'Gabi Gestora', email: uniqueEmail('xg59-gestor'), papel: 'gestor', obras: [] } });
  const colabId = ((await colab.json()) as { row: { id: string } }).row.id;
  const gestorId = ((await gestor.json()) as { row: { id: string } }).row.id;

  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/obras/${obra.id}`);
  const secao = page.locator('[data-tour="equipe-obra"]');
  await secao.scrollIntoViewIfNeeded();
  await secao.getByRole('button', { name: 'Adicionar Membro' }).first().click();
  await page.getByTestId('membro-aba-equipe').click();
  const painel = page.getByTestId('membro-painel-equipe');
  await expect(painel.getByTestId(`xgestao-obra-acesso-${gestorId}`)).toContainText('Todas as obras');
  await painel.getByTestId(`xgestao-obra-incluir-${colabId}`).getByRole('button', { name: 'Ver e editar' }).click();
  await expect(toast(page, 'Acesso liberado')).toBeVisible();
  const perm = painel.getByTestId(`xgestao-obra-acesso-permissao-${colabId}`);
  await expect(perm.getByRole('button', { name: 'Edita' })).toHaveAttribute('aria-pressed', 'true');
  await perm.getByRole('button', { name: 'Vê' }).click();
  await expect(toast(page, 'Permissão alterada')).toBeVisible();
  await page.getByTestId('membro-equipe-concluir').click();

  await page.getByTestId('xgestao-equipe-obra-aba-equipe').click();
  await expect(secao.getByTestId(`xgestao-obra-acesso-${colabId}`)).toContainText('Rafa Colab');

  await page.goto(`${origemUI}/xgestao/equipe`);
  const vagas = page.getByTestId('xgestao-equipe-vagas');
  await expect(vagas).toContainText('Você (titular)');
  await expect(vagas.getByRole('progressbar')).toBeVisible();
  await expect(page.getByText('Gestor · acessa todas as obras')).toBeVisible();
});
