'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { RiRocketLine } from 'react-icons/ri';
import { useAuth } from '@features/auth/hooks/use-auth';
import { usePerfilPlano } from '@features/planos/ui/use-planos';
import { SidebarMenuItem, useSidebar } from '@shared/components/ui/sidebar';
import { XGESTAO_BOTTOM_NAV_ITEMS, XGESTAO_NAV_ITEMS } from '../constants';
import { XGESTAO_HOME } from '@features/xgestao/routes';
import { InstalarAppMenuItem } from '@features/pwa/components/InstalarAppMenuItem';
import { PainelSidebar } from './painel/PainelSidebar';

export function XGestaoSidebar({
  isOwner,
  podeVerFornecedores = isOwner,
}: {
  isOwner: boolean;
  podeVerFornecedores?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout } = useAuth();
  const { data: plano } = usePerfilPlano('xgestao', { enabled: isOwner });
  const { isMobile, setOpenMobile } = useSidebar();

  const handleLogout = useCallback(async () => {
    const { redirect } = await logout({ persona: 'xgestao', next: XGESTAO_HOME });
    router.push(redirect);
  }, [logout, router]);

  const isActive = (url: string) =>
    url === '/xgestao/dashboard'
      ? pathname === url
      : pathname.startsWith(url);

  return (
    <PainelSidebar
      inicio="/xgestao/dashboard"
      area="Área xgestão"
      itens={XGESTAO_NAV_ITEMS.filter((item) =>
        (isOwner || item.url !== '/xgestao/equipe') &&
        (podeVerFornecedores || item.url !== '/xgestao/fornecedores'))}
      itensRodape={XGESTAO_BOTTOM_NAV_ITEMS}
      ativo={isActive}
      onSair={handleLogout}
      testIdSair="xgestao-sidebar-logout"
      antesDoRodape={
        <>
          {isOwner && <SidebarMenuItem>
            <Link
              onClick={() => isMobile && setOpenMobile(false)}
              href="/xgestao/configuracoes?tab=plano"
              data-testid="xgestao-sidebar-upgrade"
              className={[
                'mb-2 flex items-start gap-2 rounded-xl border p-3 transition-colors',
                plano?.plano === 'enterprise' || plano?.plano === 'premium'
                  ? 'border-border bg-background hover:bg-muted'
                  : 'border-primary/25 bg-primary/5 hover:bg-primary/10',
              ].join(' ')}
            >
              <RiRocketLine className="mt-0.5 size-4 shrink-0 text-primary" />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-foreground">
                  {plano?.catalogo.nome ?? 'Plano xgestão'}
                </span>
                <span className="mt-0.5 block text-[10px] leading-tight text-muted-foreground">
                  {plano?.somenteLeitura ? 'Assine para voltar a editar' : 'Veja opções e limites'}
                </span>
              </span>
            </Link>
          </SidebarMenuItem>}
          <InstalarAppMenuItem />
        </>
      }
    />
  );
}
