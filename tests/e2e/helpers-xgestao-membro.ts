import { expect, type APIRequestContext } from "@playwright/test";
import { fetchCapturedEmails, loginAs, uniqueEmail } from "./helpers";

const SENHA = "Xconstr@E2E2026!";

/** Convida um colaborador com edição na obra, define a senha e entra com ele em `ctx`. */
export async function convidarMembro(
  dono: APIRequestContext,
  ctx: APIRequestContext,
  label: string,
  obraId: string,
  opcoes: {
    permissao?: "visualizar" | "editar";
    areasPermitidas?: string[] | null;
    categoriasFinanceiroPermitidas?: string[] | null;
  },
): Promise<{ email: string; membroId: string }> {
  const { permissao = "editar", areasPermitidas = null, categoriasFinanceiroPermitidas = null } = opcoes;
  const email = uniqueEmail(`xg-${label}`);
  const convite = await dono.post("/api/xgestao/membros", {
    data: { nome: `Membro ${label}`, email, papel: "colaborador", obras: [{ obraId, permissao }], areasPermitidas, categoriasFinanceiroPermitidas },
  });
  expect(convite.status(), await convite.text()).toBe(201);
  const membroId = ((await convite.json()) as { row: { id: string } }).row.id;
  const setupUrl = (await fetchCapturedEmails(dono, email))
    .find((item) => item.meta?.kind === "password-setup")?.meta?.setupUrl as string;
  const setup = await ctx.post("/api/auth/definir-senha-inicial", {
    data: { token: new URL(setupUrl).searchParams.get("token"), password: SENHA, confirmPassword: SENHA },
  });
  expect(setup.status(), await setup.text()).toBe(200);
  await loginAs(ctx, email, SENHA);
  return { email, membroId };
}
