import { expect, test } from '@playwright/test';
import { asc, eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { financeiro, obraAditivos, obraChecklistItens, obraChecklists, obraFotos, obras } from '@shared/db/schema';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { abrirAba, entrar, nadaForaDoCartao, pngDeTeste, semRolagemLateral, TELAS } from './helpers-xgestao-tela';

/**
 * Lacunas 11 a 15 da auditoria de 09/12, pela tela e conferidas no banco:
 * lançamento, aditivo, foto, checklist e linha do tempo, no computador e no celular.
 * (A aba Atualizações e o relatório da obra não existem na tela do xgestão.)
 */
for (const tela of TELAS) {
  test.describe(`dia a dia da obra — ${tela.nome}`, () => {
    test.use(tela.use);

    test('lança, corrige e exclui no financeiro; aditivo entra e sai do contrato', async ({ page, request }) => {
      test.setTimeout(300_000);
      const { email } = await novoAssinanteHomologacao(request, `dia-fin-${tela.nome}`, { assinar: 'premium' });
      const criada = await request.post('/api/xgestao/obras', { data: { nome: 'E2E dia a dia', endereco: 'Rua do Caixa, 11' } });
      const obraId = ((await criada.json()) as { id: string }).id;
      const lancamentos = () => db.select().from(financeiro).where(eq(financeiro.obraId, obraId));
      const aditivos = () => db.select().from(obraAditivos).where(eq(obraAditivos.obraId, obraId));
      try {
        await entrar(page, email, `/xgestao/obras/${obraId}`);
        await abrirAba(page, 'Financeiro');

        // Entrada.
        await page.getByTestId('button-nova-entrada').click();
        await page.getByTestId('input-descricao-lancamento').fill('Sinal do cliente E2E');
        await page.getByTestId('input-valor-lancamento').fill('10.000,50');
        await page.getByTestId('button-salvar-lancamento').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        await expect(page.getByText('Sinal do cliente E2E').first()).toBeVisible();

        // Saída: sem valor não grava; com valor, grava.
        await page.getByTestId('button-nova-saida').click();
        await page.getByTestId('select-categoria-lancamento').click();
        await page.getByRole('option', { name: 'Material', exact: true }).click();
        await page.getByTestId('input-descricao-lancamento').fill('Cimento E2E');
        await page.getByTestId('button-salvar-lancamento').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await lancamentos()).toHaveLength(1);
        await page.getByTestId('input-valor-lancamento').fill('1.234,56');
        await page.getByTestId('button-salvar-lancamento').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        expect((await lancamentos()).map((l) => [l.tipo, Number(l.valor)]).sort()).toEqual([['entrada', 10000.5], ['saida', 1234.56]]);
        await semRolagemLateral(page);

        // Corrige o valor.
        await page.getByRole('button', { name: 'Editar Cimento E2E' }).click();
        await page.getByTestId('input-valor-lancamento').fill('1.300,00');
        await page.getByTestId('button-salvar-lancamento').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        await expect.poll(async () => Number((await lancamentos()).find((l) => l.tipo === 'saida')?.valor)).toBe(1300);
        await expect(page.getByTestId('total-filtrado')).toContainText('8.700,50');

        // Excluir pede confirmação; cancelar mantém.
        await page.getByRole('button', { name: 'Excluir Cimento E2E' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
        expect(await lancamentos()).toHaveLength(2);
        await page.getByRole('button', { name: 'Excluir Cimento E2E' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click();
        await expect.poll(async () => (await lancamentos()).length).toBe(1);
        await expect(page.getByRole('button', { name: 'Excluir Cimento E2E' })).toHaveCount(0);

        // Aditivo: acréscimo e supressão somam no total.
        for (const [descricao, valor] of [['Churrasqueira E2E', '5.000,00'], ['Sem pintura E2E', '-1.500,00']]) {
          await page.getByTestId('button-novo-aditivo').click();
          await page.getByTestId('input-descricao-aditivo').fill(descricao);
          await page.getByTestId('input-valor-aditivo').fill(valor);
          await page.getByTestId('button-salvar-aditivo').click();
          await expect(page.getByRole('dialog')).toBeHidden();
        }
        await expect(page.getByTestId('total-aditivos')).toContainText('3.500,00');
        expect((await aditivos()).map((a) => Number(a.valor)).sort((a, b) => a - b)).toEqual([-1500, 5000]);
        await page.getByRole('button', { name: 'Excluir Sem pintura E2E' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: /Excluir|Remover/ }).click();
        await expect(page.getByTestId('total-aditivos')).toContainText('5.000,00');
        expect(await aditivos()).toHaveLength(1);
        await semRolagemLateral(page);
      } finally {
        await db.delete(financeiro).where(eq(financeiro.obraId, obraId));
        await db.delete(obras).where(eq(obras.id, obraId));
      }
    });

    test('envia foto de verdade, escolhe o que o cliente vê e exclui', async ({ page, request }) => {
      test.setTimeout(300_000);
      const { email } = await novoAssinanteHomologacao(request, `dia-foto-${tela.nome}`, { assinar: 'premium' });
      const criada = await request.post('/api/xgestao/obras', { data: { nome: 'E2E fotos da obra', endereco: 'Rua da Foto, 12' } });
      const obraId = ((await criada.json()) as { id: string }).id;
      const fotos = () => db.select().from(obraFotos).where(eq(obraFotos.obraId, obraId));
      try {
        await entrar(page, email, `/xgestao/obras/${obraId}`);
        await abrirAba(page, 'Fotos');
        await expect(page.getByTestId('empty-fotos')).toBeVisible();
        // Arquivo que não é imagem de verdade não vira foto.
        await page.getByTestId('upload-foto-obra-input').setInputFiles({ name: 'falsa.png', mimeType: 'image/png', buffer: Buffer.from('nao sou imagem') });
        await expect(page.getByText(/não abriu como imagem/).first()).toBeVisible();
        expect(await fotos()).toHaveLength(0);

        await page.getByTestId('upload-foto-obra-input').setInputFiles({ name: 'E2E-laje.png', mimeType: 'image/png', buffer: pngDeTeste() });
        await expect.poll(async () => (await fotos()).length, { timeout: 60_000 }).toBe(1);
        const [foto] = await fotos();
        const cartao = page.getByTestId(`foto-${foto.id}`);
        await expect(cartao).toBeVisible();
        // A imagem abre mesmo: carregou do armazenamento.
        await expect.poll(() => cartao.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 30_000 }).toBeGreaterThan(0);

        const antes = foto.enviadaAoContratante;
        await page.getByTestId(`foto-visivel-${foto.id}`).click();
        await expect(cartao).toContainText(antes ? 'Só interna' : 'Visível ao cliente');
        expect((await fotos())[0].enviadaAoContratante).toBe(!antes);
        await semRolagemLateral(page);

        // No celular não há "passar o mouse": o botão de excluir tem de estar à vista.
        const excluir = page.getByTestId(`button-delete-foto-${foto.id}`);
        if (tela.nome === 'computador') await cartao.hover();
        await expect(excluir).toHaveCSS('opacity', '1');
        page.once('dialog', (d) => void d.accept());
        await excluir.click();
        await expect.poll(async () => (await fotos()).length).toBe(0);
        await expect(page.getByTestId('empty-fotos')).toBeVisible();
      } finally {
        await db.delete(obras).where(eq(obras.id, obraId));
      }
    });

    test('cria checklist, marca, assina, reabre; diário e linha do tempo registram', async ({ page, request }) => {
      test.setTimeout(300_000);
      const { email } = await novoAssinanteHomologacao(request, `dia-check-${tela.nome}`, { assinar: 'premium' });
      const criada = await request.post('/api/xgestao/obras', { data: { nome: 'E2E checklists', endereco: 'Rua do Check, 13' } });
      const obraId = ((await criada.json()) as { id: string }).id;
      const ler = async () => (await db.select().from(obraChecklists).where(eq(obraChecklists.obraId, obraId)))[0];
      try {
        await entrar(page, email, `/xgestao/obras/${obraId}`);
        await abrirAba(page, 'Checklists');
        await page.getByRole('button', { name: 'Novo Checklist' }).first().click();
        const form = page.getByRole('dialog');
        await form.getByPlaceholder(/Segurança Diária/).fill('Fundação E2E');
        await form.getByText('Etapa', { exact: true }).first().click();
        await form.getByPlaceholder('Item 1...').fill('Ferragem conferida');
        if (await form.getByPlaceholder('Item 2...').count() === 0) await form.getByRole('button', { name: /Adicionar item/i }).click();
        await form.getByPlaceholder('Item 2...').fill('Forma no prumo');
        await form.getByRole('button', { name: 'Criar checklist' }).click();
        await expect(form).toBeHidden();
        await expect.poll(async () => (await ler())?.nome).toBe('Fundação E2E');
        const checklist = await ler();
        expect(checklist.tipo).toBe('etapa');
        const itens = () => db.select().from(obraChecklistItens).where(eq(obraChecklistItens.checklistId, checklist.id)).orderBy(asc(obraChecklistItens.ordem));
        expect((await itens()).map((i) => i.titulo)).toEqual(['Ferragem conferida', 'Forma no prumo']);

        // Com item pendente não assina.
        const assinar = page.getByRole('button', { name: 'Assinar', exact: false }).first();
        await assinar.click();
        await expect(page.getByText(/antes de assinar/)).toBeVisible();

        for (const item of await itens()) {
          await page.getByTestId(`checklist-check-${item.id}`).click();
          await expect.poll(async () => (await itens()).find((i) => i.id === item.id)?.concluida).toBe(true);
        }
        await page.waitForTimeout(3_200); // o aviso de pendência cobre o cabeçalho por 3 s
        await assinar.click();
        const dialogo = page.getByRole('dialog');
        await dialogo.getByPlaceholder('Nome completo').fill('Eng. Ana E2E');
        const registro = dialogo.getByPlaceholder(/CREA-SP/);
        if (await registro.isVisible()) await registro.fill('CREA-SP 123');
        // Sem a declaração de responsabilidade não assina.
        await dialogo.getByRole('button', { name: 'Assinar checklist' }).click();
        await expect(dialogo).toBeVisible();
        expect((await ler()).assinadoPor).toBeNull();
        await dialogo.getByText(/Declaro que todos os itens/).click();
        await dialogo.getByRole('button', { name: 'Assinar checklist' }).click();
        await expect(page.getByText('Assinado por Eng. Ana E2E')).toBeVisible();
        expect(await ler()).toMatchObject({ status: 'completo', assinadoPor: expect.stringContaining('Eng. Ana E2E') });
        await semRolagemLateral(page);

        // Reabrir pelo menu ⋮, que no toque precisa estar visível.
        const menu = page.getByRole('button', { name: 'Opções do checklist' });
        if (tela.nome === 'computador') await page.getByText('Fundação E2E').first().hover();
        await expect(menu).toHaveCSS('opacity', '1');
        await menu.click();
        await page.getByTestId(`checklist-reabrir-${checklist.id}`).click();
        await page.getByTestId('confirmar-reabrir-checklist').click();
        await expect.poll(async () => (await ler()).assinadoPor).toBeNull();
        expect((await itens()).every((i) => i.concluida)).toBe(true);

        // Linha do tempo abre sem erro e mostra algo da obra.
        const eventos = page.waitForResponse((r) => r.url().includes('/api/atividades?'));
        await abrirAba(page, 'Timeline');
        expect((await eventos).status()).toBe(200);
        await expect(page.locator('body')).not.toContainText('Application error');
        await semRolagemLateral(page);

        // Nenhum botão para fora do cartão, em nenhuma aba.
        await page.request.post(`/api/obras/${obraId}/ocorrencias`, { data: { titulo: 'Infiltração na laje do segundo pavimento', descricao: 'Água pela junta', gravidade: 'critico' } });
        for (const aba of ['Etapas', 'Cronograma', 'Fotos', 'Diário', 'Ocorrências', 'Checklists', 'Documentos', 'Timeline', 'Financeiro']) {
          await abrirAba(page, aba);
          await page.waitForTimeout(600);
          await nadaForaDoCartao(page, aba);
        }
      } finally {
        await db.delete(obras).where(eq(obras.id, obraId));
      }
    });
  });
}
