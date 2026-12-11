'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { RiPriceTag3Line, RiSettings3Line, RiTeamLine, RiUserLine } from 'react-icons/ri';
import { useAuth } from '@features/auth/hooks/use-auth';
import { usePerfilPlano } from '@features/planos/ui/use-planos';
import { XGESTAO_HOME } from '@features/xgestao/routes';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import { PainelTopbar } from './painel/PainelTopbar';

export function XGestaoTopbar({ isOwner }: { isOwner: boolean }) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { data: plano } = usePerfilPlano('xgestao', { enabled: isOwner });

  const handleLogout = useCallback(async () => {
    const { redirect } = await logout({ persona: 'xgestao', next: XGESTAO_HOME });
    router.push(redirect);
  }, [logout, router]);

  return (
    <PainelTopbar
      comBarraInferior
      subtitulo="Gestão das suas próprias obras"
      usuario={user}
      nomePadrao="Empreiteiro"
      contexto="Conta xgestão"
      selo={plano?.catalogo.nome ?? (isOwner ? 'Plano xgestão' : 'Membro da equipe')}
      onSair={handleLogout}
      testIdSair="xgestao-topbar-logout"
      itens={
        <>
          <DropdownMenuItem onClick={() => router.push('/xgestao/configuracoes?tab=perfil')}>
            <RiUserLine className="mr-2 size-4" />
            Meu perfil
          </DropdownMenuItem>
          {isOwner && <DropdownMenuItem onClick={() => router.push('/xgestao/configuracoes?tab=plano')}>
            <RiPriceTag3Line className="mr-2 size-4" />
            Plano e uso
          </DropdownMenuItem>}
          <DropdownMenuItem onClick={() => router.push('/xgestao/configuracoes')}>
            <RiSettings3Line className="mr-2 size-4" />
            Configurações
          </DropdownMenuItem>
          {isOwner && <DropdownMenuItem onClick={() => router.push('/xgestao/equipe')}>
            <RiTeamLine className="mr-2 size-4" />
            Equipe
          </DropdownMenuItem>}
        </>
      }
    />
  );
}
