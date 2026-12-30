import { expect, test, type APIRequestContext } from '@playwright/test';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { assinaturas } from '@shared/db/schema';
import { linkDeSenhaNova } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { entrar, semRolagemLateral, TELAS } from './helpers-xgestao-tela';

/** 10/12/2026 — em atraso, pela tela: aviso, pagar, cancelar, voltar; e senha nova. */
const DIA = 86_400_000;
const PLANO = '/xgestao/configuracoes';
const data = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

async function contaEmAtraso(request: APIRequestContext, rotulo: string, dias: number) {
  const conta = await novoAssinanteHomologacao(request, rotulo, { assinar: 'basic' });
  const renovaEm = new Date(Date.now() - dias * DIA);
  await db.update(assinaturas).set({ status: 'inadimplente', renovaEm, primeiroPagamentoEm: new Date(renovaEm.getTime() - 30 * DIA) })
    .where(and(eq(assinaturas.userId, conta.userId), ne(assinaturas.gatewayProvider, 'trial')));
  return { ...conta, ate: data(new Date(renovaEm.getTime() + 7 * DIA)) };
}

for (const tela of TELAS) {
  test.describe(`em atraso — ${tela.nome}`, () => {
    test.use(tela.use);

    test('aviso com a data em toda página e "Pagar agora" abre a fatura', async ({ page, request }) => {
      const { email, ate } = await contaEmAtraso(request, `at-paga-${tela.nome}`, 2);
      await entrar(page, email, '/xgestao/dashboard');
      const barra = page.getByTestId('xgestao-barra-inadimplente');
      await expect(barra).toContainText(`até ${ate}`);
      await expect(barra).toContainText('criar e editar ficam desativados');
      await semRolagemLateral(page);
      await page.getByTestId('xgestao-barra-plano').getByRole('link', { name: 'Regularizar' }).click();
      const aviso = page.getByTestId('xgestao-em-atraso');
      await expect(aviso).toContainText(ate);
      await semRolagemLateral(page);
      // A pessoa vê o aviso sem rolar, inclusive no celular.
      await expect(page.getByTestId('button-regularizar-pagamento')).toBeInViewport();

      // O gateway de teste não tem fatura: a resposta do Asaas é simulada aqui.
      await page.route('**/api/xgestao/assinatura/regularizar', (r) => r.fulfill({ json: { acao: 'fatura', url: 'https://sandbox.asaas.com/i/teste', valor: 99, vencimento: '2026-12-08' } }));
      await page.route('https://sandbox.asaas.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>fatura</h1>' }));
      await page.getByTestId('button-regularizar-pagamento').click();
      await expect(page).toHaveURL('https://sandbox.asaas.com/i/teste');
    });

    test('erro ao abrir o pagamento aparece e o botão volta', async ({ page, request }) => {
      const { email } = await contaEmAtraso(request, `at-erro-${tela.nome}`, 2);
      await entrar(page, email, PLANO);
      await page.goto(`${PLANO}?tab=plano`);
      await page.route('**/api/xgestao/assinatura/regularizar', (r) => r.fulfill({ status: 502, json: { message: 'Não foi possível abrir o pagamento agora. Tente novamente em instantes.' } }));
      const botao = page.getByTestId('button-regularizar-pagamento');
      await botao.click();
      await expect(page.getByText('Tente novamente em instantes.').first()).toBeVisible();
      await expect(botao).toBeEnabled();
      await expect(botao).toHaveText('Pagar agora');
    });

    test('cancela em atraso, fica só com leitura e depois volta a usar', async ({ page, request }) => {
      const { email, userId } = await contaEmAtraso(request, `at-canc-${tela.nome}`, 2);
      await entrar(page, email, PLANO);
      await page.goto(`${PLANO}?tab=plano`);
      await expect(page.getByTestId('xgestao-cancelar-assinatura')).toContainText('cobrança em aberto é descartada');
      await page.getByTestId('button-cancelar-assinatura').click();
      const dialogo = page.getByTestId('dialog-cancelar-assinatura');
      await expect(dialogo).toContainText('A conta passa agora a ficar somente para leitura');
      await expect(dialogo).not.toContainText('acesso completo');
      await page.waitForTimeout(600);
      await dialogo.getByTestId('cancelar-motivo-preco_alto').click();
      await page.getByTestId('button-confirmar-cancelamento').click();
      await expect(dialogo).toBeHidden();
      await expect(page.getByTestId('xgestao-em-atraso')).toHaveCount(0);
      await expect(page.getByTestId('xgestao-cancelar-assinatura')).toHaveCount(0);
      const botao = page.getByTestId('xgestao-assinar-basic');
      await expect(botao).toHaveText('Escolher plano');
      await botao.click();
      await expect(botao).toHaveText('Plano atual', { timeout: 30_000 });
      const vivas = (await db.select().from(assinaturas).where(eq(assinaturas.userId, userId))).filter((a) => a.status === 'ativa');
      expect(vivas).toHaveLength(1);
    });

    test('bloqueada: a tela explica, deixa cancelar e "Voltar a usar" reativa', async ({ page, request }) => {
      const { email } = await contaEmAtraso(request, `at-bloq-${tela.nome}`, 10);
      await entrar(page, email, '/xgestao/dashboard');
      await expect(page.getByTestId('xgestao-barra-inadimplente')).toContainText('somente para leitura');
      await page.goto(`${PLANO}?tab=plano`);
      const aviso = page.getByTestId('xgestao-em-atraso');
      await expect(aviso).toContainText('sem pagar os dias parados');
      await expect(page.getByTestId('button-cancelar-assinatura')).toBeVisible();
      await semRolagemLateral(page);
      await page.getByTestId('button-regularizar-pagamento').click();
      await expect(aviso).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByTestId('xgestao-barra-inadimplente')).toHaveCount(0);
      await expect(page.getByTestId('xgestao-assinar-basic')).toHaveText('Plano atual');
    });

    test('esqueci a senha: avisa, leva ao login do xgestão e derruba o outro aparelho', async ({ page, request, browser }) => {
      const { email } = await novoAssinanteHomologacao(request, `at-troca-${tela.nome}`, { assinar: 'basic' });
      const outro = await browser.newContext({ ...tela.use, baseURL: test.info().project.use.baseURL });
      const aparelho = await outro.newPage();
      await entrar(aparelho, email, '/xgestao/dashboard');
      await page.goto(await linkDeSenhaNova(request, email), { waitUntil: 'networkidle' });
      await page.getByTestId('input-new-password').fill('Nov@Senha#2026xg');
      await page.getByTestId('input-confirm-password').fill('Nov@Senha#2026xg');
      await page.getByTestId('button-reset-password').click();
      await expect(page.getByText('desconectada de todos os aparelhos').first()).toBeVisible();
      await expect(page).toHaveURL(/\/login\?perfil=xgestao/);
      await entrar(page, email, '/xgestao/dashboard', 'Nov@Senha#2026xg');
      // O outro aparelho, quando o acesso curto (15 min) acaba, volta ao login.
      await outro.clearCookies({ name: 'access_token' });
      await aparelho.goto('/xgestao/dashboard');
      await expect(aparelho).toHaveURL(/\/login/, { timeout: 60_000 });
      await outro.close();
    });
  });
}
