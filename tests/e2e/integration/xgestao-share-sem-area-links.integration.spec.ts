import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { obras, obraShareLinks } from "@shared/db/schema";
import { fetchCapturedEmails, loginAs, uniqueEmail } from "../helpers";
import { novoAssinanteHomologacao } from "../helpers-xgestao-homologacao";

/**
 * Link público da obra para quem NÃO tem a área "links".
 *
 * Gap da auditoria de 09/12: nenhum teste restringia a área `links`. Um membro
 * com edição na obra, mas sem essa área, não pode ver, criar, renomear nem
 * revogar o link público (senão expõe a obra ao cliente sem o dono saber).
 * Com a área liberada, o mesmo membro consegue. O banco é conferido nos dois.
 */

const SENHA = "Xconstr@E2E2026!";

test("membro sem a área links não gerencia o link público; com a área, gerencia", async ({ request, playwright }, testInfo) => {
  await novoAssinanteHomologacao(request, "share-sem-links", { assinar: "premium" });
  const criada = await request.post("/api/xgestao/obras", {
    data: { nome: "E2E link sem área", endereco: "Rua dos Links, 10" },
  });
  expect(criada.status(), await criada.text()).toBe(201);
  const obraId = ((await criada.json()) as { id: string }).id;

  const emailMembro = uniqueEmail("xg-share-sem-links");
  const convite = await request.post("/api/xgestao/membros", {
    data: { nome: "Membro sem links", email: emailMembro, papel: "colaborador", obras: [{ obraId, permissao: "editar" }] },
  });
  expect(convite.status(), await convite.text()).toBe(201);
  const membroId = ((await convite.json()) as { row: { id: string } }).row.id;

  const membro = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL as string });
  try {
    // Restringe: tudo menos "links".
    const restringir = await request.patch(`/api/xgestao/membros/${membroId}`, {
      data: {
        papel: "colaborador",
        obras: [{ obraId, permissao: "editar" }],
        areasPermitidas: ["cronograma", "diario", "ocorrencias", "equipe"],
        categoriasFinanceiroPermitidas: null,
      },
    });
    expect(restringir.status(), await restringir.text()).toBe(200);

    const setupUrl = (await fetchCapturedEmails(request, emailMembro))
      .find((item) => item.meta?.kind === "password-setup")?.meta?.setupUrl as string;
    const token = new URL(setupUrl).searchParams.get("token");
    const setup = await request.post("/api/auth/definir-senha-inicial", {
      data: { token, password: SENHA, confirmPassword: SENHA },
    });
    expect(setup.status(), await setup.text()).toBe(200);
    await loginAs(membro, emailMembro, SENHA);

    // O dono cria um link para existir o que revogar/renomear.
    const linkDono = await request.post(`/api/xgestao/obras/${obraId}/share`, { data: {} });
    expect(linkDono.status(), await linkDono.text()).toBe(201);
    const linkId = ((await linkDono.json()) as { share: { id: string } }).share.id;

    // Sem a área: nada passa, e o banco não muda.
    expect((await membro.get(`/api/xgestao/obras/${obraId}/share`)).status()).toBe(404);
    expect((await membro.post(`/api/xgestao/obras/${obraId}/share`, { data: {} })).status()).toBe(404);
    expect((await membro.patch(`/api/xgestao/obras/${obraId}/share/${linkId}`, { data: { nome: "Vazou" } })).status()).toBe(404);
    expect((await membro.delete(`/api/xgestao/obras/${obraId}/share/${linkId}`)).status()).toBe(404);
    const links = await db.select().from(obraShareLinks).where(eq(obraShareLinks.obraId, obraId));
    expect(links).toHaveLength(1);
    expect(links[0].nome).toBe("Cliente");
    expect(links[0].ativo).toBe(true);

    // Com a área liberada, o mesmo membro gerencia.
    const liberar = await request.patch(`/api/xgestao/membros/${membroId}`, {
      data: {
        papel: "colaborador",
        obras: [{ obraId, permissao: "editar" }],
        areasPermitidas: ["cronograma", "diario", "ocorrencias", "equipe", "links"],
        categoriasFinanceiroPermitidas: null,
      },
    });
    expect(liberar.status(), await liberar.text()).toBe(200);
    expect((await membro.get(`/api/xgestao/obras/${obraId}/share`)).status()).toBe(200);
    const criadoPeloMembro = await membro.post(`/api/xgestao/obras/${obraId}/share`, { data: { nome: "Arquiteto" } });
    expect(criadoPeloMembro.status(), await criadoPeloMembro.text()).toBe(201);
    expect(await db.select().from(obraShareLinks).where(eq(obraShareLinks.obraId, obraId))).toHaveLength(2);
  } finally {
    await membro.dispose();
    await request.delete(`/api/xgestao/membros/${membroId}`);
    await db.delete(obras).where(eq(obras.id, obraId));
  }
});
