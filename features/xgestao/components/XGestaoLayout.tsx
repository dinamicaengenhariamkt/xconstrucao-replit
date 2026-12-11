'use client';

import type { CSSProperties, ReactNode } from 'react';
import { SidebarProvider } from '@shared/components/ui/sidebar';
import { ImpersonationBanner } from '@features/admin/components/ImpersonationBanner';
import { XGestaoSidebar } from './XGestaoSidebar';
import { XGestaoTopbar } from './XGestaoTopbar';
import { BarraInferior } from './BarraInferior';
import { TesteGratisAviso } from '../teste/components/TesteGratisAviso';
import { AvisoConexao } from '../sincronia/AvisoConexao';
import { VoltarFechaJanela } from '../app-instalado/VoltarFechaJanela';
import { InstalarAppAviso } from '@features/pwa/components/InstalarAppAviso';

export function XGestaoLayout({
  children,
  isOwner,
  podeVerFornecedores = isOwner,
}: {
  children: ReactNode;
  isOwner: boolean;
  /** Ajustes 09/12 — dono e gestor cuidam do cadastro de fornecedores. */
  podeVerFornecedores?: boolean;
}) {
  return (
    <SidebarProvider
      style={
        {
          '--sidebar-width': '16rem',
          '--sidebar-width-icon': '3rem',
        } as CSSProperties
      }
    >
      <div className="flex h-screen w-full supports-[height:100dvh]:h-dvh" data-app="xgestao">
        <VoltarFechaJanela />
        <XGestaoSidebar isOwner={isOwner} podeVerFornecedores={podeVerFornecedores} />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <ImpersonationBanner />
          <XGestaoTopbar isOwner={isOwner} />
          <AvisoConexao />
          {/* XG35 — plano e teste grátis são decisão do responsável, não do membro. */}
          {isOwner && <TesteGratisAviso />}
          <InstalarAppAviso />
          <main className="min-h-0 flex-1 overflow-auto bg-gray-50 dark:bg-background">
            {children}
          </main>
          <BarraInferior isOwner={isOwner} podeVerFornecedores={podeVerFornecedores} />
        </div>
      </div>
    </SidebarProvider>
  );
}