import { expect, test, type Page } from '@playwright/test';
import { loginAs, uniqueEmail } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';

/** XG60 (01/01/2027) — equipe cheia, fornecedor em obra, detalhes reorganizados, equipe na obra. */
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

test('XG60 equipe cheia: reativar abre a lista e libera a vaga ali mesmo', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg60-vaga', { assinar: 'basic' });
  // Basic: 2 vagas (você + 1). Convida A, desativa A, convida B: equipe cheia.
  const a = await request.post('/api/xgestao/membros', { data: { nome: 'Ana Reativar', email: uniqueEmail('xg60-a'), papel: 'colaborador', obras: [] } });
  const aId = ((await a.json()) as { row: { id: string } }).row.id;
  expect((await request.delete(`/api/xgestao/membros/${aId}`)).status()).toBe(200);
  const b = await request.post('/api/xgestao/membros', { data: { nome: 'Bia Ocupando', email: uniqueEmail('xg60-b'), papel: 'colaborador', obras: [] } });
  const bId = ((await b.json()) as { row: { id: string } }).row.id;

  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/equipe`);
  await page.getByTestId('xgestao-equipe-filtro-desativados').click();
  await page.getByTestId(`xgestao-membro-reativar-${aId}`).click();
  const janela = page.getByTestId('xgestao-reativar-sem-vaga');
  await expect(janela).toContainText('Equipe completa');
  await expect(page.getByTestId('xgestao-sem-vaga-reativar')).toBeDisabled();
  await janela.getByTestId(`xgestao-sem-vaga-desativar-${bId}`).click();
  await expect(toast(page, 'Acesso de Bia Ocupando desativado')).toBeVisible();
  await expect(page.getByTestId('xgestao-sem-vaga-reativar')).toBeEnabled();
  await page.getByTestId('xgestao-sem-vaga-reativar').click();
  await expect(janela).toBeHidden();
  const membros = await (await request.get('/api/xgestao/membros')).json() as { rows: Array<{ id: string; status: string }> };
  expect(membros.rows.find((m) => m.id === aId)?.status).not.toBe('revogado');
});

test('XG60 fornecedor em obra: cartão mostra a obra e desativar pede confirmação', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg60-forn');
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG60 obra do fornecedor', endereco: 'Rua de Teste, 60' } })).json() as { id: string };
  const f = await (await request.post('/api/xgestao/fornecedores', { data: { nome: 'Eletro XG60', servico: 'Elétrica' } })).json() as { row: { id: string } };
  const add = await request.post(`/api/obras/${obra.id}/equipe`, { data: { nome: 'Eletro XG60', papel: 'Eletricista', tipo: 'equipe', fornecedorCatalogoId: f.row.id } });
  expect(add.status(), await add.text()).toBeLessThan(300);

  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/fornecedores`);
  await expect(page.getByTestId(`xgestao-fornecedor-obras-${f.row.id}`)).toContainText('Em 1 obra');
  await page.getByTestId(`xgestao-fornecedor-situacao-${f.row.id}`).click();
  const dialogo = page.getByTestId('xgestao-fornecedor-desativar-dialog');
  await expect(dialogo).toContainText('E2E XG60 obra do fornecedor');
  await page.getByTestId('xgestao-fornecedor-desativar-confirmar').click();
  await expect(page.getByTestId(`xgestao-fornecedor-desativado-${f.row.id}`)).toBeVisible();
});

test('XG60 detalhes: ações lado a lado, cartões levam às abas e links ao lado da localização', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg60-detalhes', { assinar: 'basic_plus' });
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG60 detalhes', endereco: 'Rua de Teste, 60', cep: '01310-100', cidade: 'São Paulo', estado: 'SP' } })).json() as { id: string };
  await request.post(`/api/xgestao/obras/${obra.id}/share`, { data: { nome: 'Cliente' } });

  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/obras/${obra.id}`);
  const editar = page.getByTestId('detalhes-editar-informacoes');
  const excluir = page.getByTestId('detalhes-excluir-obra');
  await expect(editar).toBeVisible();
  const [be, bx] = [await editar.boundingBox(), await excluir.boundingBox()];
  expect(Math.abs(be!.y - bx!.y)).toBeLessThan(6);
  await expect(page.getByTestId('detalhes-obra-card').getByTestId('detalhes-link-publico')).toHaveCount(0);

  await page.getByTestId('kpi-problemas').click();
  await expect(page).toHaveURL(/aba=ocorrencias/);
  await page.getByTestId('kpi-prazo').click();
  await expect(page).toHaveURL(/aba=cronograma/);
  await page.getByTestId('kpi-equipe').click();
  await expect(page.getByTestId('xgestao-equipe-obra-aba-equipe')).toHaveAttribute('aria-selected', 'true');

  const links = page.getByTestId('detalhes-link-publico');
  await links.scrollIntoViewIfNeeded();
  await expect(links).toContainText('Links públicos');
  const local = page.locator('[data-tour="localizacao-obra"]');
  if (await local.count()) {
    const [bl, bk] = [await local.boundingBox(), await links.boundingBox()];
    expect(Math.abs(bl!.y - bk!.y)).toBeLessThan(6);
    expect(bk!.x).toBeGreaterThan(bl!.x + bl!.width / 2);
  }
});

test('XG60 equipe na obra: dono protegido, texto da aba e botão só com nome', async ({ page, request }) => {
  const dono = await novoAssinanteHomologacao(request, 'xg60-obra-equipe', { assinar: 'basic_plus' });
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG60 equipe', endereco: 'Rua de Teste, 60' } })).json() as { id: string };
  await entrar(page, dono.email);
  await page.goto(`${origemUI}/xgestao/obras/${obra.id}`);
  const secao = page.locator('[data-tour="equipe-obra"]');
  await secao.scrollIntoViewIfNeeded();
  const responsavel = secao.getByTestId('membro-responsavel').first();
  await expect(responsavel).toBeVisible();
  await expect(secao.locator('[data-testid^="membro-card-empreiteira-"]').getByRole('button', { name: 'Ações' })).toHaveCount(0);

  await secao.getByRole('button', { name: 'Adicionar Membro' }).first().click();
  await expect(page.getByTestId('membro-aba-contato-explica')).toContainText('não entram no sistema');
  const enviar = page.getByTestId('membro-enviar');
  await expect(enviar).toBeDisabled();
  await page.getByRole('dialog').getByLabel(/Nome/).first().fill('Contato XG60');
  await expect(enviar).toBeEnabled();
  await page.getByRole('dialog').getByLabel(/Nome/).first().fill('');
  await expect(enviar).toBeDisabled();
});
