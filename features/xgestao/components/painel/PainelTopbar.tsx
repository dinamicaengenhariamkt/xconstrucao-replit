'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import { RiLogoutBoxRLine, RiMenuLine } from 'react-icons/ri';
import { Avatar, AvatarFallback, AvatarImage } from '@shared/components/ui/avatar';
import { SidebarTrigger } from '@shared/components/ui/sidebar';
import { cn } from '@shared/lib/utils';
import { SeletorTemaMenu } from '@features/xgestao/tema/SeletorTemaMenu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';

export interface PainelTopbarProps {
  /** Linha de baixo do título, ao lado do menu (ex.: "Gestão das suas próprias obras"). */
  subtitulo: string;
  usuario: { name?: string | null; email?: string | null; avatarUrl?: string | null } | null | undefined;
  /** Nome usado quando o usuário ainda não carregou. */
  nomePadrao: string;
  /** Quem é a pessoa neste painel; aparece só ao abrir o menu (ex.: "Conta xgestão"). */
  contexto: string;
  /** Selo do plano, só no menu aberto. */
  selo?: string;
  /** Itens do menu entre o cabeçalho e o tema. */
  itens?: ReactNode;
  onSair: () => void;
  testIdSair: string;
  /** No celular e no tablet em pé a navegação fica na barra de baixo: sai o botão do menu e entra a logo. */
  comBarraInferior?: boolean;
}

/**
 * Barra de cima do xgestão, a mesma no painel do empreiteiro e no admin xgestão:
 * menu, título e, à direita, só o nome e a foto. O resto fica no menu da conta.
 */
export function PainelTopbar({
  subtitulo,
  usuario,
  nomePadrao,
  contexto,
  selo,
  itens,
  onSair,
  testIdSair,
  comBarraInferior = false,
}: PainelTopbarProps) {
  const nome = usuario?.name || nomePadrao;
  const iniciais = nome.slice(0, 2).toUpperCase();
  return (
    <header
      className={cn(
        'sticky top-0 z-10 flex h-20 shrink-0 items-center justify-between border-b border-gray-100 bg-white/80 px-4 py-2 backdrop-blur-md md:px-12 dark:border-border dark:bg-background/80',
        comBarraInferior && 'max-lg:h-16',
      )}
    >
      <div className={cn('flex min-w-0 items-center gap-4', comBarraInferior && 'max-lg:gap-3')}>
        <SidebarTrigger icon={RiMenuLine} className={comBarraInferior ? 'max-lg:hidden' : undefined} />
        {comBarraInferior && (
          <Image
            src="/images/logo-xconstrucao-horizontal-01.png"
            alt="XConstrução"
            width={160}
            height={48}
            className="h-9 w-auto lg:hidden dark:invert"
            loading="eager"
          />
        )}
        <div className={comBarraInferior ? 'max-lg:border-l max-lg:border-border max-lg:pl-3' : undefined}>
          <p className="text-sm font-bold text-gray-900 dark:text-foreground">xgestão</p>
          <p className="hidden text-xs text-muted-foreground sm:block">{subtitulo}</p>
        </div>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-3 rounded-xl p-1.5 text-left outline-none transition-colors hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-muted"
            aria-label="Abrir menu da conta"
          >
            <span className="hidden max-w-48 truncate text-sm font-bold text-gray-900 sm:block dark:text-foreground">
              {nome}
            </span>
            <Avatar className="size-10 border border-border-light">
              {usuario?.avatarUrl && <AvatarImage src={usuario.avatarUrl} alt={nome} />}
              <AvatarFallback className="bg-primary text-sm font-bold text-primary-foreground">{iniciais}</AvatarFallback>
            </Avatar>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
            <span className="text-sm font-semibold">{nome}</span>
            {usuario?.email && <span className="truncate text-xs font-normal text-muted-foreground">{usuario.email}</span>}
            <span className="mt-1 text-[11px] font-medium text-muted-foreground" data-testid="painel-conta-contexto">
              {contexto}
            </span>
            {selo && (
              <span
                className="mt-1 inline-flex w-fit rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary"
                data-testid="painel-conta-plano"
              >
                {selo}
              </span>
            )}
          </DropdownMenuLabel>
          {itens && (
            <>
              <DropdownMenuSeparator />
              {itens}
            </>
          )}
          <SeletorTemaMenu />
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={onSair}
            data-testid={testIdSair}
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <RiLogoutBoxRLine className="mr-2 size-4" />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
