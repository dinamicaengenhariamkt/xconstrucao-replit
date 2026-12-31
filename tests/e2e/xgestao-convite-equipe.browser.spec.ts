import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { empreiteiras } from '@shared/db/schema';
import { fetchCapturedEmails, loginAs, uniqueEmail } from './helpers';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';

/** PRD 57 (30/12/2026) — tela do convite e "Nova obra" conforme o papel. */
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';
const SENHA = 'Obra#Forte2026';

async function convidar(request: APIRequestContext, papel: 'gestor' | 'colaborador', nome: string) {
  const email = uniqueEmail(`prd57-${papel}`);
  const r = await request.post('/api/xgestao/membros', { data: { nome, email, papel, obras: [] } });
  expect(r.status(), await r.text()).toBe(201);
  const capturados = await fetchCapturedEmails(request, email);
  const setupUrl = capturados.find((item) => item.meta?.kind === 'password-setup')?.meta?.setupUrl as string;
  expect(typeof setupUrl).toBe('string');
  return { email, token: new URL(setupUrl).searchParams.get('token')! };
}

async function entrarComo(page: Page, email: string) {
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (chave: string) {
      return chave.startsWith('xgestao-tour-') ? '1' : original.call(this, chave);
    };
  });
  // Login de teste (cookies sem Secure no http do servidor local), como nos outros testes.
  await loginAs(page.request, email, SENHA);
  // 1º acesso: aceita Termos e Privacidade, como o modal faria.
  const aceite = await page.request.post('/api/legal/consentir', { data: { tipos: ['termos', 'privacidade'] } });
  expect(aceite.status(), await aceite.text()).toBeLessThan(300);
}

async function entrarComoDono(page: Page, email: string) {
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (chave: string) {
      return chave.startsWith('xgestao-tour-') ? '1' : original.call(this, chave);
    };
  });
  await loginAs(page.request, email);
}

test.describe('PRD 57 — convite da equipe', () => {
  test('tela de senha recebe o convidado, mostra os critérios e só salva senha válida', async ({ page, request }) => {
    const dono = await novoAssinanteHomologacao(request, 'prd57-senha');
    const { email, token } = await convidar(request, 'colaborador', 'Joana Prado');

    const info = await request.get(`/api/auth/definir-senha-inicial?token=${encodeURIComponent(token)}`);
    expect(info.status()).toBe(200);
    expect(await info.json()).toMatchObject({ nome: 'Joana Prado', email, convidadoPor: expect.any(String) });
    expect((await request.get('/api/auth/definir-senha-inicial?token=nao-existe')).status()).toBe(400);
    void dono;

    await page.goto(`${origemUI}/definir-senha-inicial?token=${encodeURIComponent(token)}`);
    await expect(page.getByTestId('definir-senha-logo')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Olá, Joana!' })).toBeVisible();
    await expect(page.getByTestId('definir-senha-convite')).toContainText('convidou você para a equipe');
    await expect(page.getByTestId('definir-senha-email')).toHaveText(email);

    await page.getByTestId('input-password').fill('abcdefgh');
    await page.getByTestId('input-confirm').fill('abcdefgh');
    await expect(page.getByTestId('button-submit')).toBeDisabled();
    await expect(page.getByText(/maiúscul/i).first()).toBeVisible();

    await page.getByTestId('input-password').fill(SENHA);
    await page.getByTestId('input-confirm').fill('Outra#Senha2026');
    await expect(page.getByTestId('button-submit')).toBeDisabled();
    await page.getByTestId('input-confirm').fill(SENHA);
    await expect(page.getByTestId('button-submit')).toBeEnabled();
    const salvar = page.waitForResponse((r) => r.url().includes('/api/auth/definir-senha-inicial') && r.request().method() === 'POST');
    await page.getByTestId('button-submit').click();
    expect((await salvar).status()).toBe(200);
    await page.waitForURL(/\/login/);

    // O mesmo link já usado mostra a tela de link vencido, com saída para o login.
    await page.goto(`${origemUI}/definir-senha-inicial?token=${encodeURIComponent(token)}`);
    await expect(page.getByTestId('definir-senha-invalido')).toContainText('Este link não vale mais');
  });

  test('colaborador não vê "Nova obra"; gestor vê, e sem os dados da empresa recebe o aviso do responsável', async ({ browser, request }, testInfo) => {
    const dono = await novoAssinanteHomologacao(request, 'prd57-papel', { assinar: 'basic_plus' });
    const colaborador = await convidar(request, 'colaborador', 'Caio Colaborador');
    const gestor = await convidar(request, 'gestor', 'Gil Gestor');
    for (const c of [colaborador, gestor]) {
      const r = await request.post('/api/auth/definir-senha-inicial', { data: { token: c.token, password: SENHA, confirmPassword: SENHA } });
      expect(r.status(), await r.text()).toBe(200);
    }
    const [empresa] = await db.select({ id: empreiteiras.id, cep: empreiteiras.cep }).from(empreiteiras).where(eq(empreiteiras.userId, dono.userId));
    const baseURL = testInfo.project.use.baseURL;

    const ctxColab = await browser.newContext({ baseURL });
    const ctxGestor = await browser.newContext({ baseURL });
    const ctxDono = await browser.newContext({ baseURL });
    try {
      const pColab = await ctxColab.newPage();
      await entrarComo(pColab, colaborador.email);
      const status = await (await pColab.request.get('/api/xgestao/perfil-status')).json();
      expect(status).toMatchObject({ papel: 'colaborador', responsavel: expect.any(String) });
      await pColab.goto(`${origemUI}/xgestao/dashboard`);
      await expect(pColab.getByTestId('xgestao-colaborador-sem-obra')).toBeVisible();
      await expect(pColab.getByRole('link', { name: 'Ver minhas obras' })).toBeVisible();
      await expect(pColab.getByTestId('xgestao-nova-obra')).toHaveCount(0);

      await db.update(empreiteiras).set({ cep: null }).where(eq(empreiteiras.id, empresa.id));
      const pGestor = await ctxGestor.newPage();
      await entrarComo(pGestor, gestor.email);
      expect(await (await pGestor.request.get('/api/xgestao/perfil-status')).json()).toMatchObject({ papel: 'gestor', ok: false });
      // XG58 — gestor: botão desligado e aviso para falar com o dono (sem a lista da empresa).
      await pGestor.goto(`${origemUI}/xgestao/dashboard`);
      await expect(pGestor.getByTestId('xgestao-nova-obra').first()).toBeDisabled();
      await expect(pGestor.getByTestId('xgestao-nova-obra-aguardando-dono').first()).toContainText('Fale com');
      await expect(pGestor.getByTestId('xgestao-perfil-operacional-dialog')).toHaveCount(0);

      // Dono: vê a lista e vai direto completar os dados da empresa.
      const pDono = await ctxDono.newPage();
      await entrarComoDono(pDono, dono.email);
      await pDono.goto(`${origemUI}/xgestao/dashboard`);
      await pDono.getByTestId('xgestao-nova-obra').first().click();
      const aviso = pDono.getByTestId('xgestao-perfil-operacional-dialog');
      await expect(aviso).toContainText('Faltam dados da empresa');
      await expect(aviso).toContainText('CEP');
      await aviso.getByTestId('xgestao-perfil-completar').click();
      await pDono.waitForURL(/\/xgestao\/configuracoes\?tab=empresa/);

      // Dono completou: o gestor volta a poder criar obra.
      await db.update(empreiteiras).set({ cep: empresa.cep }).where(eq(empreiteiras.id, empresa.id));
      await pGestor.reload();
      await expect(pGestor.getByTestId('xgestao-nova-obra').first()).toBeEnabled();
      await expect(pGestor.getByTestId('xgestao-nova-obra-aguardando-dono')).toHaveCount(0);

      // Membro não tem a aba Notificações (aviso de vencimento é do dono).
      await pGestor.goto(`${origemUI}/xgestao/configuracoes`);
      await expect(pGestor.getByRole('button', { name: 'Segurança' }).first()).toBeVisible();
      await expect(pGestor.getByRole('button', { name: 'Notificações' })).toHaveCount(0);
    } finally {
      await db.update(empreiteiras).set({ cep: empresa.cep }).where(eq(empreiteiras.id, empresa.id));
      await ctxColab.close();
      await ctxGestor.close();
      await ctxDono.close();
    }
  });

  test('XG58 equipe: desativar com janela própria, filtro, reativar, editar e aviso de e-mail repetido', async ({ page, request }) => {
    const dono = await novoAssinanteHomologacao(request, 'xg58-tela', { assinar: 'basic_plus' });
    const { email: emailLia } = await convidar(request, 'colaborador', 'Lia Lima');
    await convidar(request, 'gestor', 'Gui Gestor');
    await entrarComoDono(page, dono.email);
    await page.goto(`${origemUI}/xgestao/equipe`);
    await expect(page.getByTestId('xgestao-equipe-vagas-plano')).toContainText('você + 4 pessoas');

    let caixaDoNavegador = false;
    page.on('dialog', (d) => { caixaDoNavegador = true; void d.dismiss(); });
    const cartaoLia = page.locator('[data-slot="card"], .rounded-xl').filter({ hasText: 'Lia Lima' }).first();
    await cartaoLia.getByRole('button', { name: 'Desativar acesso' }).click();
    const janela = page.getByTestId('xgestao-desativar-dialog');
    await expect(janela).toContainText('Desativar o acesso de Lia Lima?');
    await page.getByTestId('xgestao-desativar-confirmar').click();
    const aviso = page.locator('[data-variante]').filter({ hasText: 'Acesso de Lia Lima desativado' });
    await expect(aviso).toHaveAttribute('data-variante', 'success');
    await expect(aviso).toContainText('1 vaga liberada');
    expect(caixaDoNavegador).toBe(false);

    await page.getByTestId('xgestao-equipe-filtro-desativados').click();
    await expect(page.getByRole('heading', { name: 'Lia Lima' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Gui Gestor' })).toHaveCount(0);
    await page.getByTestId('xgestao-equipe-filtro-todos').click();

    // Convidar de novo o mesmo e-mail: avisa e oferece reativar ali mesmo.
    await page.getByRole('button', { name: 'Convidar pessoa' }).first().click();
    await page.locator('#member-name').fill('Lia de novo');
    await page.locator('#member-email').fill(emailLia);
    await page.getByRole('button', { name: 'Enviar convite' }).click();
    await expect(page.getByTestId('xgestao-membro-erro')).toContainText('acesso desativado');
    await page.getByTestId('xgestao-membro-erro-reativar').click();
    await expect(page.locator('[data-variante]').filter({ hasText: 'reativado' }).first()).toBeVisible();
    await page.getByTestId('xgestao-equipe-filtro-desativados').click();
    await expect(page.getByText('Ninguém nesta situação.')).toBeVisible();
    await page.getByTestId('xgestao-equipe-filtro-todos').click();

    // Editar: nome muda; com convite pendente o e-mail também pode mudar.
    await page.locator('[data-slot="card"], .rounded-xl').filter({ hasText: 'Gui Gestor' }).first().getByRole('button', { name: 'Editar', exact: true }).click();
    const editar = page.getByRole('dialog', { name: 'Editar Gui Gestor' });
    await expect(editar.locator('#member-edit-email')).toBeEnabled();
    await editar.locator('#member-edit-name').fill('Guilherme Gestor');
    await editar.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.locator('[data-variante]').filter({ hasText: 'Alterações de Guilherme Gestor salvas' })).toHaveAttribute('data-variante', 'success');
    await expect(page.getByRole('heading', { name: 'Guilherme Gestor' })).toBeVisible();
  });
});
