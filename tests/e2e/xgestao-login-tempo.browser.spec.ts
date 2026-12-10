import { expect, test, type Page } from '@playwright/test';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { TELAS } from './helpers-xgestao-tela';

/**
 * 10/12/2026 — com a senha certa o login tem de entrar. O anti-robô recusava, com
 * "Email ou senha inválidos", quem tocava rápido, voltava ao app horas depois ou
 * estava com o relógio do aparelho errado.
 */
const HORA = 3_600_000;
const CASOS: Array<{ nome: string; relogio?: number; abertoHa?: number }> = [
  { nome: 'senha salva e toque imediato' },
  { nome: 'relógio adiantado 10 min', relogio: HORA / 6 },
  { nome: 'relógio atrasado 2 h', relogio: -2 * HORA },
  { nome: 'app aberto no login há 5 h', abertoHa: 5 * HORA },
];

/** Muda só o relógio da página: o servidor segue na hora certa. */
async function ajustarRelogio(page: Page, desvio: number) {
  await page.addInitScript((ms) => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + ms;
  }, desvio);
}

for (const tela of TELAS) {
  test.describe(`login xgestão — ${tela.nome}`, () => {
    test.use(tela.use);

    for (const caso of CASOS) {
      test(`entra de primeira: ${caso.nome}`, async ({ page, request }) => {
        test.setTimeout(180_000);
        const { email } = await novoAssinanteHomologacao(request, `login-${tela.nome}`, { assinar: 'premium' });
        if (caso.relogio) await ajustarRelogio(page, caso.relogio);
        // Aquece a tela antes, para o toque rápido não esbarrar na primeira compilação.
        await page.goto('/login?perfil=xgestao');
        await page.reload({ waitUntil: 'networkidle' });
        if (caso.abertoHa) {
          await page.evaluate((ms) => {
            const real = performance.now.bind(performance);
            performance.now = () => real() + ms;
            const data = Date.now.bind(Date);
            Date.now = () => data() + ms;
          }, caso.abertoHa);
        }
        const respostas: number[] = [];
        page.on('response', (r) => { if (r.url().endsWith('/api/auth/login')) respostas.push(r.status()); });
        await page.getByTestId('input-email').fill(email);
        await page.getByTestId('input-password').fill('Xconstr@E2E2026!');
        await page.getByTestId('button-login').click();
        await expect(page).toHaveURL(/\/xgestao\//, { timeout: 60_000 });
        expect(respostas).toEqual([200]);
      });
    }

    test('senha errada continua recusada, com aviso', async ({ page, request }) => {
      const { email } = await novoAssinanteHomologacao(request, `login-x-${tela.nome}`, { assinar: 'premium' });
      await page.goto('/login?perfil=xgestao', { waitUntil: 'networkidle' });
      await page.getByTestId('input-email').fill(email);
      await page.getByTestId('input-password').fill('SenhaErrada#2026');
      await page.getByTestId('button-login').click();
      await expect(page.getByText(/senha inválidos/i).first()).toBeVisible();
      await expect(page).toHaveURL(/\/login/);
    });
  });
}
