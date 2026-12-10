import { expect, test } from "@playwright/test";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { auditLogs, planos } from "@shared/db/schema";
import { loginAs, SEED_ADMIN_EMAIL } from "../helpers";
import { novoAssinanteHomologacao } from "../helpers-xgestao-homologacao";

/**
 * Lacunas 9 e 10 da auditoria de 09/12: o preço do plano que o admin grava é o
 * que o assinante vê, e o histórico de contatos (dado pessoal) só abre para admin.
 */

test("preço do plano: só admin altera, e o valor gravado é o do catálogo do assinante", async ({ request, playwright, baseURL }) => {
  await novoAssinanteHomologacao(request, "preco-plano");
  const admin = await playwright.request.newContext({ baseURL });
  const [plano] = await db.select().from(planos).where(and(eq(planos.persona, "xgestao"), eq(planos.tier, "basic_plus")));
  const ler = async () => (await db.select().from(planos).where(eq(planos.id, plano.id)))[0];
  try {
    await loginAs(admin, SEED_ADMIN_EMAIL);
    const url = `/api/admin/planos/${plano.id}`;
    expect((await request.patch(url, { data: { valorMensal: 1 } })).status()).toBe(403);
    expect((await admin.patch(url, { data: { valorMensal: -5 } })).status()).toBe(400);
    expect((await admin.patch(url, { data: { valorMensal: "1" } })).status()).toBe(400);
    expect(await ler()).toEqual(plano);

    const novo = Number(plano.valorMensal) + 0.01;
    const ok = await admin.patch(url, { data: { valorMensal: novo } });
    expect(ok.status(), await ok.text()).toBe(200);
    // Só o preço mensal mudou.
    expect(await ler()).toEqual({ ...plano, valorMensal: novo.toFixed(2) });
    const catalogo = (await (await request.get("/api/planos?persona=xgestao")).json()) as Array<{ id: string; valorMensal: string | number }>;
    expect(Number(catalogo.find((p) => p.id === plano.id)!.valorMensal)).toBeCloseTo(novo, 2);

    await expect.poll(async () => {
      const [log] = await db.select().from(auditLogs).where(eq(auditLogs.action, "planos.atualizar")).orderBy(desc(auditLogs.createdAt)).limit(1);
      return log?.payload;
    }).toMatchObject({ planoId: plano.id, valorMensal: novo });
  } finally {
    await db.update(planos).set({ valorMensal: plano.valorMensal }).where(eq(planos.id, plano.id));
    await admin.dispose();
  }
});

test("histórico de contatos do assinante: assinante e anônimo não leem", async ({ request, playwright, baseURL }) => {
  const { userId } = await novoAssinanteHomologacao(request, "contatos-escopo");
  const admin = await playwright.request.newContext({ baseURL });
  const anonimo = await playwright.request.newContext({ baseURL });
  try {
    await loginAs(admin, SEED_ADMIN_EMAIL);
    const url = `/api/admin/xgestao/assinantes/${userId}/contatos`;
    expect((await admin.post(url, { data: { canal: "telefone", nota: "nota-sigilosa-e2e" } })).status()).toBe(201);
    expect(await (await admin.get(url)).text()).toContain("nota-sigilosa-e2e");

    // Nem o próprio assinante lê o que o admin anotou sobre ele.
    for (const [quem, ctx, status] of [["assinante", request, 403], ["anônimo", anonimo, 401]] as const) {
      const r = await ctx.get(url);
      expect(r.status(), quem).toBe(status);
      expect(await r.text()).not.toContain("nota-sigilosa-e2e");
    }
    expect((await admin.get("/api/admin/xgestao/assinantes/nao-e-id/contatos")).status()).toBe(404);
    expect((await admin.get("/api/admin/xgestao/assinantes/00000000-0000-4000-8000-000000000000/contatos")).status()).toBe(404);
  } finally {
    await admin.dispose();
    await anonimo.dispose();
  }
});
