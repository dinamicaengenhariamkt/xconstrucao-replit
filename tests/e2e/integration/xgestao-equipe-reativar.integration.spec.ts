import { expect, test, type APIRequestContext } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { users } from '@shared/db/schema';
import { fetchCapturedEmails, uniqueEmail } from '../helpers';
import { novoAssinanteHomologacao } from '../helpers-xgestao-homologacao';

/** XG58 (30/12/2026) — desativar, reativar, editar a pessoa e não duplicar convite. */
const SENHA = 'Obra#Forte2026';

async function convidar(request: APIRequestContext, nome: string, papel: 'gestor' | 'colaborador' = 'colaborador') {
  const email = uniqueEmail('xg58');
  const r = await request.post('/api/xgestao/membros', { data: { nome, email, papel, obras: [] } });
  expect(r.status(), await r.text()).toBe(201);
  const { row } = await r.json() as { row: { id: string } };
  return { id: row.id, email };
}

async function aceitar(request: APIRequestContext, email: string) {
  const capturados = await fetchCapturedEmails(request, email);
  const url = capturados.find((item) => item.meta?.kind === 'password-setup')?.meta?.setupUrl as string;
  const token = new URL(url).searchParams.get('token');
  const r = await request.post('/api/auth/definir-senha-inicial', { data: { token, password: SENHA, confirmPassword: SENHA } });
  expect(r.status(), await r.text()).toBe(200);
}

async function membro(request: APIRequestContext, id: string) {
  const lista = await (await request.get('/api/xgestao/membros')).json() as {
    rows: Array<{ id: string; nome: string; email: string; telefone: string | null; status: string }>;
    usoEquipe: { utilizadas: number; limite: number | null };
  };
  return { row: lista.rows.find((m) => m.id === id)!, uso: lista.usoEquipe };
}

const patch = (request: APIRequestContext, id: string, extra: Record<string, unknown>) =>
  request.patch(`/api/xgestao/membros/${id}`, { data: { papel: 'colaborador', obras: [], ...extra } });

test('XG58 desativar libera a vaga e reativar devolve o acesso (ativo ou convite)', async ({ request }) => {
  await novoAssinanteHomologacao(request, 'xg58-reativar', { assinar: 'basic_plus' });
  const ana = await convidar(request, 'Ana Ativa');
  await aceitar(request, ana.email);
  const caio = await convidar(request, 'Caio Convite');

  const antes = (await membro(request, ana.id)).uso.utilizadas;
  expect((await request.delete(`/api/xgestao/membros/${ana.id}`)).status()).toBe(200);
  expect((await request.delete(`/api/xgestao/membros/${caio.id}`)).status()).toBe(200);
  const depois = await membro(request, ana.id);
  expect(depois.row.status).toBe('revogado');
  expect(depois.uso.utilizadas).toBe(antes - 2);

  const r1 = await request.post(`/api/xgestao/membros/${ana.id}`, { data: { acao: 'reativar' } });
  expect(r1.status(), await r1.text()).toBe(200);
  expect((await r1.json()).row.status).toBe('ativo');
  const r2 = await request.post(`/api/xgestao/membros/${caio.id}`, { data: { acao: 'reativar' } });
  expect((await r2.json()).row.status).toBe('convidado');
  expect((await membro(request, ana.id)).uso.utilizadas).toBe(antes);

  // De novo: já tem acesso.
  expect((await request.post(`/api/xgestao/membros/${ana.id}`, { data: { acao: 'reativar' } })).status()).toBe(409);
  expect((await request.post(`/api/xgestao/membros/${ana.id}`, { data: { acao: 'outra' } })).status()).toBe(400);
});

test('XG58 reativar recusa quando a equipe está cheia', async ({ request }) => {
  await novoAssinanteHomologacao(request, 'xg58-cheia', { assinar: 'basic' });
  const primeira = await convidar(request, 'Primeira Pessoa');
  expect((await request.delete(`/api/xgestao/membros/${primeira.id}`)).status()).toBe(200);
  await convidar(request, 'Segunda Pessoa'); // ocupa a única vaga do Basic
  const r = await request.post(`/api/xgestao/membros/${primeira.id}`, { data: { acao: 'reativar' } });
  expect(r.status()).toBe(409);
  expect((await r.json()).message).toContain('Não há vaga livre');
});

test('XG58 convidar e-mail que já está na equipe avisa com o código e a situação', async ({ request }) => {
  await novoAssinanteHomologacao(request, 'xg58-dup', { assinar: 'basic_plus' });
  const bia = await convidar(request, 'Bia Duplicada');
  const pendente = await request.post('/api/xgestao/membros', { data: { nome: 'Bia', email: bia.email.toUpperCase(), papel: 'colaborador', obras: [] } });
  expect(pendente.status()).toBe(409);
  expect(await pendente.json()).toMatchObject({ code: 'MEMBRO_EXISTENTE', membroId: bia.id, statusMembro: 'convidado' });

  await request.delete(`/api/xgestao/membros/${bia.id}`);
  const desativada = await request.post('/api/xgestao/membros', { data: { nome: 'Bia', email: bia.email, papel: 'colaborador', obras: [] } });
  expect(desativada.status()).toBe(409);
  const corpo = await desativada.json();
  expect(corpo).toMatchObject({ code: 'MEMBRO_EXISTENTE', statusMembro: 'revogado' });
  expect(corpo.message).toContain('Reativar');
});

test('XG58 editar: nome e celular sempre; e-mail só com convite pendente, com convite novo', async ({ request }) => {
  await novoAssinanteHomologacao(request, 'xg58-editar', { assinar: 'basic_plus' });
  const duda = await convidar(request, 'Duda Pendente');
  const novoEmail = uniqueEmail('xg58-novo');
  const r = await patch(request, duda.id, { nome: 'Duda Corrigida', email: novoEmail, telefone: '(11) 98765-4321' });
  expect(r.status(), await r.text()).toBe(200);
  const editada = (await membro(request, duda.id)).row;
  expect(editada).toMatchObject({ nome: 'Duda Corrigida', email: novoEmail });
  expect(editada.telefone).toContain('11987654321');
  // O convite novo vai para o e-mail certo e o link antigo deixa de valer.
  const capturados = await fetchCapturedEmails(request, novoEmail);
  expect(capturados.some((item) => item.meta?.kind === 'password-setup')).toBe(true);
  await aceitar(request, novoEmail);

  // Já criou a senha: o e-mail é o login dela.
  const bloqueado = await patch(request, duda.id, { email: uniqueEmail('xg58-outro') });
  expect(bloqueado.status()).toBe(409);
  expect((await bloqueado.json()).message).toContain('login');
  const soNome = await patch(request, duda.id, { nome: 'Duda Final', email: novoEmail });
  expect(soNome.status(), await soNome.text()).toBe(200);
  const [u] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.email, novoEmail));
  expect(u.name).toBe('Duda Final');

  // E-mail de outra conta não entra; celular inválido também não.
  const outra = await convidar(request, 'Outra Conta');
  expect((await patch(request, (await convidar(request, 'Eva')).id, { email: outra.email })).status()).toBe(409);
  expect((await patch(request, outra.id, { telefone: '123' })).status()).toBe(400);
});
