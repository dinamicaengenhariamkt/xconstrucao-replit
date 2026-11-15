/**
 * Dentro do admin xgestão o menu já está no contexto do xgestão: o primeiro item
 * vira "Dashboard" e os demais perdem o sufixo " xgestão". Os títulos originais
 * (ADMIN_NAV_ITEMS) seguem iguais no menu do marketplace, onde o sufixo distingue
 * "Obras xgestão" de "Obras".
 */
export function rotuloNoAdminXgestao(item: { title: string; url: string }): string {
  if (item.url === '/admin/xgestao') return 'Dashboard';
  return item.title.replace(/\s+xgest[aã]o$/i, '');
}
