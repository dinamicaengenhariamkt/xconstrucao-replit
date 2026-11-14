import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@shared/db/db';
import { users } from '@shared/db/schema';
import { getBaseUrl } from '@features/auth/api/auth-utils';
import { getUser } from '@features/auth/api/auth-storage';
import { hashPassword } from '@features/auth/api/auth-service';
import { evaluatePasswordPolicy } from '@features/auth/schemas/password';
import { generateStrongPassword } from '@features/auth/api/password-generator';
import { issueSetupToken } from '@features/auth/api/password-setup-tokens';
import { sendPasswordSetupEmail } from '@shared/lib/email';
import { recordAudit } from '@features/auth/api/audit';
import { adminJson, requireAdminXgestao } from '@features/xgestao/admin/server/guard';
import {
  alvoGerenciavelNoXgestao,
  MENSAGEM_BLOQUEIO,
  podeGerenciarAdministradores,
} from '@features/xgestao/admin/lib/administradores';

const schema = z.object({
  senhaModo: z.enum(['manual', 'random', 'link']),
  senhaManual: z.string().optional(),
});

/** Gera nova senha de acesso para um administrador do xgestão. Só superadmin. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const guard = await requireAdminXgestao(request);
  if (guard.error) return guard.error;
  if (!podeGerenciarAdministradores(guard.user)) {
    return adminJson({ message: MENSAGEM_BLOQUEIO['sem-permissao'] }, 403);
  }

  const alvo = await getUser(id);
  if (!alvo) return adminJson({ message: 'Administrador não encontrado' }, 404);
  if (!alvoGerenciavelNoXgestao(alvo)) {
    return adminJson({ message: MENSAGEM_BLOQUEIO['fora-do-xgestao'] }, 403);
  }

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return adminJson({ message: 'Dados inválidos', errors: parsed.error.flatten() }, 400);
  const data = parsed.data;

  // Em qualquer modo a senha anterior para de funcionar na hora.
  let passwordPlain: string | null = null;
  let setupUrl: string | null = null;
  let novaSenha: string;
  if (data.senhaModo === 'manual') {
    if (!data.senhaManual) return adminJson({ message: 'Informe a senha temporária.' }, 400);
    const policy = evaluatePasswordPolicy(data.senhaManual, { email: alvo.email, name: alvo.name });
    if (!policy.valid) return adminJson({ message: policy.message }, 400);
    novaSenha = data.senhaManual;
    passwordPlain = data.senhaManual;
  } else if (data.senhaModo === 'random') {
    novaSenha = generateStrongPassword(16);
    passwordPlain = novaSenha;
  } else {
    novaSenha = generateStrongPassword(32);
  }
  await db
    .update(users)
    .set({ password: await hashPassword(novaSenha), mustChangePassword: true })
    .where(eq(users.id, id));

  if (data.senhaModo === 'link') {
    const { token } = await issueSetupToken(alvo.id, guard.user.id);
    setupUrl = `${getBaseUrl(request)}/definir-senha-inicial?token=${encodeURIComponent(token)}`;
    try {
      await sendPasswordSetupEmail(
        alvo.email,
        setupUrl,
        alvo.name,
        guard.user.name,
        alvo.role === 'superadmin' ? 'super admin' : 'administrador do xgestão',
      );
    } catch (err) {
      console.error('[admin/xgestao/administradores] Falha ao enviar e-mail de nova senha:', err);
    }
  }

  await recordAudit({
    actorId: guard.user.id,
    targetUserId: id,
    action: 'user.reset-password',
    payload: { senhaModo: data.senhaModo, origem: 'xgestao' },
    request,
  });

  return adminJson({ passwordPlain, setupUrl });
}
