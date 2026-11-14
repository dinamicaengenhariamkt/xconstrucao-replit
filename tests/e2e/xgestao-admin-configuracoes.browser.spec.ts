import { expect, test, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { auditLogs, sessions, users } from '@shared/db/schema';
import { loginAs, SEED_ADMIN_EMAIL, uniqueEmail } from './helpers';
import { fecharDocumentosLegais } from './helpers-tema-painel';

/**
 * Configurações do administrador do xgestão: perfil e administradores, sem
 * nada da plataforma/marketplace. Só o superadmin adiciona; o admin xgestão
 * criado aqui vê a lista, não age e continua barrado fora do xgestão.
 * Também: os cards do dashboard do admin seguram valores na casa dos bilhões.
 */
const origemUI = process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '';

async function removerConta(email: string) {
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!u) return;
  await db.delete(auditLogs).where(eq(auditLogs.targetUserId, u.id)).catch(() => {});
  await db.delete(auditLogs).where(eq(auditLogs.actorId, u.id)).catch(() => {});
  await db.delete(sessions).where(eq(sessions.userId, u.id)).catch(() => {});
  await db.delete(users).where(eq(users.id, u.id)).catch(() => {});
}

test('superadmin adiciona admin xgestão; ele vê a lista e fica preso ao xgestão', async ({ page }) => {
  test.setTimeout(150_000);
  const email = uniqueEmail('admin-config-xgestao');
  await page.setViewportSize({ width: 1280, height: 900 });
  try {
    await loginAs(page.request, SEED_ADMIN_EMAIL);
    await page.goto(`${origemUI}/admin/xgestao`);
    await fecharDocumentosLegais(page);

    // Menu lateral leva às configurações do xgestão, não às da plataforma.
    const lateral = page.locator('[data-sidebar="sidebar"]').first();
    const link = lateral.getByRole('link', { name: 'Configurações' });
    await expect(link).toHaveAttribute('href', '/admin/xgestao/configuracoes');
    await link.click();
    await expect(page.getByTestId('xgestao-admin-configuracoes')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Configurações do administrador' })).toBeVisible();
    await expect(link).toHaveAttribute('data-active', 'true');
    // Nada de plataforma/marketplace.
    for (const fora of ['Plataforma', 'Integrações', 'Geral', 'Marketplace visível']) {
      await expect(page.getByText(fora, { exact: true })).toHaveCount(0);
    }
    await expect(page.getByTestId('input-perfil-nome')).toBeVisible();

    await page.getByTestId('xgestao-config-aba-administradores').click();
    await expect(page).toHaveURL(/tab=administradores/);
    await page.getByTestId('xgestao-admin-novo').click();
    await page.getByTestId('xgestao-admin-nome').fill('Admin Config E2E');
    await page.getByTestId('xgestao-admin-email').fill(email);
    await expect(page.getByTestId('xgestao-admin-tipo-descricao')).toContainText('só a administração do xgestão');
    await page.getByTestId('xgestao-admin-confirmar').click();
    await expect(page.getByTestId('xgestao-admin-senha-gerada')).not.toBeEmpty();
    await page.getByTestId('xgestao-admin-fechar').click();

    const [criado] = await db
      .select({ id: users.id, role: users.role, adminEscopo: users.adminEscopo, canManageUsers: users.canManageUsers })
      .from(users)
      .where(eq(users.email, email));
    expect(criado).toMatchObject({ role: 'admin', adminEscopo: 'xgestao', canManageUsers: false });
    await expect(page.getByTestId(`xgestao-admin-perfil-${criado.id}`)).toHaveText('Admin xgestão');

    // Desativar e reativar pela tela.
    await page.getByTestId(`xgestao-admin-ativo-${criado.id}`).click();
    await expect(page.getByTestId(`xgestao-admin-${criado.id}`)).toContainText('Inativo');
    await page.getByTestId(`xgestao-admin-ativo-${criado.id}`).click();
    await expect(page.getByTestId(`xgestao-admin-${criado.id}`)).toContainText('Ativo');

    // Agora como o admin xgestão recém-criado (sem a troca de senha do 1º acesso, que barraria tudo antes).
    await db.update(users).set({ mustChangePassword: false }).where(eq(users.id, criado.id));
    await page.context().clearCookies();
    await loginAs(page.request, email);
    expect((await page.request.get('/api/admin/xgestao/administradores')).status()).toBe(200);
    // O servidor também barra, não só a tela.
    const criar = await page.request.post('/api/admin/xgestao/administradores', {
      data: { name: 'Nao Deve E2E', email: uniqueEmail('nao-deve'), tipo: 'superadmin', senhaModo: 'random' },
    });
    expect(criar.status()).toBe(403);
    const desativar = await page.request.post(`/api/admin/xgestao/administradores/${criado.id}/ativo`, { data: { ativo: false } });
    expect(desativar.status()).toBe(403);
    // Configurações e usuários da plataforma seguem fora do alcance dele.
    expect((await page.request.get('/api/admin/usuarios')).status()).toBe(403);
    expect((await page.request.get('/api/admin/configuracoes')).status()).toBe(403);
    await page.goto(`${origemUI}/admin/xgestao/configuracoes?tab=administradores`);
    await fecharDocumentosLegais(page);
    await expect(page.getByTestId('xgestao-config-administradores')).toContainText('Só o superadmin adiciona ou desativa administradores.');
    await expect(page.getByTestId('xgestao-admin-novo')).toHaveCount(0);
    await expect(page.getByTestId(`xgestao-admin-ativo-${criado.id}`)).toHaveCount(0);

  } finally {
    await removerConta(email);
  }
});

async function conferirCardsCabem(page: Page) {
  const valores = page.locator('[data-testid^="xgestao-kpi-"][data-testid$="-valor"]');
  await expect(valores).toHaveCount(6);
  const estouros = await valores.evaluateAll((els) =>
    els
      .map((el) => {
        const card = el.closest('[class*="rounded"]') as HTMLElement | null;
        const v = el.getBoundingClientRect();
        const c = (card ?? el.parentElement!).getBoundingClientRect();
        return { texto: el.textContent, fora: v.right > c.right + 0.5 || el.scrollWidth > el.clientWidth + 0.5 };
      })
      .filter((x) => x.fora),
  );
  expect(estouros).toEqual([]);
}

test('cards do admin xgestão seguram orçamento de bilhões, 3 por linha', async ({ page }) => {
  test.setTimeout(90_000);
  await loginAs(page.request, SEED_ADMIN_EMAIL);
  // Valor alto injetado na resposta: não depende de criar obra de R$ 5 bi na base.
  await page.route('**/api/admin/xgestao', async (route) => {
    const resposta = await route.fetch();
    const corpo = await resposta.json();
    corpo.indicadores = { ...corpo.indicadores, orcamentoGerenciado: 5_000_000_000 };
    await route.fulfill({ response: resposta, json: corpo });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${origemUI}/admin/xgestao`);
  await fecharDocumentosLegais(page);
  const orcamento = page.getByTestId('xgestao-kpi-orçamento-gerenciado-valor');
  await expect(orcamento).toContainText('5.000.000.000,00');

  // 3 por linha: os três primeiros na mesma altura, o quarto abaixo.
  const topos = await page
    .locator('[data-testid^="xgestao-kpi-"][data-testid$="-valor"]')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(topos.slice(0, 3)).size).toBe(1);
  expect(topos[3]).toBeGreaterThan(topos[0]);
  await conferirCardsCabem(page);

  for (const largura of [1024, 768, 390]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await conferirCardsCabem(page);
  }
});
