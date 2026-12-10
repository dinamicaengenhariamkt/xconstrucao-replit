import { notFound } from 'next/navigation';
import { XGestaoFornecedoresView } from '@features/xgestao/fornecedores/components/XGestaoFornecedoresView';
import { getCurrentXGestaoEntitlement } from '@features/xgestao/lib/entitlement';

/** Ajustes 09/12/2026 — cadastro de fornecedores (dono e gestor). */
export default async function XGestaoFornecedoresPage() {
  const entitlement = await getCurrentXGestaoEntitlement();
  if (!entitlement || entitlement.papel === 'colaborador') notFound();
  return <XGestaoFornecedoresView />;
}
