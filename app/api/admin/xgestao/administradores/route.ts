import { NextRequest } from 'next/server';
import { asc, desc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@shared/db/db';
import { users } from '@shared/db/schema';
import { getBaseUrl } from '@features/auth/api/auth-utils';
import { createUserWithProfile, getUserByEmail } from '@features/auth/api/auth-storage';
import { hashPassword } from '@features/auth/api/auth-service';
import { evaluatePasswordPolicy } from '@features/auth/schemas/password';
import { generateStrongPassword } from '@features/auth/api/password-generator';
import { issueSetupToken } from '@features/auth/api/password-setup-tokens';
import { sendPasswordSetupEmail } from '@shared/lib/email';
import { recordAudit } from '@features/auth/api/audit';
import { adminJson, requireAdminXgestao } from '@features/xgestao/admin/server/guard';
import {
  camposDeCriacao,
  MENSAGEM_BLOQUEIO,
  podeGerenciarAdministradores,
} from '@features/xgestao/admin/lib/administradores';

const criarSchema = z.object({
  name: z.string().trim().min(2, 'Nome muito curto'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  tipo: z.enum(['superadmin', 'admin']),
  phone: z.string().trim().optional().nullable(),
  senhaModo: z.enum(['manual', 'random', 'link']),
  senhaManual: z.string().optional(),
  forceChangeOnFirstLogin: z.boolean().optional().default(true),
});

/** Lista os administradores (superadmin e admin). Qualquer administrador vê; só o superadmin age. */
export async function GET(request: NextRequest) {
  const guard = await requireAdminXgestao(request);
  if (guard.error) return guard.error;

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      adminEscopo: users.adminEscopo,
      ativo: users.ativo,
      mustChangePassword: users.mustChangePassword,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(inArray(users.role, ['superadmin', 'admin']))
    .orderBy(desc(users.ativo), asc(users.role), asc(users.name));

  return adminJson({
    rows,
    podeGerenciar: podeGerenciarAdministradores(guard.user),
    meuId: guard.user.id,
  });
}

/** Adiciona um administrador. Só superadmin. O escopo vem do tipo, nunca do corpo. */
export async function POST(request: NextRequest) {
  const guard = await requireAdminXgestao(request);
  if (guard.error) return guard.error;
  if (!podeGerenciarAdministradores(guard.user)) {
    return adminJson({ message: MENSAGEM_BLOQUEIO['sem-permissao'] }, 403);
  }

  const body = await request.json().catch(() => ({}));
  const parsed = criarSchema.safeParse(body);
  if (!parsed.success) {
    return adminJson({ message: 'Dados inválidos', errors: parsed.error.flatten() }, 400);
  }
  const data = parsed.data;

  if (await getUserByEmail(data.email)) {
    return adminJson({ message: 'Já existe um usuário com este e-mail.' }, 409);
  }

  let passwordPlain: string | null = null;
  let mustChange = true;
  let hashed: string;
  if (data.senhaModo === 'manual') {
    if (!data.senhaManual) return adminJson({ message: 'Informe a senha temporária.' }, 400);
    const policy = evaluatePasswordPolicy(data.senhaManual, { email: data.email, name: data.name });
    if (!policy.valid) return adminJson({ message: policy.message }, 400);
    passwordPlain = data.senhaManual;
    hashed = await hashPassword(data.senhaManual);
    mustChange = data.forceChangeOnFirstLogin !== false;
  } else if (data.senhaModo === 'random') {
    passwordPlain = generateStrongPassword(16);
    hashed = await hashPassword(passwordPlain);
  } else {
    // Link: credencial aleatória descartada até a pessoa definir a dela.
    hashed = await hashPassword(generateStrongPassword(32));
  }

  const campos = camposDeCriacao(data.tipo);
  const created = await createUserWithProfile({
    name: data.name,
    email: data.email,
    role: campos.role,
    adminEscopo: campos.adminEscopo,
    canManageUsers: campos.canManageUsers,
    phone: data.phone || null,
    password: hashed,
    mustChangePassword: mustChange,
    createdBy: guard.user.id,
    ativo: true,
    emailVerified: data.senhaModo === 'link' ? null : new Date(),
    username: null,
  });

  let setupUrl: string | null = null;
  if (data.senhaModo === 'link') {
    const { token } = await issueSetupToken(created.id, guard.user.id);
    setupUrl = `${getBaseUrl(request)}/definir-senha-inicial?token=${encodeURIComponent(token)}`;
    try {
      await sendPasswordSetupEmail(
        created.email,
        setupUrl,
        created.name,
        guard.user.name,
        data.tipo === 'superadmin' ? 'super admin' : 'administrador do xgestão',
      );
    } catch (err) {
      console.error('[admin/xgestao/administradores] Falha ao enviar e-mail de acesso:', err);
    }
  }

  await recordAudit({
    actorId: guard.user.id,
    targetUserId: created.id,
    action: 'user.create',
    payload: { role: campos.role, adminEscopo: campos.adminEscopo, senhaModo: data.senhaModo, origem: 'xgestao' },
    request,
  });

  return adminJson(
    {
      user: { id: created.id, name: created.name, email: created.email, role: created.role },
      passwordPlain,
      setupUrl,
      mustChange,
    },
    201,
  );
}
