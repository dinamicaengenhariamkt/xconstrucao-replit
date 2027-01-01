import { expect, test } from '@playwright/test';
import { loginAs, SEED_ADMIN_EMAIL } from '../helpers';
import { novoAssinanteHomologacao } from '../helpers-xgestao-homologacao';

/** XG59 (01/01/2027) — link desativado/reativado e exclusão de obra com motivo. */

test('XG59 link: desativar não abre e sai do limite; reativar volta o mesmo endereço', async ({ request }) => {
  await novoAssinanteHomologacao(request, 'xg59-link', { assinar: 'basic' });
  const obra = await (await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG59 link', endereco: 'Rua de Teste, 59' } })).json() as { id: string };
  const base = `/api/xgestao/obras/${obra.id}/share`;
  const criado = await request.post(base, { data: { nome: 'Cliente' } });
  expect(criado.status(), await criado.text()).toBe(201);
  const { share } = await criado.json() as { share: { id: string; path: string; desativado: boolean } };
  expect(share.desativado).toBe(false);
  expect((await request.get(share.path)).status()).toBe(200);

  const off = await request.post(`${base}/${share.id}`, { data: { acao: 'desativar' } });
  expect(off.status(), await off.text()).toBe(200);
  expect((await off.json()).share.desativado).toBe(true);
  const pagina = await (await request.get(share.path)).text();
  expect(pagina).toContain('obra-publica-indisponivel');
  const lista = await (await request.get(base)).json() as { shares: Array<{ id: string; desativado: boolean }>; limite: number };
  expect(lista.shares.find((s) => s.id === share.id)?.desativado).toBe(true);

  // Desativado não ocupa vaga: o Basic (1 link por obra) deixa criar outro.
  const outro = await request.post(base, { data: { nome: 'Arquiteto' } });
  expect(outro.status(), await outro.text()).toBe(201);
  // Agora está cheio: reativar o primeiro esbarra no limite.
  const cheio = await request.post(`${base}/${share.id}`, { data: { acao: 'reativar' } });
  expect(cheio.status()).toBe(409);
  expect((await cheio.json()).message).toContain('Desative ou exclua outro link');

  const outroId = ((await outro.json()) as { share: { id: string } }).share.id;
  expect((await request.delete(`${base}/${outroId}`)).status()).toBe(200);
  const on = await request.post(`${base}/${share.id}`, { data: { acao: 'reativar' } });
  expect(on.status(), await on.text()).toBe(200);
  expect((await on.json()).share.path).toBe(share.path);
  expect((await request.get(share.path)).status()).toBe(200);
  expect(await (await request.get(share.path)).text()).not.toContain('obra-publica-indisponivel');

  expect((await request.post(`${base}/${share.id}`, { data: { acao: 'sumir' } })).status()).toBe(400);
  expect((await request.post(`${base}/nao-existe`, { data: { acao: 'desativar' } })).status()).toBe(404);
});

test('XG59 excluir obra: motivo obrigatório, e o admin vê quem, quando e por quê', async ({ request, playwright }, testInfo) => {
  const dono = await novoAssinanteHomologacao(request, 'xg59-excluir');
  const criar = async (nome: string) =>
    ((await (await request.post('/api/xgestao/obras', { data: { nome, endereco: 'Rua de Teste, 59' } })).json()) as { id: string }).id;
  const a = await criar('E2E XG59 duplicada');

  const semMotivo = await request.delete(`/api/obras/${a}`);
  expect(semMotivo.status()).toBe(400);
  expect((await semMotivo.json()).message).toBe('Escolha o motivo da exclusão.');
  const outroSemTexto = await request.delete(`/api/obras/${a}`, { data: { motivo: 'outro', motivoTexto: '  ' } });
  expect(outroSemTexto.status()).toBe(400);
  expect((await request.delete(`/api/obras/${a}`, { data: { motivo: 'duplicada', motivoTexto: 'Cadastrei duas vezes' } })).status()).toBe(200);

  const admin = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
  try {
    await loginAs(admin, SEED_ADMIN_EMAIL);
    const detalhe = await admin.get(`/api/admin/xgestao/assinantes/${dono.userId}`);
    expect(detalhe.status(), await detalhe.text()).toBe(200);
    const { obrasExcluidas } = await detalhe.json() as { obrasExcluidas: Array<{ nome: string; motivo: string; motivoTexto: string; por: string | null }> };
    const registro = obrasExcluidas.find((o) => o.nome === 'E2E XG59 duplicada');
    expect(registro?.motivo).toBe('duplicada');
    expect(registro?.motivoTexto).toBe('Cadastrei duas vezes');
    expect(registro?.por).toBeTruthy();
    const conversao = await (await admin.get('/api/admin/xgestao/conversao')).json() as { motivosExclusaoObra: { total: number; porMotivo: Array<{ motivo: string; quantidade: number }> } };
    expect(conversao.motivosExclusaoObra.porMotivo.find((m) => m.motivo === 'duplicada')?.quantidade ?? 0).toBeGreaterThan(0);
  } finally {
    await admin.dispose();
  }
});
