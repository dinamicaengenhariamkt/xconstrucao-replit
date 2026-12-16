import { expect, test, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { obras } from '@shared/db/schema';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';

/**
 * Tour guiado da obra, do primeiro ao último passo.
 *
 * Bug relatado pelo cliente: "no passo 3 de 16 ele pula para o passo 4 direto
 * sem apertar o botão". Causa: obra sem etapas não tem a barrinha de avanço, o
 * alvo do passo 3 não aparecia e o tour pulava o passo sozinho. Agora o passo
 * usa a versão alternativa (botão "Criar primeira etapa").
 *
 * 16/12/2026: na primeira visita abrem só os 6 passos essenciais; o roteiro
 * completo, de 16, fica no último passo e no botão Ajuda.
 *
 * O teste percorre os dois roteiros e confere, em cada clique, que o contador
 * avançou exatamente um, que o balão tem título e que o passo NÃO mudou
 * sozinho depois do prazo de espera do alvo (1,5 s).
 */

const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';
const SENHA = 'Xconstr@E2E2026!';
const ESPERA_ALVO_MS = 1500;

const TITULOS_ESPERADOS = [
  'Tudo da obra em um lugar',
  'Etapas: as fases da obra',
  null, // passo 3: depende de a obra ter etapas
  'Cronograma',
  'Fotos da obra',
  'Diário de obra',
  'Ocorrências',
  'Checklists',
  'Documentos',
  'Timeline',
  'Financeiro',
  'Equipe e colaboradores',
  'A cara da obra',
  'Detalhes da obra',
  'Endereço e mapa',
  'Compartilhar com o cliente',
];

/** O roteiro curto, que abre sozinho na primeira visita. */
const TITULOS_ESSENCIAIS = [
  'Tudo da obra em um lugar',
  null, // depende de a obra ter etapas
  'Diário de obra',
  'Financeiro',
  'Equipe e colaboradores',
  'Compartilhar com o cliente',
];

async function entrar(page: Page, email: string, obraId: string) {
  await page.goto(`${origemUI}/login?perfil=xgestao&next=%2Fxgestao%2Fobras%2F${obraId}`);
  await page.getByTestId('input-email').fill(email);
  await page.getByTestId('input-password').fill(SENHA);
  await page.waitForTimeout(3500);
  const login = page.waitForResponse((r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST');
  await page.getByTestId('button-login').click();
  expect((await login).status()).toBe(200);
  await expect(page.getByTestId('detalhes-obra-card')).toBeVisible({ timeout: 30_000 });
  const legal = page.getByRole('dialog', { name: 'Atualizamos nossos documentos' });
  await legal.waitFor({ state: 'visible', timeout: 3000 }).catch(() => undefined);
  if (await legal.isVisible()) await legal.getByRole('button', { name: 'Agora não' }).click();
  const oferta = page.getByTestId('button-oferta-agora-nao');
  if (await oferta.isVisible().catch(() => false)) await oferta.click();
}

/** "Passo 3 de 16" → 3. */
async function passoAtual(page: Page): Promise<{ atual: number; total: number }> {
  const texto = (await page.getByTestId('guided-tour').innerText()).replace(/\s+/g, ' ');
  const achado = /passo (\d+) de (\d+)/i.exec(texto);
  expect(achado, `contador do tour não encontrado em: ${texto.slice(0, 120)}`).not.toBeNull();
  return { atual: Number(achado![1]), total: Number(achado![2]) };
}

async function abrirTour(page: Page) {
  const tour = page.getByTestId('guided-tour');
  // Obra recém-criada abre o tour sozinha; se não abriu, o botão Ajuda abre.
  if (!(await tour.isVisible().catch(() => false))) await page.getByTestId('botao-ajuda').click();
  await expect(tour).toBeVisible();
  expect((await passoAtual(page)).atual).toBe(1);
}

async function percorrer(page: Page, tituloDaEtapa: string, titulos: (string | null)[], aoFim?: () => Promise<void>) {
  const { total } = await passoAtual(page);
  expect(total).toBe(titulos.length);
  for (let passo = 1; passo <= total; passo++) {
    const tour = page.getByTestId('guided-tour');
    // Espera além do prazo do alvo: se o passo fosse pular sozinho, pularia aqui.
    await page.waitForTimeout(ESPERA_ALVO_MS + 600);
    const { atual } = await passoAtual(page);
    expect(atual, `o tour mudou de passo sem clique (esperado ${passo})`).toBe(passo);
    await expect(tour, `título do passo ${passo}`).toContainText(titulos[passo - 1] ?? tituloDaEtapa);
    // O balão inteiro precisa caber na tela, para "Próximo" ser clicável no celular.
    const proximo = page.getByTestId('guided-tour-next');
    await expect(proximo).toBeInViewport();
    if (passo === total && aoFim) return aoFim();
    await proximo.click();
    if (passo < total) {
      await expect.poll(async () => (await passoAtual(page)).atual).toBe(passo + 1);
    }
  }
  await expect(page.getByTestId('guided-tour')).toBeHidden();
}

for (const viewport of [
  { label: 'computador', width: 1440, height: 900 },
  { label: 'celular', width: 390, height: 844 },
]) {
  test.describe(`tour guiado da obra (${viewport.label})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('obra sem etapas: 6 passos na primeira visita e os 16 no roteiro completo', async ({ page, request }) => {
      const { email } = await novoAssinanteHomologacao(request, `tour-vazia-${viewport.label}`);
      const criada = await request.post('/api/xgestao/obras', {
        data: { nome: `E2E tour sem etapas ${viewport.label}`, endereco: 'Rua do Tour, 16' },
      });
      expect(criada.status(), await criada.text()).toBe(201);
      const { id } = await criada.json();
      try {
        await entrar(page, email, id);
        await abrirTour(page);
        await percorrer(page, 'Comece pela primeira etapa', TITULOS_ESSENCIAIS, async () => {
          const completo = page.getByTestId('guided-tour-completo');
          await expect(completo).toBeInViewport();
          await completo.click();
        });
        await expect.poll(async () => (await passoAtual(page)).total).toBe(TITULOS_ESPERADOS.length);
        expect((await passoAtual(page)).atual).toBe(1);
        await percorrer(page, 'Comece pela primeira etapa', TITULOS_ESPERADOS);
        // Concluir marca como visto: recarregar não reabre sozinho.
        await page.reload();
        await expect(page.getByTestId('detalhes-obra-card')).toBeVisible();
        await page.waitForTimeout(1000);
        await expect(page.getByTestId('guided-tour')).toBeHidden();
      } finally {
        await db.delete(obras).where(eq(obras.id, id));
      }
    });

    test('obra com etapa: o roteiro curto aponta para a barrinha de avanço', async ({ page, request }) => {
      const { email } = await novoAssinanteHomologacao(request, `tour-etapa-${viewport.label}`);
      const criada = await request.post('/api/xgestao/obras', {
        data: { nome: `E2E tour com etapa ${viewport.label}`, endereco: 'Rua do Tour, 16' },
      });
      expect(criada.status(), await criada.text()).toBe(201);
      const { id } = await criada.json();
      try {
        const etapa = await request.post(`/api/obras/${id}/etapas`, { data: { nome: 'E2E Fundação' } });
        expect(etapa.status(), await etapa.text()).toBeLessThan(300);
        await entrar(page, email, id);
        await abrirTour(page);
        await percorrer(page, 'O avanço é você quem marca', TITULOS_ESSENCIAIS);
        await page.reload();
        await expect(page.getByTestId('detalhes-obra-card')).toBeVisible();
        await page.waitForTimeout(1000);
        await expect(page.getByTestId('guided-tour')).toBeHidden();
      } finally {
        await db.delete(obras).where(eq(obras.id, id));
      }
    });

    test('Anterior volta um passo e Pular fecha sem reabrir', async ({ page, request }) => {
      const { email } = await novoAssinanteHomologacao(request, `tour-nav-${viewport.label}`);
      const criada = await request.post('/api/xgestao/obras', {
        data: { nome: `E2E tour navegação ${viewport.label}`, endereco: 'Rua do Tour, 16' },
      });
      expect(criada.status(), await criada.text()).toBe(201);
      const { id } = await criada.json();
      try {
        await entrar(page, email, id);
        await abrirTour(page);
        await page.getByTestId('guided-tour-next').click();
        await page.getByTestId('guided-tour-next').click();
        await expect.poll(async () => (await passoAtual(page)).atual).toBe(3);
        await page.getByRole('button', { name: 'Anterior', exact: true }).click();
        await expect.poll(async () => (await passoAtual(page)).atual).toBe(2);
        await page.waitForTimeout(ESPERA_ALVO_MS + 600);
        expect((await passoAtual(page)).atual).toBe(2);
        await page.getByRole('button', { name: 'Pular', exact: true }).click();
        await expect(page.getByTestId('guided-tour')).toBeHidden();
        await page.reload();
        await expect(page.getByTestId('detalhes-obra-card')).toBeVisible();
        await page.waitForTimeout(1000);
        await expect(page.getByTestId('guided-tour')).toBeHidden();
        // O botão Ajuda reabre do começo.
        await page.getByTestId('botao-ajuda').click();
        await expect.poll(passoAtual.bind(null, page)).toEqual({ atual: 1, total: TITULOS_ESPERADOS.length });
      } finally {
        await db.delete(obras).where(eq(obras.id, id));
      }
    });
  });
}
