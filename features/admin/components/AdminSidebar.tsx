'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@features/auth/hooks/use-auth';
import { useCallback, useMemo } from 'react';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from '@shared/components/ui/sidebar';
import { RiLogoutBoxRLine, RiSettings3Line } from 'react-icons/ri';
import { Separator } from '@shared/components/ui/separator';
import Image from 'next/image';
import {
  ADMIN_NAV_ITEMS,
  ADMIN_BOTTOM_NAV_ITEMS,
} from '../constants';
import {
  getAdminNavigationContext,
  getAdminLogoutOptions,
  getVisibleAdminNavigationItems,
} from '../navigation-context';
import { PainelSidebar } from '@features/xgestao/components/painel/PainelSidebar';
import { InstalarAppMenuItem } from '@features/pwa/components/InstalarAppMenuItem';
import { rotuloNoAdminXgestao } from '@features/xgestao/admin/lib/menu-admin';

const CONFIGURACOES_XGESTAO = { title: 'Configurações', url: '/admin/xgestao/configuracoes', icon: RiSettings3Line };

export function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, user } = useAuth();

  // No celular o menu é uma gaveta: ao tocar num item ela fecha, para ficar claro que a tela mudou.
  const { isMobile, setOpenMobile } = useSidebar();
  const fecharNoCelular = useCallback(() => {
    if (isMobile) setOpenMobile(false);
  }, [isMobile, setOpenMobile]);

  // XG06 — o shell visual segue o produto aberto, enquanto a autorização segue
  // o escopo do ator. Um admin global em /admin/xgestao vê o menu enxuto, mas
  // continua podendo voltar explicitamente ao marketplace.
  const navigationContext = useMemo(
    () => getAdminNavigationContext(user, pathname),
    [user, pathname],
  );
  const { isXgestao } = navigationContext;

  const handleLogout = useCallback(async () => {
    const { redirect } = await logout(getAdminLogoutOptions(navigationContext));
    router.push(redirect);
  }, [logout, navigationContext, router]);

  const navItems = useMemo(
    () => getVisibleAdminNavigationItems(ADMIN_NAV_ITEMS, navigationContext),
    [navigationContext],
  );
  // No admin xgestão o rodapé ganha as Configurações do próprio xgestão; as da
  // plataforma (/admin/configuracoes) seguem só no menu do marketplace.
  const bottomNavItems = useMemo(() => {
    const visiveis = getVisibleAdminNavigationItems(ADMIN_BOTTOM_NAV_ITEMS, navigationContext);
    return isXgestao ? [...visiveis, CONFIGURACOES_XGESTAO] : visiveis;
  }, [navigationContext, isXgestao]);

  // Best-match sobre a lista JÁ FILTRADA — senão o realce cairia em item que o
  // usuário não enxerga.
  const activeUrl = useMemo(() => {
    const all = [...navItems, ...bottomNavItems];
    return (
      all
        .filter((i) => pathname === i.url || pathname.startsWith(`${i.url}/`))
        .sort((a, b) => b.url.length - a.url.length)[0]?.url ?? null
    );
  }, [pathname, navItems, bottomNavItems]);

  const isActive = (url: string): boolean => url === activeUrl;

  // Admin do xgestão usa o mesmo menu lateral do painel do empreiteiro. O do marketplace segue abaixo, sem mudança.
  if (isXgestao) {
    return (
      <PainelSidebar
        inicio="/admin/xgestao"
        area="Admin xgestão"
        itens={navItems.map((item) => ({ ...item, title: rotuloNoAdminXgestao(item) }))}
        itensRodape={bottomNavItems}
        ativo={isActive}
        antesDoRodape={<InstalarAppMenuItem destino="na administração do xgestão" />}
        onSair={handleLogout}
        testIdSair="admin-sidebar-logout"
      />
    );
  }

  return (
    <Sidebar className="bg-[#FAFAFA] dark:bg-background">
      <SidebarHeader className="p-6">
        <Link onClick={fecharNoCelular} href={isXgestao ? '/admin/xgestao' : '/admin/financeiro'}>
          <div className="flex items-center cursor-pointer">
            <Image
              src="/images/logo-xconstrucao-horizontal-01.png"
              alt="XConstrução"
              width={160}
              height={48}
              className="h-12 w-auto dark:invert"
            />
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-4">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item.url)}
                    className={
                      // PRD 55 (A1) — no xgestão o item ativo perde a barra saliente, como no
                      // painel do empreiteiro. O admin do marketplace fica como está.
                      isActive(item.url)
                        ? isXgestao
                          ? 'bg-[#f3f7f8] font-semibold transition-colors duration-150 dark:bg-card'
                          : 'bg-[#f3f7f8] dark:bg-gray-800 border-r-3 border-primary font-semibold'
                        : ''
                    }
                  >
                    <Link onClick={fecharNoCelular} href={item.url}>
                      <item.icon className="w-5 h-5" />
                      <span className="text-sm">{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-4">
        <SidebarMenu>
          {bottomNavItems.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton asChild>
                <Link onClick={fecharNoCelular} href={item.url}>
                  <item.icon className="w-4 h-4" />
                  <span className="text-sm font-medium">{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
          <Separator className="my-2" />
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={handleLogout}
              data-testid="admin-sidebar-logout"
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
            >
              <RiLogoutBoxRLine className="w-4 h-4" />
              <span className="text-sm font-medium">Sair</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
