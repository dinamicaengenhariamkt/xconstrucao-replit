import { NextRequest, NextResponse } from "next/server";
import { logError } from "@/server/lib/logger";
import { getUser, updateUserPassword } from "@features/auth/api/auth-storage";
import { verifyPasswordResetToken, hashPassword } from "@features/auth/api/auth-service";
import { evaluatePasswordPolicy } from "@features/auth/schemas/password";
import { userHasRole } from "@features/auth/api/auth-utils";
import { db } from "@shared/db/db";
import { sessions } from "@shared/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

const schema = z.object({
  token: z.string().min(1, "Token é obrigatório"),
  newPassword: z.string().min(8, "A senha deve ter no mínimo 8 caracteres"),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const result = schema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { message: result.error.errors[0].message },
        { status: 400 }
      );
    }

    const { token, newPassword } = result.data;

    const payload = verifyPasswordResetToken(token);
    if (!payload) {
      return NextResponse.json(
        { message: "Token inválido ou expirado. Solicite um novo link de recuperação." },
        { status: 400 }
      );
    }

    // Buscar usuário para validar contexto (email/nome) na política de senha
    const user = await getUser(payload.userId);
    const policy = evaluatePasswordPolicy(newPassword, {
      email: user?.email ?? undefined,
      name: user?.name ?? undefined,
      username: user?.username ?? undefined,
    });
    if (!policy.valid) {
      return NextResponse.json(
        { message: policy.message ?? "Senha inválida." },
        { status: 400 }
      );
    }

    const hashedPassword = await hashPassword(newPassword);
    await updateUserPassword(payload.userId, hashedPassword);

    // 10/12/2026 — só contas do xgestão: senha nova desconecta todos os
    // aparelhos (tokens anteriores saem junto, em cascata). O marketplace segue
    // como estava. A senha já foi trocada: uma falha aqui não vira erro na tela.
    let aparelhosDesconectados = false;
    try {
      if (await userHasRole(payload.userId, "xgestao")) {
        await db.delete(sessions).where(eq(sessions.userId, payload.userId));
        aparelhosDesconectados = true;
      }
    } catch (error) {
      void logError("error", "Senha redefinida, mas as sessões não foram encerradas", { stack: (error as Error)?.stack, route: "/api/auth/reset-password" });
    }

    return NextResponse.json({
      success: true,
      message: "Senha redefinida com sucesso!",
      ...(aparelhosDesconectados ? { aparelhosDesconectados } : {}),
    });
  } catch (error) {
    void logError("error", "Erro ao redefinir senha", { stack: (error as Error)?.stack, route: "/api/auth/reset-password" });
    return NextResponse.json(
      { message: "Erro ao redefinir senha. Tente novamente mais tarde." },
      { status: 500 }
    );
  }
}
