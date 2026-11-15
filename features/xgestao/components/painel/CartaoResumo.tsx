import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@shared/lib/utils';
import { CLASSE_HOVER_CARD, CLASSE_SUPERFICIE_CARD, classeTamanhoValor } from './IndicadorCard';

interface CartaoResumoProps {
  rotulo: string;
  valor: string | number;
  nota?: ReactNode;
  href?: string;
  testId?: string;
  /** Vai no <p> do valor (testes leem o número cru). */
  dataValor?: string | number;
}

/**
 * Card de resumo sem ícone (rótulo, número e uma nota), com a mesma superfície e o
 * mesmo hover do IndicadorCard. Usado nos atalhos do dashboard do admin xgestão.
 */
export function CartaoResumo({ rotulo, valor, nota, href, testId, dataValor }: CartaoResumoProps) {
  const conteudo = (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-primary/70 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
      <p className="text-sm font-medium text-muted-foreground">{rotulo}</p>
      <p
        className={cn(
          'mt-1 font-extrabold leading-tight tabular-nums text-gray-900 [overflow-wrap:anywhere] dark:text-foreground',
          classeTamanhoValor(valor, true),
        )}
        data-valor={dataValor}
      >
        {valor}
      </p>
      {nota && <p className="mt-1 text-xs text-muted-foreground">{nota}</p>}
    </>
  );
  const classes = cn(
    'group @container relative block min-w-0 overflow-hidden p-5',
    CLASSE_SUPERFICIE_CARD,
    CLASSE_HOVER_CARD,
    href && 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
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
