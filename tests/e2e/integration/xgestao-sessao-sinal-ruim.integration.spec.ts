import { createHash } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { sessions, sessoesTokensAnteriores } from "@shared/db/schema";
import { novoAssinanteHomologacao } from "../helpers-xgestao-homologacao";

/**
 * 10/12/2026 — a resposta da renovação de sessão se perde (sinal ruim) e o
 * aparelho volta com o token antigo. Antes: deslogado. Agora renova, sem deixar
 * token antigo valendo depois de sair, trocar a senha ou passar o prazo.
 */
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

async function token(ctx: APIRequestContext): Promise<string> {
  const { cookies } = await ctx.storageState();
  return cookies.find((c) => c.name === "refresh_token")!.value;
}

test("token antigo renova a própria sessão e morre quando deve", async ({ request, playwright, baseURL }) => {
  const { userId } = await novoAssinanteHomologacao(request, "sessao-sinal", { iniciarTeste: false });
  const anonimo = await playwright.request.newContext({ baseURL });
  // O token leva a hora em segundos: no mesmo segundo ele sairia igual ao anterior.
  const renovar = async (t: string) => {
    await new Promise((ok) => setTimeout(ok, 1_100));
    return anonimo.post("/api/auth/refresh", { headers: { cookie: `refresh_token=${t}` } });
  };
  const novoDe = (r: Awaited<ReturnType<typeof renovar>>) =>
    /refresh_token=([^;]+)/.exec(r.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value).join("\n"))![1];
  try {
    const t0 = await token(request);
    const sessao = async () => (await db.select().from(sessions).where(eq(sessions.userId, userId))).find((s) => s.id === id)!;
    const id = (await db.select().from(sessions).where(eq(sessions.sessionToken, hash(t0))))[0].id;

    const r1 = await renovar(t0);
    expect(r1.status()).toBe(200);
    const t1 = novoDe(r1);
    // A resposta se perdeu: volta com t0, e de novo.
    const r2 = await renovar(t0);
    expect(r2.status(), await r2.text()).toBe(200);
    const r3 = await renovar(t0);
    expect(r3.status()).toBe(200);
    const t3 = novoDe(r3);
    expect((await sessao()).sessionToken).toBe(hash(t3));

    // Usou o atual: t0 e os intermediários deixam de valer.
    const r4 = await renovar(t3);
    expect(r4.status()).toBe(200);
    const t4 = novoDe(r4);
    for (const velho of [t0, t1]) expect((await renovar(velho)).status()).toBe(401);

    // Passou o prazo: recusado.
    const r5 = await renovar(t4);
    const t5 = novoDe(r5);
    await db.update(sessoesTokensAnteriores).set({ validoAte: new Date(Date.now() - 1000) }).where(eq(sessoesTokensAnteriores.sessionId, id));
    expect((await renovar(t4)).status()).toBe(401);

    // Token inventado ou de formato errado nunca renova.
    expect((await renovar("abc.def.ghi")).status()).toBe(401);

    // Sair encerra de verdade: nem o atual nem o anterior voltam.
    const r6 = await renovar(t5);
    const t6 = novoDe(r6);
    expect((await anonimo.post("/api/auth/logout", { headers: { cookie: `refresh_token=${t5}` }, data: {} })).status()).toBe(200);
    for (const t of [t5, t6]) expect((await renovar(t)).status()).toBe(401);
    expect(await db.select().from(sessoesTokensAnteriores).where(eq(sessoesTokensAnteriores.sessionId, id))).toHaveLength(0);
  } finally {
    await anonimo.dispose();
  }
});
