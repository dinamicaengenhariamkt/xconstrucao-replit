import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import {
  financeiro, obraChecklistItens, obraChecklistMarcacoes, obraDiario, obraEquipe, obraEtapas,
  obraOcorrencias, obras, xgestaoEnvios, xgestaoFornecedores,
} from "@shared/db/schema";
import { novoAssinanteHomologacao } from "../helpers-xgestao-homologacao";
import { convidarMembro } from "../helpers-xgestao-membro";

/**
 * 10/12/2026 — mais de uma pessoa na mesma obra e rede que cai.
 * Tudo conferido no banco, não só na resposta.
 */

async function criarObra(ctx: APIRequestContext, nome: string): Promise<string> {
  const r = await ctx.post("/api/xgestao/obras", { data: { nome, endereco: "Rua da Sincronia, 10" } });
  expect(r.status(), await r.text()).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

async function limpar(obraId: string) {
  await db.delete(financeiro).where(eq(financeiro.obraId, obraId));
  await db.delete(obras).where(eq(obras.id, obraId));
}

test("edição ao mesmo tempo: campos diferentes se juntam, o mesmo campo avisa", async ({ request, playwright, baseURL }) => {
  test.setTimeout(240_000);
  await novoAssinanteHomologacao(request, "sincronia", { assinar: "premium" });
  const obraId = await criarObra(request, "E2E sincronia");
  const colega = await playwright.request.newContext({ baseURL });
  let fornecedorId: string | null = null;
  try {
    await convidarMembro(request, colega, "sincronia", obraId, {});

    const casos = [
      {
        nome: "etapa", tabela: obraEtapas, url: "etapas", criar: { nome: "Fundação", responsavel: "Ana" },
        a: ["nome", "Fundação rasa", "Fundação funda"], b: ["responsavel", "Bruno"],
      },
      {
        nome: "equipe", tabela: obraEquipe, url: "equipe", criar: { nome: "Carlos", papel: "Pedreiro", tipo: "equipe" },
        a: ["nome", "Carlos Souza", "Carlos Lima"], b: ["papel", "Mestre"],
      },
      {
        nome: "lançamento", tabela: financeiro, url: "financeiro",
        criar: { tipo: "saida", categoria: "material", descricao: "Cimento", valor: 100, data: "2026-12-01" },
        a: ["valor", 150.5, 170], b: ["descricao", "Cimento CP II"],
      },
      {
        nome: "ocorrência", tabela: obraOcorrencias, url: "ocorrencias",
        criar: { titulo: "Vazamento", descricao: "Laje do 2º andar", gravidade: "medio" },
        a: ["titulo", "Vazamento na laje", "Vazamento no banheiro"], b: ["gravidade", "critico"],
      },
    ] as const;

    for (const caso of casos) {
      // Criado pelo colega: ocorrência só o autor, o dono e o gestor editam.
      const r = await colega.post(`/api/obras/${obraId}/${caso.url}`, { data: caso.criar });
      expect(r.status(), `${caso.nome}: ${await r.text()}`).toBe(201);
      const { id } = (await r.json()) as { id: string };
      const url = `/api/obras/${obraId}/${caso.url}/${id}`;
      const [campo, valorDono, valorColega] = caso.a;
      const original = (caso.criar as Record<string, unknown>)[campo];
      const [campoB, valorB] = caso.b;
      const ler = async () => (await db.select().from(caso.tabela).where(eq(caso.tabela.id, id)))[0] as Record<string, unknown>;

      // Os dois abriram juntos. O dono muda um campo, o colega outro: ficam os dois.
      const dono = await request.patch(url, { data: { [campo]: valorDono, _base: { [campo]: original } } });
      expect(dono.status(), `${caso.nome}: ${await dono.text()}`).toBe(200);
      const outroCampo = await colega.patch(url, {
        data: { [campoB]: valorB, _base: { [campoB]: (caso.criar as Record<string, unknown>)[campoB] ?? null } },
      });
      expect(outroCampo.status(), `${caso.nome}: ${await outroCampo.text()}`).toBe(200);
      let linha = await ler();
      expect(String(linha[campo])).toContain(String(valorDono));
      expect(linha[campoB]).toBe(valorB);

      // O mesmo campo: 409, banco intacto, e o aviso não mostra o valor do outro.
      const mesmoCampo = await colega.patch(url, { data: { [campo]: valorColega, _base: { [campo]: original } } });
      expect(mesmoCampo.status(), `${caso.nome}: ${await mesmoCampo.text()}`).toBe(409);
      const aviso = (await mesmoCampo.json()) as { code: string; campos: string[]; message: string };
      expect(aviso.code).toBe("CONFLITO_EDICAO");
      expect(aviso.campos).toEqual([campo]);
      expect(aviso.message).not.toContain(String(valorDono));
      linha = await ler();
      expect(String(linha[campo])).toContain(String(valorDono));

      // Decidiu manter a própria versão (salvar de novo, sem base).
      const manter = await colega.patch(url, { data: { [campo]: valorColega } });
      expect(manter.status(), `${caso.nome}: ${await manter.text()}`).toBe(200);
      expect(String((await ler())[campo])).toContain(String(valorColega));
    }

    // Informações da obra.
    const obraUrl = `/api/obras/${obraId}`;
    expect((await request.patch(obraUrl, { data: { nome: "E2E sincronia nova", _base: { nome: "E2E sincronia" } } })).status()).toBe(200);
    expect((await colega.patch(obraUrl, { data: { nome: "Outro nome", _base: { nome: "E2E sincronia" } } })).status()).toBe(409);
    expect((await colega.patch(obraUrl, { data: { descricao: "Casa térrea", _base: { descricao: null } } })).status()).toBe(200);
    const [obra] = await db.select().from(obras).where(eq(obras.id, obraId));
    expect(obra.nome).toBe("E2E sincronia nova");
    expect(obra.descricao).toBe("Casa térrea");

    // Cadastro de fornecedores.
    const novo = await request.post("/api/xgestao/fornecedores", { data: { nome: "Forn E2E", telefone: "11999990000" } });
    fornecedorId = ((await novo.json()) as { row: { id: string } }).row.id;
    const fUrl = `/api/xgestao/fornecedores/${fornecedorId}`;
    expect((await request.patch(fUrl, { data: { telefone: "11888880000", _base: { telefone: "11999990000" } } })).status()).toBe(200);
    expect((await request.patch(fUrl, { data: { telefone: "11777770000", _base: { telefone: "11999990000" } } })).status()).toBe(409);
    const [forn] = await db.select().from(xgestaoFornecedores).where(eq(xgestaoFornecedores.id, fornecedorId));
    expect(forn.telefone).toBe("11888880000");

    // Disputa no mesmo instante: exatamente um ganha.
    const etapa = (await (await request.post(`/api/obras/${obraId}/etapas`, { data: { nome: "Disputa" } })).json()) as { id: string };
    const respostas = await Promise.all(["Um", "Dois", "Três", "Quatro"].map((s, i) =>
      (i % 2 ? colega : request).patch(`/api/obras/${obraId}/etapas/${etapa.id}`, { data: { nome: `Nome ${s}`, _base: { nome: "Disputa" } } })));
    expect(respostas.map((r) => r.status()).sort()).toEqual([200, 409, 409, 409]);
  } finally {
    await colega.dispose();
    if (fornecedorId) await db.delete(xgestaoFornecedores).where(eq(xgestaoFornecedores.id, fornecedorId));
    await limpar(obraId);
  }
});

test("envio repetido por queda de rede não duplica; outra pessoa com a mesma chave não lê a resposta", async ({ request, playwright, baseURL }) => {
  test.setTimeout(240_000);
  const { userId } = await novoAssinanteHomologacao(request, "envio-unico", { assinar: "premium" });
  const obraId = await criarObra(request, "E2E envio único");
  const colega = await playwright.request.newContext({ baseURL });
  try {
    await convidarMembro(request, colega, "envio", obraId, {});
    const url = `/api/obras/${obraId}/financeiro`;
    const data = { tipo: "saida", categoria: "material", descricao: "Areia E2E", valor: 80, data: "2026-12-02" };
    const linhas = () => db.select().from(financeiro).where(eq(financeiro.obraId, obraId));

    // Repetição depois de gravado: mesma resposta, uma linha.
    const chave = randomUUID();
    const primeira = await request.post(url, { data, headers: { "X-Envio-Id": chave } });
    expect(primeira.status(), await primeira.text()).toBe(201);
    const repetida = await request.post(url, { data, headers: { "X-Envio-Id": chave } });
    expect(repetida.status()).toBe(201);
    expect((await repetida.json()).id).toBe((await primeira.json()).id);
    expect(await linhas()).toHaveLength(1);

    // Toque duplo: cinco ao mesmo tempo, uma linha a mais.
    const dupla = randomUUID();
    const juntas = await Promise.all(Array.from({ length: 5 }, () => request.post(url, { data, headers: { "X-Envio-Id": dupla } })));
    for (const r of juntas) expect(r.status(), await r.text()).toBe(201);
    expect(new Set(await Promise.all(juntas.map(async (r) => (await r.json()).id))).size).toBe(1);
    expect(await linhas()).toHaveLength(2);

    // A chave é da pessoa: o colega com a mesma chave grava o dele, não recebe o do dono.
    const doColega = await colega.post(url, { data, headers: { "X-Envio-Id": chave } });
    expect(doColega.status(), await doColega.text()).toBe(201);
    expect((await doColega.json()).id).not.toBe((await primeira.json()).id);
    expect(await linhas()).toHaveLength(3);

    // Recusado não prende a chave: corrige e reenvia.
    const corrigir = randomUUID();
    expect((await request.post(url, { data: { ...data, valor: -1 }, headers: { "X-Envio-Id": corrigir } })).status()).toBe(400);
    expect((await request.post(url, { data, headers: { "X-Envio-Id": corrigir } })).status()).toBe(201);
    // Sem chave e chave malformada.
    expect((await request.post(url, { data })).status()).toBe(201);
    expect((await request.post(url, { data, headers: { "X-Envio-Id": "x'; drop" } })).status()).toBe(400);
    expect(await linhas()).toHaveLength(5);

    // Sem permissão continua sem permissão, com ou sem chave.
    const anonimo = await playwright.request.newContext({ baseURL });
    expect((await anonimo.post(url, { data, headers: { "X-Envio-Id": chave } })).status()).toBe(401);
    await anonimo.dispose();

    // Diário e obra também.
    const diario = randomUUID();
    for (let i = 0; i < 2; i += 1) {
      const r = await request.post(`/api/obras/${obraId}/diario`, { data: { texto: "Concretagem E2E" }, headers: { "X-Envio-Id": diario } });
      expect(r.status(), await r.text()).toBe(201);
    }
    expect(await db.select().from(obraDiario).where(eq(obraDiario.obraId, obraId))).toHaveLength(1);

    // Envio que morreu no meio não prende a pessoa para sempre.
    const preso = randomUUID();
    await db.insert(xgestaoEnvios).values({ userId, rota: url, chave: preso, criadoEm: new Date(Date.now() - 120_000) });
    expect((await request.post(url, { data, headers: { "X-Envio-Id": preso } })).status()).toBe(201);
  } finally {
    await colega.dispose();
    await limpar(obraId);
  }
});

test("checklist: dois marcam o mesmo item e ele fica marcado; editar não apaga nem troca marcação", async ({ request, playwright, baseURL }) => {
  test.setTimeout(240_000);
  await novoAssinanteHomologacao(request, "checklist-sinc", { assinar: "premium" });
  const obraId = await criarObra(request, "E2E checklist sincronia");
  const colega = await playwright.request.newContext({ baseURL });
  try {
    await convidarMembro(request, colega, "checklist", obraId, {});
    for (const recorrencia of ["nenhuma", "diaria"] as const) {
      const criado = await request.post(`/api/obras/${obraId}/checklists`, {
        data: { nome: `Segurança ${recorrencia}`, tipo: "seguranca", recorrencia, itens: [{ titulo: "Capacete" }, { titulo: "Luvas" }, { titulo: "Botas" }] },
      });
      expect(criado.status(), await criado.text()).toBe(201);
      const checklist = (await criado.json()) as { id: string; itens: Array<{ id: string; titulo: string }> };
      const url = `/api/obras/${obraId}/checklists/${checklist.id}`;
      const luvas = checklist.itens.find((i) => i.titulo === "Luvas")!;
      const estado = async () => {
        const r = await request.patch(url, { data: { descricao: "" } });
        expect(r.status(), await r.text()).toBe(200);
        return Object.fromEntries(((await r.json()) as { itens: Array<{ titulo: string; concluida: boolean }> }).itens.map((i) => [i.titulo, i.concluida]));
      };

      const juntas = await Promise.all([request, colega, request].map((c) => c.patch(url, { data: { marcarItem: { id: luvas.id, concluida: true } } })));
      for (const r of juntas) expect(r.status(), await r.text()).toBe(200);
      expect(await estado(), recorrencia).toEqual({ Capacete: false, Luvas: true, Botas: false });

      // O dono abriu a edição ANTES do tique (manda tudo desmarcado), tira o 1º item e acrescenta outro.
      const editar = await request.patch(url, {
        data: {
          itens: [{ titulo: "Luvas", concluida: false }, { titulo: "Botas", concluida: false }, { titulo: "Óculos", concluida: false }],
          _base: { itens: [{ titulo: "Capacete" }, { titulo: "Luvas" }, { titulo: "Botas" }] },
        },
      });
      expect(editar.status(), await editar.text()).toBe(200);
      expect(await estado(), recorrencia).toEqual({ Luvas: true, Botas: false, "Óculos": false });

      // Item que não existe mais avisa em vez de fingir que marcou.
      expect((await colega.patch(url, { data: { marcarItem: { id: luvas.id, concluida: false } } })).status()).toBe(409);
      // Colega editando a lista antiga: avisa, e a lista fica como estava.
      const velha = await colega.patch(url, {
        data: { itens: [{ titulo: "Capacete" }], _base: { itens: [{ titulo: "Capacete" }, { titulo: "Luvas" }, { titulo: "Botas" }] } },
      });
      expect(velha.status(), await velha.text()).toBe(409);
      const itens = await db.select().from(obraChecklistItens).where(eq(obraChecklistItens.checklistId, checklist.id)).orderBy(asc(obraChecklistItens.ordem));
      expect(itens.map((i) => i.titulo)).toEqual(["Luvas", "Botas", "Óculos"]);

      // Desmarcar também é estado, não inversão.
      for (let i = 0; i < 2; i += 1) {
        expect((await colega.patch(url, { data: { marcarItem: { id: itens[0].id, concluida: false } } })).status()).toBe(200);
      }
      expect((await estado()).Luvas).toBe(false);
      if (recorrencia === "diaria") {
        expect(await db.select().from(obraChecklistMarcacoes).where(and(eq(obraChecklistMarcacoes.checklistId, checklist.id)))).toHaveLength(0);
      }
    }
  } finally {
    await colega.dispose();
    await limpar(obraId);
  }
});
