import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { auditLogs, users } from "@shared/db/schema";
import { loginAs, logout, SEED_ADMIN_EMAIL, uniqueEmail } from "../helpers";

/**
 * Administradores do xgestão: criar, ativar/desativar e gerar nova senha.
 *
 * Gap da auditoria de 09/12: essas mutações só tinham teste de navegador e o
 * reset de senha não tinha nenhum. O risco é escalada de privilégio: um admin
 * de escopo xgestão não pode criar administrador, nem desativar ou trocar a
 * senha de ninguém, muito menos de um superadmin.
 */

const SENHA_ADMIN = "Obra@Segura2026!Kx";

test("admin de escopo xgestão não gerencia administradores; superadmin gerencia com auditoria", async ({ request, playwright }, testInfo) => {
  const emailAdmin = uniqueEmail("xg-admin-escopo");
  await loginAs(request, SEED_ADMIN_EMAIL);
  const [seed] = await db.select({ id: users.id, password: users.password, ativo: users.ativo })
    .from(users).where(eq(users.email, SEED_ADMIN_EMAIL));

  const criado = await request.post("/api/admin/xgestao/administradores", {
    data: {
      name: "Pessoa escopo E2E", email: emailAdmin, tipo: "admin",
      senhaModo: "manual", senhaManual: SENHA_ADMIN, forceChangeOnFirstLogin: false,
    },
  });
  expect(criado.status(), await criado.text()).toBeLessThan(300);
  const [admin] = await db.select({ id: users.id, role: users.role, adminEscopo: users.adminEscopo })
    .from(users).where(eq(users.email, emailAdmin));
  // O tipo decide o escopo no servidor.
  expect(admin).toMatchObject({ role: "admin", adminEscopo: "xgestao" });

  const comoAdmin = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL as string });
  try {
    await loginAs(comoAdmin, emailAdmin, SENHA_ADMIN);

    // Lê a lista, mas não age.
    expect((await comoAdmin.get("/api/admin/xgestao/administradores")).status()).toBe(200);
    const criaSuper = await comoAdmin.post("/api/admin/xgestao/administradores", {
      data: { name: "Escalada", email: uniqueEmail("xg-escalada"), tipo: "superadmin", senhaModo: "random" },
    });
    expect(criaSuper.status()).toBe(403);
    const resetSuper = await comoAdmin.post(`/api/admin/xgestao/administradores/${seed.id}/reset-password`, {
      data: { senhaModo: "manual", senhaManual: "Tomada@2026!Conta" },
    });
    expect(resetSuper.status()).toBe(403);
    const desativaSuper = await comoAdmin.post(`/api/admin/xgestao/administradores/${seed.id}/ativo`, {
      data: { ativo: false },
    });
    expect(desativaSuper.status()).toBe(403);

    // Nada mudou no banco.
    const [seedDepois] = await db.select({ password: users.password, ativo: users.ativo })
      .from(users).where(eq(users.id, seed.id));
    expect(seedDepois).toEqual({ password: seed.password, ativo: seed.ativo });

    // Superadmin: não desativa a si mesmo.
    const autoDesativar = await request.post(`/api/admin/xgestao/administradores/${seed.id}/ativo`, {
      data: { ativo: false },
    });
    expect(autoDesativar.status()).toBe(400);

    // Superadmin gera senha nova: a antiga para de funcionar e fica auditado.
    const reset = await request.post(`/api/admin/xgestao/administradores/${admin.id}/reset-password`, {
      data: { senhaModo: "random" },
    });
    expect(reset.status(), await reset.text()).toBe(200);
    const { passwordPlain } = (await reset.json()) as { passwordPlain: string };
    expect(passwordPlain.length).toBeGreaterThanOrEqual(12);
    const [aposReset] = await db.select({ mustChangePassword: users.mustChangePassword })
      .from(users).where(eq(users.id, admin.id));
    expect(aposReset.mustChangePassword).toBe(true);
    const loginAntigo = await comoAdmin.post("/api/auth/login", {
      data: { email: emailAdmin, password: SENHA_ADMIN, mountedAt: Date.now() - 3000, website: "" },
    });
    expect(loginAntigo.ok(), "senha anterior deve parar de funcionar").toBe(false);
    const auditoriaReset = await db.select({ id: auditLogs.id }).from(auditLogs).where(and(
      eq(auditLogs.targetUserId, admin.id), eq(auditLogs.action, "user.reset-password"),
    ));
    expect(auditoriaReset.length).toBeGreaterThanOrEqual(1);

    // Superadmin desativa o admin e reativa, com auditoria.
    const desativar = await request.post(`/api/admin/xgestao/administradores/${admin.id}/ativo`, { data: { ativo: false } });
    expect(desativar.status(), await desativar.text()).toBe(200);
    expect((await db.select({ ativo: users.ativo }).from(users).where(eq(users.id, admin.id)))[0].ativo).toBe(false);
    const reativar = await request.post(`/api/admin/xgestao/administradores/${admin.id}/ativo`, { data: { ativo: true } });
    expect(reativar.status()).toBe(200);
    const auditoriaAtivo = await db.select({ action: auditLogs.action }).from(auditLogs)
      .where(eq(auditLogs.targetUserId, admin.id));
    expect(auditoriaAtivo.map((linha) => linha.action)).toEqual(
      expect.arrayContaining(["user.deactivate", "user.reactivate"]),
    );
  } finally {
    await comoAdmin.dispose();
    await request.delete(`/api/admin/usuarios/${admin.id}`).catch(() => undefined);
    await logout(request);
  }
});
