import { expect, test, type APIRequestContext } from '@playwright/test';
import { fetchCapturedEmails, loginAs, uniqueEmail } from '../helpers';
import { novoAssinanteHomologacao } from '../helpers-xgestao-homologacao';

/** XG58 (30/12/2026) — fornecedor desativado e acesso da equipe pela obra. */
const SENHA = 'Obra#Forte2026';

async function convidar(request: APIRequestContext, nome: string, papel: 'gestor' | 'colaborador') {
  const email = uniqueEmail('xg58-obra');
  const r = await request.post('/api/xgestao/membros', { data: { nome, email, papel, obras: [] } });
  expect(r.status(), await r.text()).toBe(201);
  return { id: ((await r.json()) as { row: { id: string } }).row.id, email };
}

test('XG58 fornecedor: desativar e reativar sem apagar; a lista diz a situação', async ({ request }) => {
  await novoAssinanteHomologacao(request, 'xg58-forn');
  const criado = await request.post('/api/xgestao/fornecedores', { data: { nome: 'Elétrica Teste', servico: 'Elétrica' } });
  expect(criado.status(), await criado.text()).toBe(201);
  const { row } = await criado.json() as { row: { id: string; ativo: boolean } };
  expect(row.ativo).toBe(true);

  const off = await request.post(`/api/xgestao/fornecedores/${row.id}`, { data: { acao: 'desativar' } });
  expect(off.status(), await off.text()).toBe(200);
  expect((await off.json()).row.ativo).toBe(false);
  const lista = await (await request.get('/api/xgestao/fornecedores')).json() as { rows: Array<{ id: string; ativo: boolean }> };
  expect(lista.rows.find((f) => f.id === row.id)?.ativo).toBe(false);

  const on = await request.post(`/api/xgestao/fornecedores/${row.id}`, { data: { acao: 'reativar' } });
  expect((await on.json()).row.ativo).toBe(true);
  expect((await request.post(`/api/xgestao/fornecedores/${row.id}`, { data: { acao: 'apagar' } })).status()).toBe(400);
  expect((await request.post('/api/xgestao/fornecedores/nao-existe', { data: { acao: 'desativar' } })).status()).toBe(404);
});

test('XG58 acesso da equipe pela obra: dar, trocar, tirar; gestor e desativado não entram', async ({ request, playwright }, testInfo) => {
  const dono = await novoAssinanteHomologacao(request, 'xg58-acesso', { assinar: 'basic_plus' });
  const obra = await request.post('/api/xgestao/obras', { data: { nome: 'E2E XG58 acesso', endereco: 'Rua de Teste, 58' } });
  expect(obra.status(), await obra.text()).toBe(201);
  const obraId = ((await obra.json()) as { id: string }).id;
  const colab = await convidar(request, 'Cleo Colab', 'colaborador');
  const gestor = await convidar(request, 'Gabi Gestora', 'gestor');
  const url = `/api/xgestao/obras/${obraId}/acessos`;

  const antes = await (await request.get(url)).json() as { rows: Array<{ membroId: string; acesso: string | null }> };
  expect(antes.rows.find((r) => r.membroId === colab.id)?.acesso).toBeNull();
  expect(antes.rows.find((r) => r.membroId === gestor.id)?.acesso).toBe('todas');

  expect((await request.put(url, { data: { membroId: colab.id, permissao: 'visualizar' } })).status()).toBe(200);
  expect((await request.put(url, { data: { membroId: colab.id, permissao: 'editar' } })).status()).toBe(200);
  const depois = await (await request.get(url)).json() as { rows: Array<{ membroId: string; acesso: string | null }> };
  expect(depois.rows.find((r) => r.membroId === colab.id)?.acesso).toBe('editar');
  // A tela Equipe enxerga o mesmo acesso.
  const equipe = await (await request.get('/api/xgestao/membros')).json() as { rows: Array<{ id: string; obras: Array<{ obraId: string; permissao: string }> }> };
  expect(equipe.rows.find((m) => m.id === colab.id)?.obras).toEqual([{ obraId, permissao: 'editar' }]);

  expect((await request.put(url, { data: { membroId: gestor.id, permissao: 'editar' } })).status()).toBe(409);
  expect((await request.put(url, { data: { membroId: colab.id, permissao: null } })).status()).toBe(200);
  expect(((await (await request.get(url)).json()) as { rows: Array<{ membroId: string; acesso: string | null }> }).rows.find((r) => r.membroId === colab.id)?.acesso).toBeNull();

  await request.delete(`/api/xgestao/membros/${colab.id}`);
  expect((await request.put(url, { data: { membroId: colab.id, permissao: 'visualizar' } })).status()).toBe(409);
  expect(((await (await request.get(url)).json()) as { rows: Array<{ membroId: string }> }).rows.some((r) => r.membroId === colab.id)).toBe(false);
  expect((await request.get('/api/xgestao/obras/nao-existe/acessos')).status()).toBe(400);

  // Só o dono gerencia: o gestor recebe 403.
  const capturados = await fetchCapturedEmails(request, gestor.email);
  const token = new URL(capturados.find((i) => i.meta?.kind === 'password-setup')?.meta?.setupUrl as string).searchParams.get('token');
  expect((await request.post('/api/auth/definir-senha-inicial', { data: { token, password: SENHA, confirmPassword: SENHA } })).status()).toBe(200);
  const ctxGestor = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
  try {
    await loginAs(ctxGestor, gestor.email, SENHA);
    expect((await ctxGestor.get(url)).status()).toBe(403);
    expect((await ctxGestor.put(url, { data: { membroId: gestor.id, permissao: 'editar' } })).status()).toBe(403);
  } finally {
    await ctxGestor.dispose();
  }
  void dono;
});
