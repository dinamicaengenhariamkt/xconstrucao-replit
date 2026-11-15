import Link from 'next/link';
import type { ReactNode } from 'react';
import { RiArrowLeftLine } from 'react-icons/ri';
import { cn } from '@shared/lib/utils';

/**
 * Título e subtítulo padrão das telas do xgestão (painel do empreiteiro e admin xgestão).
 * O PageHeader compartilhado (text-5xl) segue igual no marketplace; aqui o título é
 * um passo menor e igual em todas as telas: 2xl no celular, 3xl a partir do tablet.
 */
export const CLASSE_TITULO_PAGINA =
  'text-2xl font-extrabold tracking-tight text-gray-900 [overflow-wrap:anywhere] sm:text-3xl dark:text-foreground';
export const CLASSE_SUBTITULO_PAGINA = 'mt-1 max-w-3xl text-sm text-muted-foreground sm:text-base';

interface CabecalhoPaginaProps {
  titulo: ReactNode;
  subtitulo?: ReactNode;
  /** Botões à direita do título (quebram para baixo no celular). */
  acoes?: ReactNode;
  /** Link "voltar" acima do título. */
  voltar?: { href: string; rotulo: string };
  /** Selos ao lado do título (situação, plano). */
  selos?: ReactNode;
  className?: string;
  testId?: string;
}

export function CabecalhoPagina({ titulo, subtitulo, acoes, voltar, selos, className, testId }: CabecalhoPaginaProps) {
  return (
    <header className={cn('min-w-0', className)} data-testid={testId}>
      {voltar && (
        <Link
          href={voltar.href}
          className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <RiArrowLeftLine aria-hidden /> {voltar.rotulo}
        </Link>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className={CLASSE_TITULO_PAGINA}>{titulo}</h1>
            {selos}
          </div>
          {subtitulo && <p className={CLASSE_SUBTITULO_PAGINA}>{subtitulo}</p>}
        </div>
        {acoes && <div className="flex shrink-0 flex-wrap items-center gap-2">{acoes}</div>}
      </div>
    </header>
  );
}
