'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@shared/lib/utils';
import type { StatsCardBadgeVariant, StatsCardProps } from '@features/shared/components/StatsCard/types';

// Card de indicador do xgestão (painel do empreiteiro e admin xgestão). Nasceu como
// cópia do StatsCard, que é compartilhado com o marketplace e fica intacto. Aqui:
// - um hover só, igual em todas as telas: sobe 2px, sombra leve, borda um tom mais
//   escura e a linha fina no topo. Sem escurecer o fundo (era cinza sobre cinza);
// - o valor diminui pelo tamanho do texto E pela largura do próprio card
//   (container query), então "R$ 5.000.000.000,00" cabe num card estreito.
const BADGE_CLASSES: Record<StatsCardBadgeVariant, string> = {
  primary: 'text-primary bg-primary/10',
  success: 'text-[#22846D] bg-[#22846D]/10 dark:text-emerald-300 dark:bg-emerald-900/30',
  warning: 'text-amber-600 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-300',
  error: 'text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300',
  info: 'text-blue-600 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-300',
  neutral: 'text-gray-400 bg-gray-50 dark:bg-muted dark:text-muted-foreground',
  blue: 'text-blue-600 bg-blue-50',
  amber: 'text-amber-600 bg-amber-50',
  red: 'text-red-600 bg-red-50',
};

/** Superfície comum dos cards do xgestão: fundo do card, borda visível no claro, sombra leve. */
export const CLASSE_SUPERFICIE_CARD = 'rounded-xl border border-card-border bg-card text-card-foreground shadow-sm';

/** Hover único dos cards de indicador (links ou não). */
export const CLASSE_HOVER_CARD =
  'transition-[border-color,box-shadow,transform] duration-200 hover:border-gray-300 hover:shadow-md motion-safe:hover:-translate-y-0.5 dark:hover:border-slate-500';

/**
 * Tamanho do valor. Pelo texto: até "R$ 999.999,99" o tamanho cheio, milhões um
 * passo abaixo, bilhões dois. Pela largura do card (`@container` na raiz): em card
 * com menos de 16rem desce mais um passo. Se ainda não couber, quebra.
 */
export function classeTamanhoValor(valor: string | number, compact = false): string {
  const tamanho = String(valor).length;
  if (tamanho <= 13) return compact ? 'text-2xl @max-3xs:text-xl' : 'text-3xl @max-3xs:text-2xl';
  if (tamanho <= 17) return compact ? 'text-xl @max-3xs:text-lg' : 'text-2xl @max-3xs:text-xl';
  return compact ? 'text-lg @max-3xs:text-base' : 'text-xl @max-3xs:text-lg';
}

interface IndicadorCardProps extends StatsCardProps {
  /** Linha de apoio abaixo do valor (ex.: "entre quem já terminou o teste"). */
  descricao?: ReactNode;
}

export function IndicadorCard({
  label,
  value,
  icon: Icon,
  iconBgColor,
  badge,
  href,
  testId,
  compact = false,
  descricao,
}: IndicadorCardProps) {
  const conteudo = (
    <>
      {/* Linha fina no topo, só no hover. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-primary/70 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
      {/* XG60 — brilho interno no hover, igual aos cartões dos detalhes da obra. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/[0.04] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
      {href && (
        <span aria-hidden className="pointer-events-none absolute bottom-4 right-4 text-primary opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100">
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d="M16.172 11l-5.364-5.364 1.414-1.414L20 12l-7.778 7.778-1.414-1.414L16.172 13H4v-2z" /></svg>
        </span>
      )}
      <div className="flex items-start justify-between gap-2">
        <div className={cn('rounded-lg p-2.5', iconBgColor)}>
          <Icon className="size-5" aria-hidden />
        </div>
        {badge && (
          <span
            className={cn(
              'rounded-full px-2 py-1 text-right text-xs font-bold',
              BADGE_CLASSES[badge.variant] ?? BADGE_CLASSES.neutral,
            )}
          >
            {badge.label}
          </span>
        )}
      </div>
      <p className="mt-4 text-sm font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-1 font-extrabold leading-tight tabular-nums text-gray-900 [overflow-wrap:anywhere] dark:text-foreground',
          classeTamanhoValor(value, compact),
        )}
        data-testid={testId ? `${testId}-valor` : undefined}
      >
        {value}
      </p>
      {descricao && <p className="mt-1 text-xs text-muted-foreground">{descricao}</p>}
    </>
  );

  const classes = cn(
    'group @container relative block h-full min-w-0 overflow-hidden p-5',
    CLASSE_SUPERFICIE_CARD,
    CLASSE_HOVER_CARD,
    href && 'cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
  );

  return href ? (
    <Link href={href} className={classes} data-testid={testId}>
      {conteudo}
    </Link>
  ) : (
    <div className={classes} data-testid={testId}>
      {conteudo}
    </div>
  );
}
