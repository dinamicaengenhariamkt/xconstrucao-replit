'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  RiDeleteBinLine,
  RiEditLine,
  RiEyeLine,
  RiPauseCircleLine,
  RiPlayCircleLine,
  RiUserUnfollowLine,
} from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/components/ui/tooltip';
import { cn } from '@shared/lib/utils';

/**
 * XG60 (01/01/2027) — acabamento visual do xgestão num lugar só.
 *
 * - `CARTAO_HOVER`: cartão clicável ou de lista. Sobe 2px, ganha sombra e a
 *   borda pega a cor primária. Sem movimento para quem pediu menos animação.
 * - `CARTAO_DESTAQUE`: o degradê diagonal do "Vagas do plano", para os
 *   cartões grandes (detalhes da obra, equipe, localização, links).
 * - `BotaoAcao`: o mesmo conjunto de ações em Equipe, Fornecedores e na obra.
 * - `TrocaSuave` / `ItemLista`: filtro e aba trocam com fade, sem piscar.
 */
export const CARTAO_HOVER =
  'transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5 motion-reduce:transition-none motion-reduce:hover:translate-y-0';

/** Cartão clicável: hover + faixa colorida no topo + foco visível. */
export const CARTAO_CLICAVEL = cn(
  CARTAO_HOVER,
  'group relative cursor-pointer overflow-hidden before:absolute before:inset-x-0 before:top-0 before:h-1 before:origin-left before:scale-x-0 before:bg-primary before:transition-transform before:duration-300 hover:before:scale-x-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 motion-reduce:before:transition-none',
);

export const CARTAO_DESTAQUE =
  'relative overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.07] via-white to-white shadow-sm dark:from-primary/15 dark:via-card dark:to-card';

type TipoAcao = 'editar' | 'desativar' | 'reativar' | 'excluir' | 'remover' | 'detalhes';

const ACOES: Record<TipoAcao, { Icone: typeof RiEditLine; rotulo: string; classe: string }> = {
  editar: { Icone: RiEditLine, rotulo: 'Editar', classe: 'text-foreground hover:bg-muted' },
  detalhes: { Icone: RiEyeLine, rotulo: 'Ver detalhes', classe: 'text-foreground hover:bg-muted' },
  desativar: {
    Icone: RiPauseCircleLine,
    rotulo: 'Desativar',
    classe: 'border-amber-200 text-amber-700 hover:bg-amber-50 hover:text-amber-800 dark:border-amber-900/50 dark:text-amber-300 dark:hover:bg-amber-950/30',
  },
  reativar: {
    Icone: RiPlayCircleLine,
    rotulo: 'Reativar',
    classe: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-900/50 dark:text-emerald-300 dark:hover:bg-emerald-950/30',
  },
  excluir: {
    Icone: RiDeleteBinLine,
    rotulo: 'Excluir',
    classe: 'border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30',
  },
  remover: {
    Icone: RiUserUnfollowLine,
    rotulo: 'Remover acesso',
    classe: 'border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30',
  },
};

/**
 * Ação de cartão. No computador mostra ícone + texto; no celular só o ícone,
 * com o texto no tooltip e no `aria-label`. `dica` explica o efeito.
 */
export function BotaoAcao({
  tipo,
  onClick,
  disabled,
  rotulo,
  dica,
  carregando,
  testId,
  sempreComTexto = false,
}: {
  tipo: TipoAcao;
  onClick: () => void;
  disabled?: boolean;
  rotulo?: string;
  dica?: string;
  carregando?: string | false;
  testId?: string;
  sempreComTexto?: boolean;
}) {
  const a = ACOES[tipo];
  const texto = carregando || rotulo || a.rotulo;
  const botao = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      aria-label={texto}
      className={cn('h-8 gap-1.5 px-2.5 text-xs font-semibold', a.classe)}
      data-testid={testId}
    >
      <a.Icone className="size-4" aria-hidden />
      <span className={sempreComTexto ? undefined : 'hidden sm:inline'}>{texto}</span>
    </Button>
  );
  if (!dica) return botao;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* span: tooltip continua funcionando com o botão desabilitado. */}
        <span className="inline-flex">{botao}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-center">{dica}</TooltipContent>
    </Tooltip>
  );
}

/** Conteúdo que troca com fade quando `chave` muda (aba, filtro). */
export function TrocaSuave({ chave, children, className }: { chave: string; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={chave}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/** Item de lista que entra e sai deslizando, sem piscar o resto. */
export function ItemLista({ id, children, className, testId }: { id: string; children: ReactNode; className?: string; testId?: string }) {
  return (
    <motion.div
      key={id}
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className={className}
      data-testid={testId}
    >
      {children}
    </motion.div>
  );
}

/** Ícone de informação com tooltip, para explicar um título ou chip. */
export function Dica({ texto, rotulo = 'Mais informações' }: { texto: string; rotulo?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={rotulo}
          className="inline-flex size-4 cursor-help items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
            <path d="M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10Zm0-2a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM11 7h2v2h-2V7Zm0 4h2v6h-2v-6Z" />
          </svg>
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{texto}</TooltipContent>
    </Tooltip>
  );
}

export { AnimatePresence };
