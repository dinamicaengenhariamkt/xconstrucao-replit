import { test, expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { sessions, users } from "@shared/db/schema";
import { ensureProfileRow, getUser } from "@features/auth/api/auth-storage";

test("sessão Google simulada: persona empreiteiro, mesmo role e acesso xgestão", async ({ request }) => {
  const email = `oauth-convert-${Date.now()}-${Math.random().toString(36).slice(2)}@example.invalid`;
  try {
    const simulated = await request.post("/api/test/oauth-simulate", {
      data: { email, name: "Cadastro xgestão" },
    });
    expect(simulated.ok()).toBeTruthy();
    const { user } = await simulated.json();
    // O adaptador agora persiste a role de signIn antes de oauth-convert.
    await db.update(users).set({ role: "empreiteiro" }).where(eq(users.id, user.id));
    const sessionCookie = simulated.headers()["set-cookie"]?.split(";")[0];
    expect(sessionCookie).toBeTruthy();
    const converted = await request.post("/api/auth/oauth-convert", {
      headers: { cookie: `${sessionCookie}; x_signup_persona=xgestao` },
    });
    expect(converted.status(), await converted.text()).toBe(200);
    expect((await converted.json()).user.role).toBe("empreiteiro");
    const authCookies = converted.headersArray()
      .filter((h) => h.name.toLowerCase() === "set-cookie")
      .map((h) => h.value.split(";")[0]);
    const me = await request.get("/api/auth/me", { headers: { cookie: authCookies.join("; ") } });
    expect(me.status()).toBe(200);
    expect((await me.json()).roles).toContain("xgestao");
  } finally {
    await request.delete(`/api/test/oauth-simulate?email=${encodeURIComponent(email)}`);
  }
});

test("sessão Google simulada: login xgestão não concede acesso a conta existente", async ({ request }) => {
  const email = `oauth-existing-${Date.now()}-${Math.random().toString(36).slice(2)}@example.invalid`;
  try {
    const simulated = await request.post("/api/test/oauth-simulate", {
      data: { email, name: "Empreiteiro existente" },
    });
    expect(simulated.ok()).toBeTruthy();
    const { user } = await simulated.json();
    await db.update(users).set({ role: "empreiteiro" }).where(eq(users.id, user.id));
    await ensureProfileRow((await getUser(user.id))!);
    const sessionCookie = simulated.headers()["set-cookie"]?.split(";")[0];
    expect(sessionCookie).toBeTruthy();
    const converted = await request.post("/api/auth/oauth-convert", {
      headers: { cookie: `${sessionCookie}; x_signup_persona=xgestao` },
    });
    expect(converted.status(), await converted.text()).toBe(200);
    expect((await converted.json()).user.role).toBe("empreiteiro");
    const authCookies = converted.headersArray()
      .filter((h) => h.name.toLowerCase() === "set-cookie")
      .map((h) => h.value.split(";")[0]);
    const me = await request.get("/api/auth/me", { headers: { cookie: authCookies.join("; ") } });
    expect(me.status()).toBe(200);
    expect((await me.json()).roles).not.toContain("xgestao");
  } finally {
    await request.delete(`/api/test/oauth-simulate?email=${encodeURIComponent(email)}`);
  }
});

/**
 * 15/12/2026 — quem entrava com Google era derrubado aos 15 minutos: a conversão
 * entregava o token de renovação sem registrar a sessão no banco, e a renovação
 * respondia "Sessão revogada".
 */
test("login com Google registra a sessão e consegue renovar", async ({ request }) => {
  const email = `oauth-renova-${Date.now()}-${Math.random().toString(36).slice(2)}@example.invalid`;
  try {
    const simulated = await request.post("/api/test/oauth-simulate", { data: { email, name: "Renova Google" } });
    expect(simulated.ok()).toBeTruthy();
    const { user } = await simulated.json();
    await db.update(users).set({ role: "empreiteiro" }).where(eq(users.id, user.id));
    const converted = await request.post("/api/auth/oauth-convert", {
      headers: { cookie: `${simulated.headers()["set-cookie"]?.split(";")[0]}; x_signup_persona=xgestao` },
    });
    expect(converted.status(), await converted.text()).toBe(200);
    const cookiesDe = (r: typeof converted) => r.headersArray()
      .filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value.split(";")[0]).join("; ");

    expect(await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(1);
    // Duas renovações seguidas: a segunda prova que a troca do token também foi gravada.
    const primeira = await request.post("/api/auth/refresh", { headers: { cookie: cookiesDe(converted) } });
    expect(primeira.status(), await primeira.text()).toBe(200);
    const segunda = await request.post("/api/auth/refresh", { headers: { cookie: cookiesDe(primeira) } });
    expect(segunda.status(), await segunda.text()).toBe(200);
  } finally {
    await request.delete(`/api/test/oauth-simulate?email=${encodeURIComponent(email)}`);
  }
});
