import { expect, test, type Page } from '@playwright/test';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { obraEquipe, obraEtapas, obras, xgestaoFornecedores } from '@shared/db/schema';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';

/**
 * Ajustes 09/12/2026 — itens 4 e 5 na tela, como o cliente usa:
 * 1. cadastra o fornecedor na página Fornecedores;
 * 2. na obra A, adiciona na equipe escolhendo do cadastro e abre a ficha da empresa;
 * 3. na etapa da obra A, escolhe o fornecedor, informa a proposta e anexa o PDF;
 * 4. na obra B, escolhe o mesmo fornecedor direto do cadastro na etapa (ele entra na equipe).
 */

const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

function pdfDeTeste() {
  const conteudo = 'BT /F1 12 Tf 20 100 Td (Proposta E2E) Tj ET\n';
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(conteudo)} >>\nstream\n${conteudo}endstream`,
  ];
  let texto = '%PDF-1.4\n';
  const offsets: number[] = [];
  objetos.forEach((objeto, index) => {
    offsets.push(Buffer.byteLength(texto));
    texto += `${index + 1} 0 obj\n${objeto}\nendobj\n`;
  });
  const xref = Buffer.byteLength(texto);
  texto += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  texto += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(texto);
}

async function dispensar(page: Page) {
  const legal = page.getByRole('dialog', { name: 'Atualizamos nossos documentos' });
  await legal.waitFor({ state: 'visible', timeout: 2_500 }).catch(() => undefined);
  if (await legal.isVisible().catch(() => false)) await legal.getByRole('button', { name: 'Agora não' }).click();
  const oferta = page.getByTestId('button-oferta-agora-nao');
  if (await oferta.isVisible().catch(() => false)) await oferta.click();
  const tour = page.getByTestId('guided-tour');
  await tour.waitFor({ state: 'visible', timeout: 2_500 }).catch(() => undefined);
  if (await tour.isVisible().catch(() => false)) await page.getByRole('button', { name: 'Pular', exact: true }).click();
}

for (const viewport of [
  { label: 'computador', width: 1440, height: 900 },
  { label: 'celular', width: 390, height: 844 },
]) {
  test.describe(`fornecedores — ${viewport.label}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('cadastra, usa na equipe, anexa proposta na etapa e reaproveita em outra obra', async ({ page, request }) => {
      test.setTimeout(420_000);
      const { email } = await novoAssinanteHomologacao(request, `forn-${viewport.label}`, { assinar: 'premium' });
      const obraIds: string[] = [];
      for (const nome of ['E2E Obra A fornecedor', 'E2E Obra B fornecedor']) {
        const res = await request.post('/api/xgestao/obras', { data: { nome, endereco: 'Rua das Propostas, 7' } });
        expect(res.status(), await res.text()).toBe(201);
        obraIds.push(((await res.json()) as { id: string }).id);
      }
      const [obraA, obraB] = obraIds;
      const nomeFornecedor = `Jefferson ${viewport.label}`;
      try {
        await page.goto(`${origemUI}/login?perfil=xgestao&next=%2Fxgestao%2Ffornecedores`);
        await page.getByTestId('input-email').fill(email);
        await page.getByTestId('input-password').fill('Xconstr@E2E2026!');
        await page.waitForTimeout(3_500);
        await page.getByTestId('button-login').click();
        await page.waitForURL(/\/xgestao\//);
        await page.goto(`${origemUI}/xgestao/fornecedores`);
        await expect(page.getByTestId('xgestao-fornecedores-page')).toBeVisible({ timeout: 60_000 });
        await dispensar(page);

        // 1. Cadastro de fornecedores.
        await page.getByRole('button', { name: /Cadastrar primeiro fornecedor|Novo fornecedor/ }).first().click();
        const form = page.getByTestId('xgestao-fornecedor-form');
        await form.getByTestId('xgestao-fornecedor-documento').fill('11.222.333/0001-81');
        await expect(form.getByTestId('xgestao-fornecedor-buscar-cnpj')).toBeEnabled();
        await form.getByTestId('xgestao-fornecedor-nome').fill(nomeFornecedor);
        await form.getByTestId('xgestao-fornecedor-servico').fill('Elétrica');
        await form.getByTestId('xgestao-fornecedor-empresa').fill('JS Elétrica Ltda');
        await form.getByTestId('xgestao-fornecedor-telefone').fill('(11) 97777-1234');
        await form.getByTestId('xgestao-fornecedor-salvar').click();
        await expect(form).toBeHidden();
        await expect(page.getByRole('heading', { name: nomeFornecedor })).toBeVisible();
        await expect(page.getByText('JS Elétrica Ltda · 11.222.333/0001-81')).toBeVisible();

        // 2. Obra A: equipe escolhendo do cadastro + ficha da empresa.
        await page.goto(`${origemUI}/xgestao/obras/${obraA}`);
        await expect(page.getByTestId('detalhes-obra-card')).toBeVisible({ timeout: 60_000 });
        await dispensar(page);
        // A equipe fica na própria página da obra (seção "Equipe e Colaboradores").
        await page.getByRole('button', { name: 'Adicionar Membro' }).first().click();
        await page.getByTestId('membro-escolher-cadastro').click();
        await page.getByRole('option', { name: new RegExp(nomeFornecedor) }).click();
        await expect(page.getByTestId('input-empresa-membro')).toHaveValue('JS Elétrica Ltda');
        await expect(page.getByTestId('input-documento-membro')).toHaveValue('11.222.333/0001-81');
        await page.getByRole('button', { name: 'Adicionar membro', exact: true }).click();
        const cartaoEmpresa = page.getByTestId('membro-empresa').first();
        await expect(cartaoEmpresa).toHaveText(/JS Elétrica Ltda/, { timeout: 30_000 });
        await cartaoEmpresa.click();
        const ficha = page.getByTestId('xgestao-ficha-empresa');
        await expect(ficha).toContainText('11.222.333/0001-81');
        await expect(ficha).toContainText('Elétrica');
        await page.keyboard.press('Escape');

        // 3. Etapa da obra A: fornecedor da equipe, valor e PDF da proposta.
        await page.getByRole('button', { name: 'Etapas', exact: true }).click();
        await page.getByTestId('button-etapa-empty').click();
        await page.getByTestId('input-etapa-nome').fill('Instalação elétrica');
        const select = page.getByTestId('select-etapa-fornecedor');
        const opcaoMembro = select.locator('optgroup[label="Equipe desta obra"] option').first();
        await select.selectOption(await opcaoMembro.getAttribute('value') as string);
        await page.getByTestId('input-etapa-proposta-valor').fill('8.500,00');
        await page.getByTestId('upload-proposta-etapa-input').setInputFiles({
          name: 'proposta-eletrica.pdf', mimeType: 'application/pdf', buffer: pdfDeTeste(),
        });
        await expect(page.getByTestId('remover-proposta-etapa')).toBeVisible({ timeout: 60_000 });
        await expect(page.getByTestId('etapa-servico-terceirizado')).toContainText('proposta-eletrica.pdf');
        await page.getByTestId('button-criar-etapa').click();
        await expect.poll(async () =>
          (await db.select().from(obraEtapas).where(eq(obraEtapas.obraId, obraA))).length, { timeout: 30_000 }).toBe(1);
        const [etapaA] = await db.select().from(obraEtapas).where(eq(obraEtapas.obraId, obraA));
        expect(Number(etapaA.propostaValor)).toBe(8500);
        expect(etapaA.propostaFileId).toBeTruthy();
        await expect(page.getByTestId(`etapa-fornecedor-${etapaA.id}`)).toContainText(nomeFornecedor);
        await expect(page.getByTestId(`etapa-fornecedor-${etapaA.id}`)).toContainText('8.500,00');
        await expect(page.getByTestId(`etapa-proposta-${etapaA.id}`)).toContainText('proposta-eletrica.pdf');

        // 4. Obra B: escolhe direto do cadastro na etapa; entra na equipe.
        await page.goto(`${origemUI}/xgestao/obras/${obraB}`);
        await expect(page.getByTestId('detalhes-obra-card')).toBeVisible({ timeout: 60_000 });
        await dispensar(page);
        await page.getByRole('button', { name: 'Etapas', exact: true }).click();
        await page.getByTestId('button-etapa-empty').click();
        await page.getByTestId('input-etapa-nome').fill('Quadro de luz');
        const selectB = page.getByTestId('select-etapa-fornecedor');
        await expect(selectB.locator('optgroup[label="Do cadastro de fornecedores"] option')).toHaveCount(1, { timeout: 30_000 });
        await selectB.selectOption(await selectB.locator('optgroup[label="Do cadastro de fornecedores"] option').first().getAttribute('value') as string);
        await expect(page.getByText('Ao salvar, entra também na equipe desta obra.')).toBeVisible();
        await page.getByTestId('input-etapa-proposta-valor').fill('1.200,50');
        await page.getByTestId('button-criar-etapa').click();
        await expect.poll(async () =>
          (await db.select().from(obraEtapas).where(eq(obraEtapas.obraId, obraB))).length, { timeout: 30_000 }).toBe(1);
        const [etapaB] = await db.select().from(obraEtapas).where(eq(obraEtapas.obraId, obraB));
        const [ficha1] = await db.select().from(xgestaoFornecedores).where(eq(xgestaoFornecedores.nome, nomeFornecedor));
        const [membroB] = await db.select().from(obraEquipe)
          .where(and(eq(obraEquipe.obraId, obraB), eq(obraEquipe.fornecedorCatalogoId, ficha1.id)));
        expect(membroB?.nome).toBe(nomeFornecedor);
        expect(etapaB.fornecedorId).toBe(membroB.id);
        expect(Number(etapaB.propostaValor)).toBe(1200.5);
        await expect(page.getByTestId(`etapa-fornecedor-${etapaB.id}`)).toContainText(nomeFornecedor);
      } finally {
        await db.delete(obras).where(inArray(obras.id, obraIds));
        await db.delete(xgestaoFornecedores).where(eq(xgestaoFornecedores.nome, nomeFornecedor));
      }
    });
  });
}
