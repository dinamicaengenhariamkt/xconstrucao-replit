'use client';

import { useState, type ComponentType, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  RiArrowRightSLine,
  RiBuilding4Fill,
  RiBuilding4Line,
  RiDashboardFill,
  RiDashboardLine,
  RiLogoutBoxRLine,
  RiMenuLine,
  RiPriceTag3Line,
  RiSettings3Line,
  RiSmartphoneLine,
  RiStore2Fill,
  RiStore2Line,
  RiTeamFill,
  RiTeamLine,
  RiUserLine,
} from 'react-icons/ri';
import { useAuth } from '@features/auth/hooks/use-auth';
import { usePerfilPlano } from '@features/planos/ui/use-planos';
import { InstalarAppDialog } from '@features/pwa/components/InstalarAppDialog';
import { useInstalarApp } from '@features/pwa/lib/use-instalar-app';
import { XGESTAO_HOME } from '@features/xgestao/routes';
import { SeletorTemaBotoes } from '@features/xgestao/tema/SeletorTemaMenu';
import { Avatar, AvatarFallback, AvatarImage } from '@shared/components/ui/avatar';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@shared/components/ui/sheet';
import { cn } from '@shared/lib/utils';

type Icone = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;

const ITENS: Array<{ titulo: string; url: string; icone: Icone; iconeAtivo: Icone }> = [
  { titulo: 'Início', url: '/xgestao/dashboard', icone: RiDashboardLine, iconeAtivo: RiDashboardFill },
  { titulo: 'Obras', url: '/xgestao/obras', icone: RiBuilding4Line, iconeAtivo: RiBuilding4Fill },
  { titulo: 'Equipe', url: '/xgestao/equipe', icone: RiTeamLine, iconeAtivo: RiTeamFill },
  { titulo: 'Fornecedores', url: '/xgestao/fornecedores', icone: RiStore2Line, iconeAtivo: RiStore2Fill },
];

const CLASSE_ITEM =
  'flex min-w-0 flex-1 touch-manipulation flex-col items-center justify-center gap-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary';

function Conteudo({ titulo, icone: IconeItem, ativo }: { titulo: string; icone: Icone; ativo: boolean }) {
  return (
    <>
      <span className={cn('flex h-7 w-14 items-center justify-center rounded-full transition-colors', ativo && 'bg-primary/10')}>
        <IconeItem className={cn('size-5', ativo ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
      </span>
      <span
        className={cn(
          'text-[10px] leading-none min-[360px]:text-[11px]',
          ativo ? 'font-bold text-foreground' : 'font-medium text-muted-foreground',
        )}
      >
        {titulo}
      </span>
    </>
  );
}

/**
 * Navegação do xgestão no celular (10/12/2026), no navegador ou no app instalado:
 * barra fixa embaixo com as telas principais e "Mais" para o resto. Substitui a
 * gaveta lateral, que pedia dois toques a cada troca de tela. Vale também para o
 * iPad em pé (até 1023 px); a partir de 1024 px aparece o menu lateral de sempre.
 */
export function BarraInferior({ isOwner, podeVerFornecedores }: { isOwner: boolean; podeVerFornecedores: boolean }) {
  const pathname = usePathname();
  const [maisAberto, setMaisAberto] = useState(false);
  const [instalarAberto, setInstalarAberto] = useState(false);

  const itens = ITENS.filter((item) =>
    (isOwner || item.url !== '/xgestao/equipe') && (podeVerFornecedores || item.url !== '/xgestao/fornecedores'));
  const noMais = pathname.startsWith('/xgestao/configuracoes') || pathname.startsWith('/xgestao/planos');

  return (
    <>
      <nav
        aria-label="Navegação principal"
        data-barra-inferior
        className="shrink-0 border-t border-gray-100 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden dark:border-border dark:bg-background"
      >
        <div className="flex h-16">
          {itens.map((item) => {
            const ativo = pathname === item.url || pathname.startsWith(`${item.url}/`);
            return (
              <Link
                key={item.url}
                href={item.url}
                aria-current={ativo ? 'page' : undefined}
                className={CLASSE_ITEM}
                onClick={() => {
                  // Tocar na tela em que já está volta ao topo, como nos aplicativos.
                  if (pathname === item.url) {
                    document.querySelector('[data-app="xgestao"] main')?.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
              >
                <Conteudo titulo={item.titulo} icone={ativo ? item.iconeAtivo : item.icone} ativo={ativo} />
              </Link>
            );
          })}
          <button
            type="button"
            className={CLASSE_ITEM}
            aria-haspopup="dialog"
            aria-expanded={maisAberto}
            onClick={() => setMaisAberto(true)}
            data-testid="xgestao-barra-mais"
          >
            <Conteudo titulo="Mais" icone={RiMenuLine} ativo={noMais || maisAberto} />
          </button>
        </div>
      </nav>

      <Sheet open={maisAberto} onOpenChange={setMaisAberto}>
        <SheetContent
          side="bottom"
          data-testid="xgestao-menu-mais"
          className="max-h-[85dvh] overflow-y-auto rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] data-[state=closed]:duration-200 data-[state=open]:duration-300 md:mx-auto md:max-w-lg lg:hidden"
        >
          <MenuMais
            isOwner={isOwner}
            fechar={() => setMaisAberto(false)}
            instalar={() => {
              setMaisAberto(false);
              setInstalarAberto(true);
            }}
          />
        </SheetContent>
      </Sheet>
      <InstalarAppDialog open={instalarAberto} onOpenChange={setInstalarAberto} />
    </>
  );
}

function Linha({ icone: IconeItem, children, detalhe }: { icone: Icone; children: ReactNode; detalhe?: string }) {
  return (
    <>
      <IconeItem className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="flex-1 text-sm font-medium">{children}</span>
      {detalhe && <span className="truncate text-xs text-muted-foreground">{detalhe}</span>}
      <RiArrowRightSLine className="size-5 shrink-0 text-muted-foreground" aria-hidden />
    </>
  );
}

const CLASSE_LINHA =
  'flex min-h-12 w-full items-center gap-3 px-4 text-left text-foreground outline-none transition-colors active:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary';

function MenuMais({ isOwner, fechar, instalar }: { isOwner: boolean; fechar: () => void; instalar: () => void }) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { data: plano } = usePerfilPlano('xgestao', { enabled: isOwner });
  const { plataforma, comoApp } = useInstalarApp();
  const nome = user?.name || 'Empreiteiro';

  const sair = async () => {
    const { redirect } = await logout({ persona: 'xgestao', next: XGESTAO_HOME });
    router.push(redirect);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 pr-10">
        <Avatar className="size-12 border border-border-light">
          {user?.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback className="bg-primary text-sm font-bold text-primary-foreground">
            {nome.slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <SheetTitle className="truncate text-base">{nome}</SheetTitle>
          <SheetDescription className="truncate text-xs">{user?.email ?? 'Conta xgestão'}</SheetDescription>
        </div>
      </div>

      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
        <Link href="/xgestao/configuracoes?tab=perfil" onClick={fechar} className={CLASSE_LINHA}>
          <Linha icone={RiUserLine}>Meu perfil</Linha>
        </Link>
        {isOwner && (
          <Link href="/xgestao/configuracoes?tab=plano" onClick={fechar} className={CLASSE_LINHA}>
            <Linha icone={RiPriceTag3Line} detalhe={plano?.catalogo.nome}>Plano e uso</Linha>
          </Link>
        )}
        <Link href="/xgestao/configuracoes" onClick={fechar} className={CLASSE_LINHA}>
          <Linha icone={RiSettings3Line}>Configurações</Linha>
        </Link>
        {plataforma && !comoApp && (
          <button type="button" onClick={instalar} className={CLASSE_LINHA} data-testid="xgestao-mais-instalar-app">
            <Linha icone={RiSmartphoneLine}>Instalar app</Linha>
          </button>
        )}
      </div>

      <SeletorTemaBotoes />

      <button
        type="button"
        onClick={sair}
        data-testid="xgestao-mais-sair"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold text-destructive outline-none transition-colors active:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-primary"
      >
        <RiLogoutBoxRLine className="size-5" aria-hidden />
        Sair
      </button>
    </div>
  );
}
