import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { users } from "@shared/db/schema";
import { fetchCapturedEmails, uniqueEmail } from "../helpers";
import { novoAssinanteHomologacao } from "../helpers-xgestao-homologacao";

/**
 * Convite da equipe com celular e envio pelo WhatsApp.
 *
 * - celular inválido é recusado antes de criar a conta;
 * - celular válido é gravado normalizado e o dono recebe o link do convite;
 * - "link novo pelo WhatsApp" gera token novo SEM mandar e-mail e invalida o anterior;
 * - canal desconhecido é recusado.
 */

const SENHA = "Xconstr@E2E2026!";

function tokenDe(url: string): string {
  const token = new URL(url).searchParams.get("token");
  expect(token, `token ausente em ${url}`).toBeTruthy();
  return token!;
}

test("convite com celular, link para o WhatsApp e reenvio só pelo WhatsApp", async ({ request }) => {
  await novoAssinanteHomologacao(request, "convite-whatsapp", { assinar: "premium" });
  const emailConvidado = uniqueEmail("xg-convite-whats");

  const invalido = await request.post("/api/xgestao/membros", {
    data: { nome: "Pedro Whats", email: emailConvidado, telefone: "1234", papel: "colaborador", obras: [] },
  });
  expect(invalido.status(), await invalido.text()).toBe(400);
  expect(await db.select({ id: users.id }).from(users).where(eq(users.email, emailConvidado))).toHaveLength(0);

  const criado = await request.post("/api/xgestao/membros", {
    data: { nome: "Pedro Whats", email: emailConvidado, telefone: "(11) 98765-4321", papel: "colaborador", obras: [] },
  });
  expect(criado.status(), await criado.text()).toBe(201);
  const { row } = (await criado.json()) as {
    row: { id: string; telefone: string; conviteUrl: string; convidadoPor: string | null };
  };
  try {
    expect(row.telefone).toBe("5511987654321");
    expect(row.conviteUrl).toContain("/definir-senha-inicial?token=");
    expect(row.convidadoPor).toBeTruthy();
    const [gravado] = await db.select({ phone: users.phone }).from(users).where(eq(users.email, emailConvidado));
    expect(gravado?.phone).toBe("5511987654321");

    // O link devolvido ao dono é o mesmo do e-mail.
    const emails = await fetchCapturedEmails(request, emailConvidado);
    const setupEmails = emails.filter((item) => item.meta?.kind === "password-setup");
    expect(setupEmails.length).toBe(1);
    expect(tokenDe(setupEmails[0].meta!.setupUrl as string)).toBe(tokenDe(row.conviteUrl));

    // A lista da equipe mostra o celular.
    const lista = await request.get("/api/xgestao/membros");
    const membros = ((await lista.json()) as { rows: Array<{ id: string; telefone: string | null }> }).rows;
    expect(membros.find((m) => m.id === row.id)?.telefone).toBe("5511987654321");

    const canalInvalido = await request.post(`/api/xgestao/membros/${row.id}/reenviar`, { data: { canal: "sms" } });
    expect(canalInvalido.status()).toBe(400);

    const viaWhats = await request.post(`/api/xgestao/membros/${row.id}/reenviar`, { data: { canal: "whatsapp" } });
    expect(viaWhats.status(), await viaWhats.text()).toBe(200);
    const novo = ((await viaWhats.json()) as { row: { conviteUrl: string; telefone: string } }).row;
    expect(novo.telefone).toBe("5511987654321");
    expect(tokenDe(novo.conviteUrl)).not.toBe(tokenDe(row.conviteUrl));

    // Pelo WhatsApp não sai e-mail novo.
    const depois = (await fetchCapturedEmails(request, emailConvidado)).filter((item) => item.meta?.kind === "password-setup");
    expect(depois.length).toBe(1);

    // O link anterior deixou de valer; o novo funciona.
    const antigo = await request.post("/api/auth/definir-senha-inicial", {
      data: { token: tokenDe(row.conviteUrl), password: SENHA, confirmPassword: SENHA },
    });
    expect(antigo.status()).not.toBe(200);
    const atual = await request.post("/api/auth/definir-senha-inicial", {
      data: { token: tokenDe(novo.conviteUrl), password: SENHA, confirmPassword: SENHA },
    });
    expect(atual.status(), await atual.text()).toBe(200);
  } finally {
    await request.delete(`/api/xgestao/membros/${row.id}`);
  }
});
