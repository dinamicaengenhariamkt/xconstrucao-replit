import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { obraEquipe, obraEtapas, obras, sessions, users } from '@shared/db/schema';
import { novoAssinanteHomologacao } from './helpers-xgestao-homologacao';
import { abrirAba, entrar, TELAS } from './helpers-xgestao-tela';

/**
 * 15/12/2026 — relato do teste pré-MVP: `{"error":"Não autenticado"}` ao salvar
 * etapa e "Erro 401" ao adicionar membro, com a pessoa logada na tela.
 */
for (const tela of TELAS) {
  test.describe(`sessão vencida — ${tela.nome}`, () => {
    test.use(tela.use);

    test('acesso vencido salva normalmente; sessão encerrada avisa sem perder o formulário', async ({ page, request, context }) => {
      test.setTimeout(300_000);
      const { email } = await novoAssinanteHomologacao(request, `sessao-${tela.nome}`, { assinar: 'premium' });
      const criada = await request.post('/api/xgestao/obras', { data: { nome: 'E2E sessão vencida', endereco: 'Rua do Relógio, 15' } });
      const obraId = ((await criada.json()) as { id: string }).id;
      const etapa = await request.post(`/api/obras/${obraId}/etapas`, { data: { nome: 'Pintura E2E' } });
      const etapaId = ((await etapa.json()) as { id: string }).id;
      const descricao = async () => (await db.select().from(obraEtapas).where(eq(obraEtapas.id, etapaId)))[0].descricao;
      const vencerAcesso = () => context.clearCookies({ name: 'access_token' });
      page.setDefaultTimeout(30_000);
      try {
        await entrar(page, email, `/xgestao/obras/${obraId}`);

        // 1. O print da etapa: editar a descrição com o acesso vencido.
        await abrirAba(page, 'Etapas');
        await page.getByTestId(`button-edit-etapa-${etapaId}`).click();
        await page.getByTestId('input-etapa-desc').fill('Duas demãos');
        await vencerAcesso();
        await page.getByTestId('button-criar-etapa').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        expect(await descricao()).toBe('Duas demãos');

        // 2. O print do membro, já com o tipo Material.
        await page.getByRole('button', { name: 'Adicionar Membro' }).first().click();
        const modal = page.getByRole('dialog');
        await modal.getByLabel('Nome', { exact: true }).fill('Placas ripadas de madeira');
        await modal.getByLabel('Função / Papel').fill('Loja on-line');
        await modal.getByLabel('Tipo').click();
        await page.getByRole('option', { name: 'Material' }).click();
        await vencerAcesso();
        await modal.getByRole('button', { name: 'Adicionar membro' }).click();
        // A primeira gravação compila a rota no servidor de teste.
        await expect(modal).toBeHidden({ timeout: 60_000 });
        const equipe = await db.select().from(obraEquipe).where(eq(obraEquipe.obraId, obraId));
        expect(equipe.map((m) => [m.nome, m.tipo])).toContainEqual(['Placas ripadas de madeira', 'material']);

        // 3. Sessão encerrada de verdade: frase clara, formulário intacto.
        await abrirAba(page, 'Etapas');
        await page.getByTestId(`button-edit-etapa-${etapaId}`).click();
        await page.getByTestId('input-etapa-desc').fill('Três demãos');
        const [dono] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
        await db.delete(sessions).where(eq(sessions.userId, dono.id));
        await vencerAcesso();
        await page.getByTestId('button-criar-etapa').click();
        await expect(page.getByText(/Sua sessão terminou/).first()).toBeVisible();
        await expect(page.getByText('Não autenticado')).toHaveCount(0);
        await expect(page.getByTestId('xgestao-aviso-sessao')).toBeAttached();
        await expect(page.getByTestId('input-etapa-desc')).toHaveValue('Três demãos');
        if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/sessao-${tela.nome}.png` });

        // Entrou de novo em outra aba: salvar funciona e o aviso some.
        // O link do aviso precisa funcionar com a janela aberta, sem fechá-la.
        const [aba] = await Promise.all([
          context.waitForEvent('page'),
          page.getByTestId('xgestao-aviso-sessao').getByRole('link', { name: 'Entrar de novo' }).click(),
        ]);
        await aba.close();
        await expect(page.getByTestId('input-etapa-desc')).toHaveValue('Três demãos');
        const outra = await context.newPage();
        await entrar(outra, email, '/xgestao/dashboard');
        await outra.close();
        await page.getByTestId('button-criar-etapa').click();
        await expect(page.getByRole('dialog')).toBeHidden();
        expect(await descricao()).toBe('Três demãos');
        await expect(page.getByTestId('xgestao-aviso-sessao')).toHaveCount(0);
      } finally {
        await db.delete(obras).where(eq(obras.id, obraId));
      }
    });
  });
}
