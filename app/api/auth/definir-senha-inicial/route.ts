import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@shared/db/db";
import { empreiteiras, users, xgestaoMembros } from "@shared/db/schema";
import { hashPassword } from "@features/auth/api/auth-service";
import { evaluatePasswordPolicy } from "@features/auth/schemas/password";
import { setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { peekSetupToken, consumeSetupToken } from "@features/auth/api/password-setup-tokens";
import { getUser } from "@features/auth/api/auth-storage";
import { recordAudit } from "@features/auth/api/audit";

const schema = z.object({
  token: z.string().min(1),
  password: z.string().min(8, "Mínimo 8 caracteres"),
  confirmPassword: z.string().min(1),
});

function jsonNoStore(payload: unknown, status: number) {
  const r = NextResponse.json(payload, { status });
  setNoCacheHeaders(r);
  return r;
}

/**
 * 30/12/2026 (PRD 57) — GET: confere o link sem consumir e devolve só o que a
 * tela precisa para receber quem foi convidado (nome, e-mail, empresa e quem
 * convidou). O token é o segredo: quem o tem é o próprio convidado.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!token) return jsonNoStore({ message: "Link inválido ou expirado. Solicite um novo link." }, 400);
  const peek = await peekSetupToken(token);
  if (!peek) return jsonNoStore({ message: "Link inválido ou expirado. Solicite um novo link." }, 400);
  const user = await getUser(peek.userId);
  if (!user) return jsonNoStore({ message: "Link inválido ou expirado. Solicite um novo link." }, 400);
  const [vinculo] = await db
    .select({ empresa: empreiteiras.nome, convidadoPor: users.name })
    .from(xgestaoMembros)
    .innerJoin(empreiteiras, eq(empreiteiras.id, xgestaoMembros.empreiteiraId))
    .innerJoin(users, eq(users.id, xgestaoMembros.convidadoPor))
    .where(eq(xgestaoMembros.userId, user.id))
    .limit(1);
  return jsonNoStore({
    nome: user.name ?? null,
    email: user.email ?? null,
    empresa: vinculo?.empresa ?? null,
    convidadoPor: vinculo?.convidadoPor ?? null,
  }, 200);
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonNoStore({ message: parsed.error.errors[0].message }, 400);

  const { token, password, confirmPassword } = parsed.data;
  if (password !== confirmPassword) return jsonNoStore({ message: "As senhas não conferem." }, 400);

  // Valida o token SEM consumir — para que senhas fracas não queimem o link.
  const peek = await peekSetupToken(token);
  if (!peek) return jsonNoStore({ message: "Link inválido ou expirado. Solicite um novo link." }, 400);

  const user = await getUser(peek.userId);
  if (!user) return jsonNoStore({ message: "Usuário não encontrado." }, 404);

  // Política de senha PRIMEIRO. Se falhar, o token segue válido para nova tentativa.
  const policy = evaluatePasswordPolicy(password, {
    email: user.email,
    name: user.name,
    username: user.username || undefined,
  });
  if (!policy.valid) return jsonNoStore({ message: policy.message }, 400);

  // Só agora consome o token (atomicamente, evita corrida).
  const consumed = await consumeSetupToken(token);
  if (!consumed) return jsonNoStore({ message: "Link inválido ou expirado. Solicite um novo link." }, 400);

  const hashed = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ password: hashed, mustChangePassword: false, emailVerified: user.emailVerified ?? new Date() })
      .where(eq(users.id, user.id));
    // XG31 convites passam a conceder acesso apenas após o setup da senha.
    // Não reativa uma associação que o dono revogou enquanto o link era válido.
    await tx
      .update(xgestaoMembros)
      .set({ status: "ativo", atualizadoEm: new Date() })
      .where(and(
        eq(xgestaoMembros.userId, user.id),
        eq(xgestaoMembros.status, "convidado"),
      ));
  });

  await recordAudit({
    actorId: user.id,
    targetUserId: user.id,
    action: "user.define-initial-password",
    request,
  });

  return jsonNoStore({ success: true }, 200);
}
