import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { financeiro, obraEtapas, obras } from '@shared/db/schema';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { convidarMembro } from './helpers-xgestao-membro';
import { abrirAba, entrar, origemUI, TELAS } from './helpers-xgestao-tela';

/**
 * 10/12/2026 — canteiro com sinal ruim e mais de uma pessoa na mesma obra,
 * como a pessoa vê na tela.
 */
for (const tela of TELAS) {
  test.describe(`sinal ruim — ${tela.nome}`, () => {
    test.use(tela.use);

    test('sem internet avisa, guarda o envio, envia uma vez ao voltar e não desloga', async ({ page, request, context }) => {
      test.setTimeout(300_000);
      const { email } = await novoAssinanteHomologacao(request, `sinal-${tela.nome}`, { assinar: 'premium' });
      const criada = await request.post('/api/xgestao/obras', { data: { nome: 'E2E sinal ruim', endereco: 'Rua sem Sinal, 1' } });
      const obraId = ((await criada.json()) as { id: string }).id;
      const etapas = () => db.select().from(obraEtapas).where(eq(obraEtapas.obraId, obraId));
      const lancamentos = () => db.select().from(financeiro).where(eq(financeiro.obraId, obraId));
      try {
        await entrar(page, email, `/xgestao/obras/${obraId}`);
        // Depois do login o documento nasceu em /login, então `ready` não resolve: confere o registro.
        await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration('/xgestao'))?.active?.state), { timeout: 30_000 }).toBe('activated');
        await abrirAba(page, 'Etapas');
        await expect(page.getByTestId('card-etapas-j06')).toBeVisible();
        const aviso = page.getByTestId('xgestao-aviso-sem-conexao');
        await expect(aviso).toBeHidden();

        // 1. Salva sem internet: fica esperando, com aviso, e vai sozinho ao voltar.
        await page.getByTestId('button-nova-etapa').click();
        await page.getByTestId('input-etapa-nome').fill('Alvenaria E2E');
        await context.setOffline(true);
        await expect(aviso).toContainText('Sem internet');
        await page.getByTestId('button-criar-etapa').click();
        await expect(aviso).toContainText('1 alteração espera o sinal');
        expect(await etapas()).toHaveLength(0);
        await context.setOffline(false);
        await expect(aviso).toBeHidden();
        await expect.poll(async () => (await etapas()).length, { timeout: 30_000 }).toBe(1);
        await expect(page.getByText('Alvenaria E2E').first()).toBeVisible();
        await page.waitForTimeout(1_500);
        expect(await etapas()).toHaveLength(1);

        // 2. O servidor gravou e a resposta se perdeu: salvar de novo não duplica.
        await abrirAba(page, 'Financeiro');
        await page.getByTestId('button-nova-entrada').click();
        await page.getByTestId('input-descricao-lancamento').fill('Sinal perdido E2E');
        await page.getByTestId('input-valor-lancamento').fill('500,00');
        const rota = `**/api/obras/${obraId}/financeiro`;
        await page.route(rota, async (r) => {
          if (r.request().method() !== 'POST') return r.continue();
          await r.fetch();
          await r.abort('connectionreset');
        });
        await page.getByTestId('button-salvar-lancamento').click();
        await expect(page.getByText(/Sem conexão com a internet/).first()).toBeVisible({ timeout: 30_000 });
        // O que foi digitado continua no formulário.
        await expect(page.getByTestId('input-descricao-lancamento')).toHaveValue('Sinal perdido E2E');
        expect(await lancamentos()).toHaveLength(1);
        await page.unroute(rota);
        await page.getByTestId('button-salvar-lancamento').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        expect(await lancamentos()).toHaveLength(1);

        // 3. A renovação da sessão se perdeu no caminho: abrir de novo não cai no login.
        const renovacao = '**/api/auth/refresh';
        let status = 0;
        await page.route(renovacao, async (r) => {
          status = (await r.fetch()).status();
          await r.abort('connectionreset').catch(() => undefined); // a página pode ter sido trocada no meio
        });
        await page.reload();
        await expect.poll(() => status).toBe(200);
        await page.unroute(renovacao);
        const ok = page.waitForResponse((r) => r.url().includes('/api/auth/refresh'));
        await page.reload();
        expect((await ok).status()).toBe(200);
        await expect(page.getByTestId('detalhes-obra-card')).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/xgestao/obras/${obraId}`));

        // 4. Abrir o app sem internet mostra a tela explicando, e ela se recupera.
        await context.setOffline(true);
        await page.goto(`${origemUI}/xgestao/dashboard`);
        await expect(page.getByRole('heading', { name: 'Você está sem internet' })).toBeVisible();
        await context.setOffline(false);
        // Volta sozinha, sem tocar em nada.
        await expect(page.getByRole('heading', { name: 'Você está sem internet' })).toBeHidden({ timeout: 60_000 });
        await expect(page).toHaveURL(/\/xgestao\/dashboard/);
      } finally {
        await context.setOffline(false);
        await db.delete(financeiro).where(eq(financeiro.obraId, obraId));
        await db.delete(obras).where(eq(obras.id, obraId));
      }
    });

    test('colega mudou a mesma etapa: avisa, mantém o que foi digitado e a pessoa decide', async ({ page, request, playwright, baseURL }) => {
      test.setTimeout(300_000);
      const { email } = await novoAssinanteHomologacao(request, `colega-${tela.nome}`, { assinar: 'premium' });
      const criada = await request.post('/api/xgestao/obras', { data: { nome: 'E2E dois na obra', endereco: 'Rua da Dupla, 2' } });
      const obraId = ((await criada.json()) as { id: string }).id;
      const colega = await playwright.request.newContext({ baseURL });
      try {
        await convidarMembro(request, colega, `colega-${tela.nome}`, obraId, {});
        const etapa = (await (await request.post(`/api/obras/${obraId}/etapas`, { data: { nome: 'Telhado' } })).json()) as { id: string };
        const url = `/api/obras/${obraId}/etapas/${etapa.id}`;
        const ler = async () => (await db.select().from(obraEtapas).where(eq(obraEtapas.id, etapa.id)))[0];

        await entrar(page, email, `/xgestao/obras/${obraId}`);
        await abrirAba(page, 'Etapas');
        await page.getByTestId(`button-edit-etapa-${etapa.id}`).click();
        await expect(page.getByTestId('input-etapa-nome')).toHaveValue('Telhado');

        // Colega muda outro campo enquanto a janela está aberta: os dois ficam.
        expect((await colega.patch(url, { data: { responsavel: 'Bruno' } })).status()).toBe(200);
        await page.getByTestId('input-etapa-nome').fill('Telhado colonial');
        await page.getByTestId('button-criar-etapa').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        expect(await ler()).toMatchObject({ nome: 'Telhado colonial', responsavel: 'Bruno' });

        // Colega muda o MESMO campo: avisa e não apaga o dele.
        await page.getByTestId(`button-edit-etapa-${etapa.id}`).click();
        await expect(page.getByTestId('input-etapa-nome')).toHaveValue('Telhado colonial');
        expect((await colega.patch(url, { data: { nome: 'Telhado metálico' } })).status()).toBe(200);
        await page.getByTestId('input-etapa-nome').fill('Telhado verde');
        await page.getByTestId('button-criar-etapa').click();
        await expect(page.getByText(/Outra pessoa alterou/).first()).toBeVisible();
        expect((await ler()).nome).toBe('Telhado metálico');
        await expect(page.getByTestId('input-etapa-nome')).toHaveValue('Telhado verde');

        // Salvar de novo é a decisão consciente de manter a própria versão.
        await page.getByTestId('button-criar-etapa').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        expect((await ler()).nome).toBe('Telhado verde');
      } finally {
        await colega.dispose();
        await db.delete(obras).where(eq(obras.id, obraId));
      }
    });
  });
}
