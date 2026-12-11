import { expect, test, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { financeiro, obraAnexos, obras, userFiles } from '@shared/db/schema';
import { SEED_EMPREITEIRO_EMAIL } from './helpers';
import { criarObraVinculadaE2E, limparObraVinculadaE2E } from './helpers-marketplace';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { abrirAba, entrar, semRolagemLateral } from './helpers-xgestao-tela';

/**
 * 10/12/2026 — o xgestão como app instalado no celular (PWA): botão voltar do
 * Android, arquivos no iPhone, cor da barra, altura da tela e aba lembrada.
 *
 * O voltar de verdade é um gesto do Android, que o navegador de teste não faz. O
 * Chrome o entrega à página pelo `CloseWatcher`; aqui ele é trocado por um igual
 * que o teste consegue acionar.
 */
async function comVoltarDoAndroid(page: Page) {
  await page.addInitScript(() => {
    const vivos: Array<{ onclose: (() => void) | null }> = [];
    (window as any).CloseWatcher = class {
      onclose: (() => void) | null = null;
      constructor() { vivos.push(this); }
      destroy() { const i = vivos.indexOf(this); if (i >= 0) vivos.splice(i, 1); }
    };
    (window as any).__vigias = () => vivos.length;
    (window as any).__voltar = () => {
      const vigia = vivos.pop();
      if (vigia) vigia.onclose?.(); else window.history.back();
    };
  });
}
const voltar = (page: Page) => page.evaluate(() => (window as any).__voltar());
const vigias = (page: Page) => page.evaluate(() => (window as any).__vigias());

test.describe('xgestão como app no celular', () => {
  test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });

  async function conta(request: any, page: Page, nome: string) {
    const { email, userId } = await novoAssinanteHomologacao(request, nome, { assinar: 'premium' });
    const r = await request.post('/api/xgestao/obras', { data: { nome: 'E2E app', endereco: 'Rua do App, 1' } });
    expect(r.status(), await r.text()).toBe(201);
    const obraId = ((await r.json()) as { id: string }).id;
    await entrar(page, email, '/xgestao/obras');
    return { email, userId, obraId };
  }

  test('o navegador tem o recurso nativo do voltar', async ({ page }) => {
    await page.goto('/login?perfil=xgestao');
    expect(await page.evaluate(() => 'CloseWatcher' in window)).toBe(true);
  });

  test('voltar fecha a gaveta, o menu, a lista e o formulário, sem sair da página', async ({ page, request }) => {
    test.setTimeout(240_000);
    await comVoltarDoAndroid(page);
    const { obraId } = await conta(request, page, 'app-voltar');
    await page.goto(`/xgestao/obras/${obraId}`);

    await page.getByTestId('xgestao-barra-mais').click();
    const gaveta = page.getByTestId('xgestao-menu-mais');
    await expect(gaveta).toBeVisible();
    await expect.poll(() => vigias(page)).toBe(1);
    await voltar(page);
    await expect(gaveta).toBeHidden();

    await page.getByRole('button', { name: 'Abrir menu da conta' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect.poll(() => vigias(page)).toBe(1);
    await voltar(page);
    await expect(page.getByRole('menu')).toBeHidden();

    // Janela com lista aberta por cima: um voltar para cada.
    await abrirAba(page, 'Financeiro');
    await page.getByTestId('button-nova-saida').click();
    const janela = page.getByRole('dialog');
    await page.getByTestId('input-descricao-lancamento').fill('Cimento digitado');
    await page.getByTestId('select-categoria-lancamento').click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect.poll(() => vigias(page)).toBe(2);
    await voltar(page);
    await expect(page.getByRole('listbox')).toBeHidden();
    await expect(page.getByTestId('input-descricao-lancamento')).toHaveValue('Cimento digitado');
    await expect.poll(() => vigias(page)).toBe(1);
    await voltar(page);
    await expect(janela).toBeHidden();
    expect(new URL(page.url()).pathname).toBe(`/xgestao/obras/${obraId}`);

    // Sem nada aberto, o voltar é o de sempre.
    await expect.poll(() => vigias(page)).toBe(0);
    await voltar(page);
    await page.waitForURL('**/xgestao/obras');
    await db.delete(obras).where(eq(obras.id, obraId));
  });

  test('comprovante abre no toque, mesmo com o servidor lento, e falha com aviso', async ({ page, request }) => {
    test.setTimeout(240_000);
    const { userId, obraId } = await conta(request, page, 'app-arquivo');
    const [arquivo] = await db.insert(userFiles).values({
      ownerUserId: userId, kind: 'comprovante_pagamento', visibility: 'private', bucketKey: `e2e/app/${Date.now()}.pdf`,
      originalName: 'nota.pdf', mime: 'application/pdf', sizeBytes: 1500,
    }).returning({ id: userFiles.id });
    const [lancamento] = await db.insert(financeiro).values({
      obraId, tipo: 'saida', descricao: 'E2E com nota', valor: '300', data: new Date().toISOString().slice(0, 10), comprovanteFileId: arquivo.id,
    } as typeof financeiro.$inferInsert).returning({ id: financeiro.id });
    try {
      let falhar = false;
      let respondeu = false;
      await page.context().route('**/api/uploads/sign*', async (rota) => {
        await new Promise((ok) => setTimeout(ok, 3_000));
        respondeu = true;
        await rota.fulfill(falhar ? { status: 500, json: {} } : { json: { url: `${new URL(page.url()).origin}/icons/icon-192.png` } });
      });
      await page.goto(`/xgestao/obras/${obraId}?aba=financeiro`);
      const botao = page.getByTestId(`comprovante-${lancamento.id}`);
      const [aba] = await Promise.all([page.waitForEvent('popup'), botao.click()]);
      expect(respondeu, 'a aba abre antes da resposta: é o que o iPhone exige').toBe(false);
      await aba.waitForURL('**/icons/icon-192.png');
      await aba.close();

      falhar = true;
      const [vazia] = await Promise.all([page.waitForEvent('popup'), botao.click()]);
      await expect(page.getByText('Não foi possível abrir o comprovante').first()).toBeVisible();
      await expect.poll(() => vazia.isClosed()).toBe(true);
    } finally {
      await db.delete(financeiro).where(eq(financeiro.obraId, obraId));
      await db.delete(userFiles).where(eq(userFiles.id, arquivo.id));
      await db.delete(obras).where(eq(obras.id, obraId));
    }
  });

  test('barra do celular segue o tema, a tela cabe inteira e a aba da obra é lembrada', async ({ page, request }) => {
    test.setTimeout(240_000);
    const { obraId } = await conta(request, page, 'app-tela');
    const barra = () => page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content);
    await expect.poll(barra).toBe('#ffffff');
    await page.evaluate(() => {
      localStorage.setItem('xgestao-painel-tema', 'escuro');
      window.dispatchEvent(new Event('xgestao-painel-tema:mudou'));
    });
    await expect.poll(barra).toBe('#1C1F22');
    expect(await page.evaluate(() => document.querySelector('[data-app="xgestao"]')!.getBoundingClientRect().height === window.innerHeight)).toBe(true);
    expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('interactive-widget=resizes-content');

    // Teclado do Android aberto: a tela encolhe e o botão de salvar continua alcançável.
    await page.getByRole('button', { name: /Nova obra/i }).first().click();
    await page.setViewportSize({ width: 390, height: 420 });
    const criar = page.getByRole('dialog').getByRole('button', { name: 'Criar obra' });
    await criar.scrollIntoViewIfNeeded();
    await expect(criar).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 390, height: 780 });
    const cancelar = page.getByRole('dialog').getByRole('button', { name: 'Cancelar' });
    const [a, b] = [await criar.boundingBox(), await cancelar.boundingBox()];
    expect(b!.y - (a!.y + a!.height), 'botões não podem ficar colados').toBeGreaterThanOrEqual(7);
    await cancelar.click();

    await page.goto(`/xgestao/obras/${obraId}`);
    await abrirAba(page, 'Documentos');
    await expect(page).toHaveURL(/\?aba=documentos$/);
    await page.reload();
    await expect(page.getByText('Nenhum documento cadastrado')).toBeVisible();
    // Aba que não existe cai na primeira, sem tela vazia.
    await page.goto(`/xgestao/obras/${obraId}?aba=inventada`);
    await expect(page.getByText('Etapas da obra').first()).toBeVisible();
    await semRolagemLateral(page);

    await page.goto('/xgestao/configuracoes?tab=plano');
    await expect(page.locator('button[aria-current="page"]')).toBeInViewport({ ratio: 1 });
    await db.delete(obras).where(eq(obras.id, obraId));
  });
});

/** A tela da obra é a mesma nos dois produtos: no marketplace nada pode mudar. */
test.describe('marketplace continua como era', () => {
  test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });

  test('obra do empreiteiro: aba fora do endereço, documento e voltar como antes', async ({ page }) => {
    test.setTimeout(240_000);
    const obra = await criarObraVinculadaE2E('app-mkt');
    const [arquivo] = await db.insert(userFiles).values({
      ownerUserId: obra.empreiteiroUserId, kind: 'obra_anexo', visibility: 'private', bucketKey: `e2e/app-mkt/${Date.now()}.pdf`,
      originalName: 'contrato.pdf', mime: 'application/pdf', sizeBytes: 1500,
    }).returning({ id: userFiles.id });
    await db.insert(obraAnexos).values({ obraId: obra.obraId, fileId: arquivo.id, tipo: 'outros', titulo: 'Contrato E2E' });
    try {
      await comVoltarDoAndroid(page);
      // A conta de demonstração está com o cadastro inicial pendente; aqui interessa a obra.
      await page.route('**/api/auth/me', async (rota) => {
        const r = await rota.fetch();
        await rota.fulfill({ response: r, json: { ...(await r.json()), onboardingConcluido: true } });
      });
      let respondeu = false;
      await page.context().route('**/api/uploads/sign*', async (rota) => {
        await new Promise((ok) => setTimeout(ok, 1_500));
        respondeu = true;
        await rota.fulfill({ json: { url: `${new URL(page.url()).origin}/icons/icon-192.png` } });
      });
      const caminho = `/empreiteiro/minhas-obras/${obra.obraId}`;
      await page.goto(`/api/test/login-as?${new URLSearchParams({ email: SEED_EMPREITEIRO_EMAIL, to: caminho })}`);
      await abrirAba(page, 'Documentos');
      expect(new URL(page.url()).search).toBe('');
      await expect(page.locator('[data-app="xgestao"]')).toHaveCount(0);
      expect(await page.locator('meta[data-painel]').count()).toBe(0);

      await page.getByRole('button', { name: 'Ações do documento' }).first().click();
      expect(await vigias(page), 'o voltar do app é só do xgestão').toBe(0);
      const [aba] = await Promise.all([page.waitForEvent('popup'), page.getByRole('menuitem', { name: /Baixar/ }).click()]);
      expect(respondeu, 'segue abrindo depois da resposta, como era').toBe(true);
      await aba.close();
    } finally {
      await limparObraVinculadaE2E(obra.obraId);
      await db.delete(userFiles).where(eq(userFiles.id, arquivo.id));
    }
  });
});
