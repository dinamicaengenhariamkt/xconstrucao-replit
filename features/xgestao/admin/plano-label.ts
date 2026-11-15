/** Nome de cada tier do xgestão nas telas e exportações do admin. */
const TIER_LABEL: Record<string, string> = {
  free: 'Somente leitura',
  pro: 'Basic anterior',
  enterprise: 'Pro anterior',
  basic: 'Basic',
  basic_plus: 'Basic Plus',
  premium: 'Premium',
};

export function tierLabel(tier: string): string {
  return TIER_LABEL[tier] ?? tier;
}

/** Planos vendidos hoje, na ordem em que aparecem nas telas do admin. */
export const PLANOS_VIGENTES = ['basic', 'basic_plus', 'premium'] as const;

/**
 * Planos a mostrar numa distribuição: os três vigentes sempre; os antigos
 * (`pro`, `enterprise`) só se ainda houver alguém neles, para a conta fechar.
 * "Somente leitura" fica de fora: já tem card próprio ("Sem plano ativo").
 */
export function planosNaDistribuicao(distribuicao: Partial<Record<string, number>>): string[] {
  const antigos = ['pro', 'enterprise'].filter((tier) => (distribuicao[tier] ?? 0) > 0);
  return [...PLANOS_VIGENTES, ...antigos];
}
