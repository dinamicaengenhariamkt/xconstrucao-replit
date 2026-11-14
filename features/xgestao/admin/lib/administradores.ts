// Regras de quem administra quem dentro do xgestão.
//
// Ficam aqui, separadas de /api/admin/usuarios (que serve o marketplace), para
// que a tela de Configurações do admin xgestão não dependa nem altere nada de lá.
//
// - Só o superadmin adiciona, desativa ou reseta a senha de um administrador.
// - Ele pode criar outro superadmin (acesso à plataforma inteira) ou um admin
//   do xgestão, que o servidor grava sempre com escopo "xgestao".
// - Os demais administradores enxergam a lista, sem ações.
// - Admin global (o do marketplace) aparece na lista, mas não é gerenciado aqui.

export type TipoAdministrador = 'superadmin' | 'admin';

export interface AtorAdministrador {
  id?: string;
  role?: string | null;
}

export interface AlvoAdministrador {
  id: string;
  role: string;
  adminEscopo?: string | null;
}

export function podeGerenciarAdministradores(ator: AtorAdministrador | null | undefined): boolean {
  return ator?.role === 'superadmin';
}

/** O alvo é um administrador que esta tela pode gerenciar? */
export function alvoGerenciavelNoXgestao(alvo: AlvoAdministrador): boolean {
  if (alvo.role === 'superadmin') return true;
  return alvo.role === 'admin' && alvo.adminEscopo === 'xgestao';
}

export type PerfilAdministrador = 'superadmin' | 'admin-xgestao' | 'admin-plataforma';

export function perfilAdministrador(alvo: Pick<AlvoAdministrador, 'role' | 'adminEscopo'>): PerfilAdministrador {
  if (alvo.role === 'superadmin') return 'superadmin';
  return alvo.adminEscopo === 'xgestao' ? 'admin-xgestao' : 'admin-plataforma';
}

export const ROTULO_PERFIL_ADMINISTRADOR: Record<PerfilAdministrador, string> = {
  superadmin: 'Super admin',
  'admin-xgestao': 'Admin xgestão',
  'admin-plataforma': 'Admin da plataforma',
};

export const DESCRICAO_PERFIL_ADMINISTRADOR: Record<PerfilAdministrador, string> = {
  superadmin: 'Acesso total, inclusive marketplace e configurações da plataforma.',
  'admin-xgestao': 'Acessa só a administração do xgestão.',
  'admin-plataforma': 'Gerenciado nas configurações da plataforma.',
};

/** Valores gravados ao criar, decididos no servidor e nunca pelo corpo da requisição. */
export function camposDeCriacao(tipo: TipoAdministrador): { role: TipoAdministrador; adminEscopo: 'global' | 'xgestao'; canManageUsers: boolean } {
  if (tipo === 'superadmin') return { role: 'superadmin', adminEscopo: 'global', canManageUsers: false };
  return { role: 'admin', adminEscopo: 'xgestao', canManageUsers: false };
}

export type MotivoBloqueio = 'sem-permissao' | 'fora-do-xgestao' | 'proprio-usuario' | 'ultimo-superadmin';

/**
 * Pode ativar/desativar este alvo? `outrosSuperadminsAtivos` só importa ao
 * desativar um superadmin: nunca deixar a plataforma sem nenhum.
 */
export function bloqueioAtivacao(
  ator: AtorAdministrador,
  alvo: AlvoAdministrador,
  ativar: boolean,
  outrosSuperadminsAtivos: number,
): MotivoBloqueio | null {
  if (!podeGerenciarAdministradores(ator)) return 'sem-permissao';
  if (!alvoGerenciavelNoXgestao(alvo)) return 'fora-do-xgestao';
  if (!ativar && ator.id === alvo.id) return 'proprio-usuario';
  if (!ativar && alvo.role === 'superadmin' && outrosSuperadminsAtivos === 0) return 'ultimo-superadmin';
  return null;
}

export const MENSAGEM_BLOQUEIO: Record<MotivoBloqueio, string> = {
  'sem-permissao': 'Só o superadmin gerencia administradores.',
  'fora-do-xgestao': 'Este administrador é gerenciado nas configurações da plataforma.',
  'proprio-usuario': 'Você não pode desativar a sua própria conta.',
  'ultimo-superadmin': 'Não é possível desativar o último superadmin ativo.',
};
