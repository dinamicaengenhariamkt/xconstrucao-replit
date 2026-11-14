import { NextRequest } from 'next/server';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@shared/db/db';
import { users } from '@shared/db/schema';
import { getUser } from '@features/auth/api/auth-storage';
import { recordAudit } from '@features/auth/api/audit';
import { adminJson, requireAdminXgestao } from '@features/xgestao/admin/server/guard';
import { bloqueioAtivacao, MENSAGEM_BLOQUEIO } from '@features/xgestao/admin/lib/administradores';

const schema = z.object({ ativo: z.boolean() });

/** Ativa ou desativa um administrador do xgestão. Só superadmin. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const guard = await requireAdminXgestao(request);
  if (guard.error) return guard.error;

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return adminJson({ message: 'Dados inválidos' }, 400);

  const alvo = await getUser(id);
  if (!alvo) return adminJson({ message: 'Administrador não encontrado' }, 404);

  const [{ outros }] = await db
    .select({ outros: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, 'superadmin'), eq(users.ativo, true), ne(users.id, alvo.id)));

  const bloqueio = bloqueioAtivacao(guard.user, alvo, parsed.data.ativo, outros);
  if (bloqueio) {
    return adminJson({ message: MENSAGEM_BLOQUEIO[bloqueio] }, bloqueio === 'ultimo-superadmin' || bloqueio === 'proprio-usuario' ? 400 : 403);
  }

  await db.update(users).set({ ativo: parsed.data.ativo }).where(eq(users.id, id));
  await recordAudit({
    actorId: guard.user.id,
    targetUserId: id,
    action: parsed.data.ativo ? 'user.reactivate' : 'user.deactivate',
    payload: { origem: 'xgestao' },
    request,
  });
  return adminJson({ ok: true, ativo: parsed.data.ativo });
}
