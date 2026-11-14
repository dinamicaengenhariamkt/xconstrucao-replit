'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useCallback } from 'react';
import type { IconType } from 'react-icons';
import { RiLogoutBoxRLine } from 'react-icons/ri';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@shared/components/ui/sidebar';
import { Separator } from '@shared/components/ui/separator';

export interface PainelItemMenu {
  title: string;
  url: string;
  icon: IconType;
}

export interface PainelSidebarProps {
  inicio: string;
  /** Rótulo abaixo da logo (ex.: "Área xgestão"). */
  area: string;
  itens: PainelItemMenu[];
  itensRodape: PainelItemMenu[];
  ativo: (url: string) => boolean;
  /** Entra no rodapé antes dos itens (cartão do plano, "Instalar app"). */
  antesDoRodape?: ReactNode;
  onSair: () => void;
  testIdSair: string;
}

const CLASSE_ATIVO = 'bg-[#f3f7f8] font-semibold dark:bg-card';

/** Menu lateral do xgestão, o mesmo no painel do empreiteiro e no admin xgestão. */
export function PainelSidebar({ inicio, area, itens, itensRodape, ativo, antesDoRodape, onSair, testIdSair }: PainelSidebarProps) {
  // No celular o menu é uma gaveta: ao tocar num item ela fecha, para ficar claro que a tela mudou.
  const { isMobile, setOpenMobile } = useSidebar();
  const fecharNoCelular = useCallback(() => {
    if (isMobile) setOpenMobile(false);
  }, [isMobile, setOpenMobile]);

  return (
    <Sidebar className="bg-[#FAFAFA] dark:bg-background">
      <SidebarHeader className="p-6 pb-4">
        <Link onClick={fecharNoCelular} href={inicio} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <div className="flex cursor-pointer items-center">
            <Image
              src="/images/logo-xconstrucao-horizontal-01.png"
              alt="XConstrução"
              width={160}
              height={48}
              className="h-12 w-auto dark:invert"
              priority
            />
          </div>
        </Link>
        <div className="mt-3 px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{area}</div>
      </SidebarHeader>

      <SidebarContent className="px-4">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {itens.map((item) => {
                const atual = ativo(item.url);
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      asChild
                      isActive={atual}
                      className={`transition-colors duration-150 ${atual ? CLASSE_ATIVO : ''}`}
                    >
                      <Link onClick={fecharNoCelular} href={item.url}>
                        <item.icon className="size-5" />
                        <span className="text-sm">{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SidebarMenu>
          {antesDoRodape}
          {itensRodape.map((item) => {
            const atual = ativo(item.url);
            return (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton
                  asChild
                  isActive={atual}
                  className={`transition-colors duration-150 ${atual ? CLASSE_ATIVO : ''}`}
                >
                  <Link onClick={fecharNoCelular} href={item.url}>
                    <item.icon className="size-4" />
                    <span className="text-sm font-medium">{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
          <Separator className="my-2" />
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={onSair}
              data-testid={testIdSair}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <RiLogoutBoxRLine className="size-4" />
              <span className="text-sm font-medium">Sair</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
