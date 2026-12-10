/** Um pouco acima do mínimo do servidor (1,5 s em `anti-bot.ts`), que arredonda a hora para o segundo. */
export const TEMPO_MINIMO_MS = 1_700;
/** Abaixo do limite de 1 h do servidor. */
const IDADE_MAXIMA_MS = 50 * 60 * 1000;

/** Há quanto tempo o formulário está aberto, dentro do que o servidor aceita. */
export function idadeDeclarada(abertoHaMs: number): number {
  if (!Number.isFinite(abertoHaMs)) return TEMPO_MINIMO_MS;
  return Math.round(Math.min(Math.max(abertoHaMs, TEMPO_MINIMO_MS), IDADE_MAXIMA_MS));
}
