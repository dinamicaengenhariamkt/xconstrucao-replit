import { expect, test, type APIRequestContext } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { financeiro, obraAnexos, obraFotos, obraOcorrencias, obras } from "@shared/db/schema";
import { novoAssinanteHomologacao } from "../helpers-xgestao-homologacao";
import { convidarMembro } from "../helpers-xgestao-membro";

/**
 * Lacunas 4, 5, 7 e 8 da auditoria de 09/12: membro sem a área não lê nem mexe
 * em ocorrências, documentos e fotos; quem só tem mão de obra não toca em outra
 * categoria. Cada recusa é conferida no banco.
 */

async function arquivo(ctx: APIRequestContext, email: string, kind: string, nome: string, mime: string) {
  const r = await ctx.post("/api/test/file-setup", { data: { email, kind, originalName: nome, mime } });
  expect(r.status(), await r.text()).toBe(200);
  return ((await r.json()) as { fileId: string }).fileId;
}

test("ocorrências, documentos e fotos: sem a área não lê nem grava", async ({ request, playwright, baseURL }) => {
  test.setTimeout(240_000);
  const { email } = await novoAssinanteHomologacao(request, "areas", { assinar: "premium" });
  const criada = await request.post("/api/xgestao/obras", { data: { nome: "E2E áreas", endereco: "Rua das Áreas, 1" } });
  expect(criada.status(), await criada.text()).toBe(201);
  const obraId = ((await criada.json()) as { id: string }).id;
  const base = `/api/obras/${obraId}`;
  const semAreas = await playwright.request.newContext({ baseURL });
  const comAreas = await playwright.request.newContext({ baseURL });
  const soVe = await playwright.request.newContext({ baseURL });
  try {
    const ocorrencia = await request.post(`${base}/ocorrencias`, { data: { titulo: "Infiltração sigilosa", descricao: "Parede da sala", gravidade: "critico" } });
    expect(ocorrencia.status(), await ocorrencia.text()).toBe(201);
    const ocorrenciaId = ((await ocorrencia.json()) as { id: string }).id;
    const link = await request.post(`${base}/anexos`, { data: { linkUrl: "https://example.com/planta-sigilosa", titulo: "Planta sigilosa", tipo: "outros" } });
    expect(link.status(), await link.text()).toBe(201);
    const anexoId = ((await link.json()) as { id: string }).id;
    const foto = await request.post(`${base}/fotos`, { data: { fileId: await arquivo(request, email, "obra_foto", "interna.jpg", "image/jpeg"), enviadaAoContratante: false } });
    expect(foto.status(), await foto.text()).toBe(201);
    const fotoId = ((await foto.json()) as { id: string }).id;

    await convidarMembro(request, semAreas, "sem-areas", obraId, { areasPermitidas: ["cronograma"] });
    await convidarMembro(request, comAreas, "com-areas", obraId, { areasPermitidas: ["ocorrencias", "equipe", "diario"] });
    await convidarMembro(request, soVe, "so-ve", obraId, { permissao: "visualizar", areasPermitidas: ["ocorrencias", "equipe", "diario"] });

    const tentarTudo = async (ctx: APIRequestContext, quem: string) => {
      const recusas: Array<[string, Promise<{ status(): number }>]> = [
        ["POST ocorrência", ctx.post(`${base}/ocorrencias`, { data: { titulo: "Invasora", descricao: "Não devia" } })],
        ["PATCH ocorrência", ctx.patch(`${base}/ocorrencias/${ocorrenciaId}`, { data: { titulo: "Alterada" } })],
        ["resolver", ctx.post(`${base}/ocorrencias/${ocorrenciaId}/resolver`, { data: {} })],
        ["reabrir", ctx.post(`${base}/ocorrencias/${ocorrenciaId}/reabrir`)],
        ["DELETE ocorrência", ctx.delete(`${base}/ocorrencias/${ocorrenciaId}`)],
        ["POST anexo", ctx.post(`${base}/anexos`, { data: { linkUrl: "https://example.com/x", titulo: "Invasor", tipo: "outros" } })],
        ["DELETE anexo", ctx.delete(`${base}/anexos/${anexoId}`)],
        ["PATCH foto", ctx.patch(`${base}/fotos/${fotoId}`, { data: { enviadaAoContratante: true } })],
        ["DELETE foto", ctx.delete(`${base}/fotos/${fotoId}`)],
      ];
      for (const [acao, r] of recusas) expect([403, 404], `${quem}: ${acao}`).toContain((await r).status());
      const [o] = await db.select().from(obraOcorrencias).where(eq(obraOcorrencias.obraId, obraId));
      expect(o).toMatchObject({ titulo: "Infiltração sigilosa", status: "aberta" });
      expect(await db.select().from(obraOcorrencias).where(eq(obraOcorrencias.obraId, obraId))).toHaveLength(1);
      expect(await db.select().from(obraAnexos).where(eq(obraAnexos.obraId, obraId))).toHaveLength(1);
      const [f] = await db.select().from(obraFotos).where(eq(obraFotos.id, fotoId));
      expect(f.enviadaAoContratante).toBe(false);
    };

    // Sem a área: nem lista, nem pelo detalhe da obra.
    for (const aba of ["ocorrencias", "anexos", "fotos"]) {
      expect([403, 404], `GET ${aba}`).toContain((await semAreas.get(`${base}/${aba}`)).status());
    }
    const detalhe = await semAreas.get(`/api/empreiteiro/minhas-obras/${obraId}`);
    expect(detalhe.status(), await detalhe.text()).toBe(200);
    const texto = await detalhe.text();
    expect(texto).not.toContain("Infiltração sigilosa");
    expect(texto).not.toContain("planta-sigilosa");
    expect(texto).not.toContain("Planta sigilosa");
    await tentarTudo(semAreas, "sem área");

    // Só visualizar: lê, mas não grava.
    expect((await soVe.get(`${base}/ocorrencias`)).status()).toBe(200);
    await tentarTudo(soVe, "só visualizar");

    // Com a área: lê e grava o que é dela.
    expect(await (await comAreas.get(`${base}/ocorrencias`)).text()).toContain("Infiltração sigilosa");
    expect(await (await comAreas.get(`${base}/anexos`)).text()).toContain("planta-sigilosa");
    const propria = await comAreas.post(`${base}/ocorrencias`, { data: { titulo: "Do colaborador", descricao: "Registro dele" } });
    expect(propria.status(), await propria.text()).toBe(201);
    expect((await comAreas.post(`${base}/ocorrencias/${((await propria.json()) as { id: string }).id}/resolver`, { data: {} })).status()).toBe(200);
    // Editar a ocorrência do dono é do autor, do dono ou do gestor.
    expect((await comAreas.patch(`${base}/ocorrencias/${ocorrenciaId}`, { data: { titulo: "Alterada" } })).status()).toBe(403);
    expect((await comAreas.patch(`${base}/fotos/${fotoId}`, { data: { enviadaAoContratante: true } })).status()).toBe(200);
    const [publicada] = await db.select().from(obraFotos).where(eq(obraFotos.id, fotoId));
    expect(publicada.enviadaAoContratante).toBe(true);
  } finally {
    await Promise.all([semAreas.dispose(), comAreas.dispose(), soVe.dispose()]);
    await db.delete(obras).where(eq(obras.id, obraId));
  }
});

test("foto marcada como interna não chega ao link público do cliente", async ({ request, playwright, baseURL }) => {
  const { email } = await novoAssinanteHomologacao(request, "foto-interna", { assinar: "premium" });
  const criada = await request.post("/api/xgestao/obras", { data: { nome: "E2E foto interna", endereco: "Rua da Foto, 2" } });
  const obraId = ((await criada.json()) as { id: string }).id;
  const visitante = await playwright.request.newContext({ baseURL });
  try {
    const ids: string[] = [];
    for (const [tag, enviada] of [["etiqueta-publica-e2e", true], ["etiqueta-interna-e2e", false]] as const) {
      const r = await request.post(`/api/obras/${obraId}/fotos`, {
        data: { fileId: await arquivo(request, email, "obra_foto", `${tag}.jpg`, "image/jpeg"), tag, enviadaAoContratante: enviada },
      });
      expect(r.status(), await r.text()).toBe(201);
      ids.push(((await r.json()) as { id: string }).id);
    }
    const share = await request.post(`/api/xgestao/obras/${obraId}/share`, { data: {} });
    expect(share.status(), await share.text()).toBe(201);
    const { path } = ((await share.json()) as { share: { path: string } }).share;
    const pagina = async () => {
      const r = await visitante.get(path);
      expect(r.status()).toBe(200);
      return r.text();
    };
    let html = await pagina();
    expect(html).toContain("etiqueta-publica-e2e");
    expect(html).not.toContain("etiqueta-interna-e2e");
    expect(html).not.toContain(ids[1]);

    // Desmarcar a pública tira do link na hora.
    expect((await request.patch(`/api/obras/${obraId}/fotos/${ids[0]}`, { data: { enviadaAoContratante: false } })).status()).toBe(200);
    html = await pagina();
    expect(html).not.toContain("etiqueta-publica-e2e");
  } finally {
    await visitante.dispose();
    await db.delete(obras).where(eq(obras.id, obraId));
  }
});

test("quem só tem mão de obra não vê, edita nem apaga lançamento de outra categoria", async ({ request, playwright, baseURL }) => {
  await novoAssinanteHomologacao(request, "so-mao-obra", { assinar: "premium" });
  const criada = await request.post("/api/xgestao/obras", { data: { nome: "E2E mão de obra", endereco: "Rua do Caixa, 3" } });
  const obraId = ((await criada.json()) as { id: string }).id;
  const url = `/api/obras/${obraId}/financeiro`;
  const membro = await playwright.request.newContext({ baseURL });
  try {
    const lancar = async (data: Record<string, unknown>) => {
      const r = await request.post(url, { data: { descricao: "Lançamento E2E", valor: 500, data: "2026-12-03", ...data } });
      expect(r.status(), await r.text()).toBe(201);
      return ((await r.json()) as { id: string }).id;
    };
    const material = await lancar({ tipo: "saida", categoria: "material", descricao: "Material sigiloso" });
    const entrada = await lancar({ tipo: "entrada", descricao: "Entrada sigilosa" });
    const maoDeObra = await lancar({ tipo: "saida", categoria: "mao_de_obra", descricao: "Diária pedreiro" });
    await convidarMembro(request, membro, "mao-obra", obraId, { categoriasFinanceiroPermitidas: ["mao_de_obra"] });

    const lista = await (await membro.get(url)).text();
    expect(lista).toContain("Diária pedreiro");
    expect(lista).not.toMatch(/sigilos/);

    for (const id of [material, entrada]) {
      expect((await membro.patch(`${url}/${id}`, { data: { valor: 1 } })).status()).toBe(404);
      expect((await membro.delete(`${url}/${id}`)).status()).toBe(404);
      const [linha] = await db.select().from(financeiro).where(eq(financeiro.id, id));
      expect(Number(linha.valor)).toBe(500);
    }
    // Nem levar o próprio lançamento para uma categoria que não é dele.
    expect((await membro.patch(`${url}/${maoDeObra}`, { data: { categoria: "material" } })).status()).toBe(403);
    expect((await membro.post(url, { data: { tipo: "saida", categoria: "material", descricao: "Fora da área", valor: 5, data: "2026-12-03" } })).status()).toBe(403);
    expect((await membro.patch(`${url}/${maoDeObra}`, { data: { valor: 650.5 } })).status()).toBe(200);
    const [linha] = await db.select().from(financeiro).where(eq(financeiro.id, maoDeObra));
    expect(linha).toMatchObject({ categoria: "mao_de_obra" });
    expect(Number(linha.valor)).toBe(650.5);
    expect((await membro.delete(`${url}/${maoDeObra}`)).status()).toBe(200);
    expect(await db.select().from(financeiro).where(eq(financeiro.obraId, obraId))).toHaveLength(2);
  } finally {
    await membro.dispose();
    await db.delete(financeiro).where(eq(financeiro.obraId, obraId));
    await db.delete(obras).where(eq(obras.id, obraId));
  }
});
