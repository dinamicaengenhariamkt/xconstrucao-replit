'use client';

import { Suspense } from 'react';
import { ConfiguracoesAdminXgestao } from '@features/xgestao/admin/components/configuracoes/ConfiguracoesAdminXgestao';

export default function AdminXgestaoConfiguracoesPage() {
  return (
    <Suspense fallback={null}>
      <ConfiguracoesAdminXgestao />
    </Suspense>
  );
}
