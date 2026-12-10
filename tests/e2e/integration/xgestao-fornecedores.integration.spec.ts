import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { eq, inArray } from "drizzle-orm";
import { db } from "@shared/db/db";
import { obraEquipe, obraEtapas, obras, xgestaoFornecedores } from "@shared/db/schema";
import { fetchCapturedEmails, loginAs, uniqueEmail } from "../helpers";
import { novoAssinanteHomologacao } from "../helpers-xgestao-homologacao";

/**
 * Ajustes 09/12/2026 — itens 4 e 5:
 * - cadastro de fornecedores da empresa (`/api/xgestao/fornecedores`);
 * - empresa do prestador e "salvar no cadastro" na equipe da obra;
 * - serviço terceirizado na etapa (fornecedor + proposta) e o previsto.
 *
 * Segurança conferida no banco: outra empresa não lê, não altera e não usa o
 * cadastro (404/400, sem mudança); colaborador sem a área financeiro não vê nem
 * grava o valor da proposta; o fornecedor da etapa tem de ser desta obra.
 */

const SENHA = "Xconstr@E2E2026!";
const CNPJ = "11.222.333/0001-81";
const CNPJ_DIGITOS = "11222333000181";

async function criarObra(ctx: APIRequestContext, nome: string): Promise<string> {
  const res = await ctx.post("/api/xgestao/obras", { data: { nome, endereco: "Rua dos Fornecedores, 40" } });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

test("cadastro de fornecedores: CRUD do dono, isolamento entre empresas e permissões", async ({ request, playwright }, testInfo) => {
  test.setTimeout(240_000);
  await novoAssinanteHomologacao(request, "fornecedores-a", { assinar: "premium" });
  const obraA1 = await criarObra(request, "E2E fornecedores A1");
  const obraA2 = await criarObra(request, "E2E fornecedores A2");

  const outra = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL as string });
  const colaborador = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL as string });
  let obraB: string | null = null;
  let membroColaboradorId: string | null = null;
  const fornecedoresCriados: string[] = [];
  try {
    // ── Dono cria, valida documento e recusa duplicado ────────────────────
    const invalido = await request.post("/api/xgestao/fornecedores", {
      data: { nome: "CNPJ errado", documento: "11.222.333/0001-00" },
    });
    expect(invalido.status()).toBe(400);
    expect((await invalido.json()).message).toMatch(/CNPJ ou CPF inválido/);

    const criado = await request.post("/api/xgestao/fornecedores", {
      data: { nome: "Jefferson", empresa: "JS Elétrica Ltda", documento: CNPJ, servico: "Elétrica", pixChave: "pix-jefferson", email: "JS@Teste.com" },
    });
    expect(criado.status(), await criado.text()).toBe(201);
    const fornecedor = ((await criado.json()) as { row: { id: string; documento: string; email: string; pixChave: string } }).row;
    fornecedoresCriados.push(fornecedor.id);
    expect(fornecedor.documento).toBe(CNPJ_DIGITOS);
    expect(fornecedor.email).toBe("js@teste.com");
    expect(fornecedor.pixChave).toBe("pix-jefferson");

    const duplicado = await request.post("/api/xgestao/fornecedores", { data: { nome: "Outro", documento: CNPJ_DIGITOS } });
    expect(duplicado.status()).toBe(409);

    const editado = await request.patch(`/api/xgestao/fornecedores/${fornecedor.id}`, { data: { servico: "Elétrica e iluminação" } });
    expect(editado.status(), await editado.text()).toBe(200);
    const [noBanco] = await db.select().from(xgestaoFornecedores).where(eq(xgestaoFornecedores.id, fornecedor.id));
    expect(noBanco.servico).toBe("Elétrica e iluminação");
    expect(noBanco.documento).toBe(CNPJ_DIGITOS);

    const lista = await request.get("/api/xgestao/fornecedores");
    expect(lista.status()).toBe(200);
    const listaJson = (await lista.json()) as { rows: Array<{ id: string; pixChave?: string }>; podeGerenciar: boolean };
    expect(listaJson.podeGerenciar).toBe(true);
    expect(listaJson.rows.find((r) => r.id === fornecedor.id)?.pixChave).toBe("pix-jefferson");

    // CNPJ inválido nem chega na Receita.
    expect((await request.get("/api/xgestao/fornecedores/cnpj/123")).status()).toBe(400);

    // ── Outra empresa: não vê, não altera, não usa ───────────────────────
    await novoAssinanteHomologacao(outra, "fornecedores-b", { assinar: "premium" });
    obraB = await criarObra(outra, "E2E fornecedores B");
    const listaB = (await (await outra.get("/api/xgestao/fornecedores")).json()) as { rows: Array<{ id: string }> };
    expect(listaB.rows.some((r) => r.id === fornecedor.id)).toBe(false);
    expect((await outra.patch(`/api/xgestao/fornecedores/${fornecedor.id}`, { data: { nome: "Roubado" } })).status()).toBe(404);
    expect((await outra.delete(`/api/xgestao/fornecedores/${fornecedor.id}`)).status()).toBe(404);
    const usarAlheio = await outra.post(`/api/obras/${obraB}/equipe`, {
      data: { nome: "Jefferson", fornecedorCatalogoId: fornecedor.id },
    });
    expect(usarAlheio.status()).toBe(400);
    expect(await db.select().from(obraEquipe).where(eq(obraEquipe.obraId, obraB))).toHaveLength(0);
    const [intacto] = await db.select().from(xgestaoFornecedores).where(eq(xgestaoFornecedores.id, fornecedor.id));
    expect(intacto.nome).toBe("Jefferson");

    // ── Equipe da obra: usa o cadastro e salva gente nova nele ───────────
    const docRuim = await request.post(`/api/obras/${obraA1}/equipe`, { data: { nome: "Doc ruim", documento: "123" } });
    expect(docRuim.status()).toBe(400);

    const doCadastro = await request.post(`/api/obras/${obraA1}/equipe`, {
      data: { nome: "Jefferson", papel: "Elétrica", tipo: "equipe", empresa: "JS Elétrica Ltda", documento: CNPJ, fornecedorCatalogoId: fornecedor.id },
    });
    expect(doCadastro.status(), await doCadastro.text()).toBe(201);
    const membroJefferson = (await doCadastro.json()) as { id: string; fornecedorCatalogoId: string; documento: string };
    expect(membroJefferson.fornecedorCatalogoId).toBe(fornecedor.id);
    expect(membroJefferson.documento).toBe(CNPJ_DIGITOS);

    const novo = await request.post(`/api/obras/${obraA1}/equipe`, {
      data: { nome: "Marcos Hidráulica", papel: "Hidráulica", tipo: "equipe", documento: "529.982.247-25", salvarNoCadastro: true },
    });
    expect(novo.status(), await novo.text()).toBe(201);
    const membroMarcos = (await novo.json()) as { id: string; fornecedorCatalogoId: string | null };
    expect(membroMarcos.fornecedorCatalogoId).toBeTruthy();
    fornecedoresCriados.push(membroMarcos.fornecedorCatalogoId!);
    const [fichaMarcos] = await db.select().from(xgestaoFornecedores)
      .where(eq(xgestaoFornecedores.id, membroMarcos.fornecedorCatalogoId!));
    expect(fichaMarcos.nome).toBe("Marcos Hidráulica");
    expect(fichaMarcos.servico).toBe("Hidráulica");
    expect(fichaMarcos.documento).toBe("52998224725");

    // Mesmo documento de novo em outra obra: reaproveita a ficha, não duplica.
    const deNovo = await request.post(`/api/obras/${obraA2}/equipe`, {
      data: { nome: "Marcos", papel: "Hidráulica", documento: "52998224725", salvarNoCadastro: true },
    });
    expect(deNovo.status(), await deNovo.text()).toBe(201);
    expect(((await deNovo.json()) as { fornecedorCatalogoId: string }).fornecedorCatalogoId).toBe(membroMarcos.fornecedorCatalogoId);

    // ── Etapa: fornecedor da obra, proposta e previsto ───────────────────
    const etapa = await request.post(`/api/obras/${obraA1}/etapas`, { data: { nome: "Instalação elétrica" } });
    expect(etapa.status(), await etapa.text()).toBe(201);
    const etapaId = ((await etapa.json()) as { id: string }).id;

    const membroOutraObra = ((await deNovo.json()) as { id: string }).id;
    const deOutraObra = await request.patch(`/api/obras/${obraA1}/etapas/${etapaId}`, { data: { fornecedorId: membroOutraObra } });
    expect(deOutraObra.status()).toBe(400);
    const semFornecedor = await request.patch(`/api/obras/${obraA1}/etapas/${etapaId}`, { data: { propostaValor: 100 } });
    expect(semFornecedor.status()).toBe(400);
    const linkPerigoso = await request.patch(`/api/obras/${obraA1}/etapas/${etapaId}`, {
      data: { fornecedorId: membroJefferson.id, propostaLinkUrl: "javascript:alert(1)" },
    });
    expect(linkPerigoso.status()).toBe(400);

    const comProposta = await request.patch(`/api/obras/${obraA1}/etapas/${etapaId}`, {
      data: { fornecedorId: membroJefferson.id, propostaValor: 8500.5, propostaLinkUrl: "https://drive.example.com/proposta.pdf" },
    });
    expect(comProposta.status(), await comProposta.text()).toBe(200);
    const [etapaBanco] = await db.select().from(obraEtapas).where(eq(obraEtapas.id, etapaId));
    expect(etapaBanco.fornecedorId).toBe(membroJefferson.id);
    expect(Number(etapaBanco.propostaValor)).toBe(8500.5);

    const etapasDono = (await (await request.get(`/api/obras/${obraA1}/etapas`)).json()) as { rows: Array<Record<string, unknown>> };
    const vistaDono = etapasDono.rows.find((r) => r.id === etapaId)!;
    expect(vistaDono.fornecedorNome).toBe("Jefferson");
    expect(vistaDono.propostaUrl).toBe("https://drive.example.com/proposta.pdf");

    const detalhe = (await (await request.get(`/api/empreiteiro/minhas-obras/${obraA1}`)).json()) as { financeiro: { custoPrevistoEquipe: number } };
    expect(detalhe.financeiro.custoPrevistoEquipe).toBe(8500.5);

    // Link público do cliente não leva fornecedor nem proposta: a projeção
    // seleciona coluna a coluna (mesmo método de xgestao-obra-publica.spec).
    const projecao = readFileSync(join(process.cwd(), "features/xgestao/obra-publica/server/projection.ts"), "utf8");
    expect(projecao).not.toMatch(/fornecedorId|propostaValor|propostaFileId|propostaLinkUrl|xgestaoFornecedores/);

    // ── Colaborador sem a área financeiro ────────────────────────────────
    const emailColab = uniqueEmail("xg-fornecedor-colab");
    const convite = await request.post("/api/xgestao/membros", {
      data: {
        nome: "Colab sem financeiro", email: emailColab, papel: "colaborador",
        obras: [{ obraId: obraA1, permissao: "editar" }],
        areasPermitidas: ["cronograma", "diario", "ocorrencias", "equipe"],
        categoriasFinanceiroPermitidas: null,
      },
    });
    expect(convite.status(), await convite.text()).toBe(201);
    membroColaboradorId = ((await convite.json()) as { row: { id: string } }).row.id;
    const setupUrl = (await fetchCapturedEmails(request, emailColab))
      .find((item) => item.meta?.kind === "password-setup")?.meta?.setupUrl as string;
    const setup = await request.post("/api/auth/definir-senha-inicial", {
      data: { token: new URL(setupUrl).searchParams.get("token"), password: SENHA, confirmPassword: SENHA },
    });
    expect(setup.status(), await setup.text()).toBe(200);
    await loginAs(colaborador, emailColab, SENHA);

    const listaColab = (await (await colaborador.get("/api/xgestao/fornecedores")).json()) as { rows: Array<Record<string, unknown>>; podeGerenciar: boolean };
    expect(listaColab.podeGerenciar).toBe(false);
    expect(listaColab.rows.find((r) => r.id === fornecedor.id)).not.toHaveProperty("pixChave");
    expect((await colaborador.post("/api/xgestao/fornecedores", { data: { nome: "Tentativa" } })).status()).toBe(403);
    expect((await colaborador.patch(`/api/xgestao/fornecedores/${fornecedor.id}`, { data: { nome: "X" } })).status()).toBe(403);

    const etapasColab = (await (await colaborador.get(`/api/obras/${obraA1}/etapas`)).json()) as { rows: Array<Record<string, unknown>> };
    const vistaColab = etapasColab.rows.find((r) => r.id === etapaId)!;
    expect(vistaColab.fornecedorNome).toBe("Jefferson");
    for (const campo of ["propostaValor", "propostaLinkUrl", "propostaFileId", "propostaUrl"]) {
      expect(vistaColab).not.toHaveProperty(campo);
    }
    const colabMexeValor = await colaborador.patch(`/api/obras/${obraA1}/etapas/${etapaId}`, { data: { propostaValor: 1 } });
    expect(colabMexeValor.status()).toBe(403);
    // Trocar só o fornecedor (cronograma) pode; a proposta continua lá.
    const colabTroca = await colaborador.patch(`/api/obras/${obraA1}/etapas/${etapaId}`, { data: { fornecedorId: membroMarcos.id } });
    expect(colabTroca.status(), await colabTroca.text()).toBe(200);
    expect(await colabTroca.json()).not.toHaveProperty("propostaValor");
    const [aposColab] = await db.select().from(obraEtapas).where(eq(obraEtapas.id, etapaId));
    expect(aposColab.fornecedorId).toBe(membroMarcos.id);
    expect(Number(aposColab.propostaValor)).toBe(8500.5);

    // ── Excluir do cadastro não tira ninguém da obra ─────────────────────
    expect((await request.delete(`/api/xgestao/fornecedores/${fornecedor.id}`)).status()).toBe(200);
    fornecedoresCriados.splice(fornecedoresCriados.indexOf(fornecedor.id), 1);
    const [jeffersonDepois] = await db.select().from(obraEquipe).where(eq(obraEquipe.id, membroJefferson.id));
    expect(jeffersonDepois.nome).toBe("Jefferson");
    expect(jeffersonDepois.fornecedorCatalogoId).toBeNull();
  } finally {
    await outra.dispose();
    await colaborador.dispose();
    if (membroColaboradorId) await request.delete(`/api/xgestao/membros/${membroColaboradorId}`);
    await db.delete(obras).where(inArray(obras.id, [obraA1, obraA2, ...(obraB ? [obraB] : [])]));
    if (fornecedoresCriados.length) await db.delete(xgestaoFornecedores).where(inArray(xgestaoFornecedores.id, fornecedoresCriados));
  }
});
