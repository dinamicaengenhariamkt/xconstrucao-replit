/**
 * XG59 (01/01/2027) — motivo da exclusão de uma obra do xgestão, em regras
 * puras (diálogo de excluir, rota DELETE e admin leem daqui). Obrigatório no
 * xgestão; em "Outro" o texto também. Gravado na auditoria `obras.delete`.
 */
export const MOTIVOS_EXCLUSAO_OBRA = [
  'duplicada',
  'engano_ou_teste',
  'cliente_desistiu',
  'concluida_fora',
  'outro',
] as const;

export type MotivoExclusaoObra = (typeof MOTIVOS_EXCLUSAO_OBRA)[number];

export const ROTULO_MOTIVO_EXCLUSAO_OBRA: Record<MotivoExclusaoObra, string> = {
  duplicada: 'Obra duplicada',
  engano_ou_teste: 'Cadastrada por engano ou teste',
  cliente_desistiu: 'Cliente desistiu ou cancelou',
  concluida_fora: 'Concluída fora do sistema',
  outro: 'Outro',
};

export const MOTIVO_EXCLUSAO_TEXTO_MAX = 500;

export function isMotivoExclusaoObra(valor: unknown): valor is MotivoExclusaoObra {
  return typeof valor === 'string' && (MOTIVOS_EXCLUSAO_OBRA as readonly string[]).includes(valor);
}

export function rotuloMotivoExclusaoObra(valor: unknown): string {
  return isMotivoExclusaoObra(valor) ? ROTULO_MOTIVO_EXCLUSAO_OBRA[valor] : 'Não informou';
}

/** `null` quando o par motivo/texto é válido; senão, a mensagem para a pessoa. */
export function erroMotivoExclusao(motivo: unknown, texto: string | null | undefined): string | null {
  if (!isMotivoExclusaoObra(motivo)) return 'Escolha o motivo da exclusão.';
  if (motivo === 'outro' && !(texto ?? '').trim()) return 'Conte o motivo em poucas palavras.';
  if ((texto ?? '').length > MOTIVO_EXCLUSAO_TEXTO_MAX) return `Use no máximo ${MOTIVO_EXCLUSAO_TEXTO_MAX} caracteres.`;
  return null;
}

export type ContagemMotivoExclusao = { motivo: MotivoExclusaoObra | 'sem_resposta'; rotulo: string; quantidade: number };

/** Exclusões no período, contadas por motivo (registros antigos = "Não informou"). */
export function resumirMotivosExclusao(motivos: ReadonlyArray<unknown>): { total: number; porMotivo: ContagemMotivoExclusao[] } {
  const contagem = new Map<MotivoExclusaoObra | 'sem_resposta', number>();
  for (const m of motivos) {
    const chave = isMotivoExclusaoObra(m) ? m : 'sem_resposta';
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  const ordem: Array<MotivoExclusaoObra | 'sem_resposta'> = [...MOTIVOS_EXCLUSAO_OBRA, 'sem_resposta'];
  return {
    total: motivos.length,
    porMotivo: ordem
      .filter((m) => (contagem.get(m) ?? 0) > 0)
      .map((m) => ({ motivo: m, rotulo: m === 'sem_resposta' ? 'Não informou' : ROTULO_MOTIVO_EXCLUSAO_OBRA[m], quantidade: contagem.get(m) ?? 0 }))
      .sort((a, b) => b.quantidade - a.quantidade),
  };
}
