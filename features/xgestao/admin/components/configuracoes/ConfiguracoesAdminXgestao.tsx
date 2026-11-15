'use client';

// Configurações do administrador do xgestão. Só o que é do próprio admin e do
// xgestão: perfil e administradores. O que mexe na plataforma inteira (marketplace,
// cadastro, política de senha, integrações) segue em /admin/configuracoes.

import { useRouter, useSearchParams } from 'next/navigation';
import { RiShieldUserLine, RiUser3Line } from 'react-icons/ri';
import { cn } from '@shared/lib/utils';
import { SecaoPerfilAdmin } from './SecaoPerfilAdmin';
import { SecaoAdministradores } from './SecaoAdministradores';
import { CLASSE_SUBTITULO_PAGINA, CLASSE_TITULO_PAGINA } from '@features/xgestao/components/painel/CabecalhoPagina';

type Aba = 'perfil' | 'administradores';

const ABAS: { id: Aba; label: string; icon: React.ElementType }[] = [
  { id: 'perfil', label: 'Meu perfil', icon: RiUser3Line },
  { id: 'administradores', label: 'Administradores', icon: RiShieldUserLine },
];

const SECOES: Record<Aba, React.ComponentType> = {
  perfil: SecaoPerfilAdmin,
  administradores: SecaoAdministradores,
};

export function ConfiguracoesAdminXgestao() {
  const router = useRouter();
  const params = useSearchParams();
  const pedida = params.get('tab');
  const aba: Aba = pedida === 'administradores' ? 'administradores' : 'perfil';
  const Secao = SECOES[aba];
  const ir = (id: Aba) => router.replace(`/admin/xgestao/configuracoes?tab=${id}`, { scroll: false });

  return (
    <div className="min-h-full p-6 md:p-10" data-testid="xgestao-admin-configuracoes">
      <div className="mb-8">
        <h1 className={CLASSE_TITULO_PAGINA}>Configurações do administrador</h1>
        <p className={CLASSE_SUBTITULO_PAGINA}>Seu perfil e quem administra o xgestão.</p>
      </div>

      <div className="mb-6 flex gap-2 overflow-x-auto pb-2 lg:hidden">
        {ABAS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => ir(item.id)}
              aria-pressed={aba === item.id}
              className={cn(
                'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors',
                aba === item.id
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-gray-200 bg-white text-gray-600 hover:border-primary/50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400',
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-start gap-8">
        <nav className="sticky top-6 hidden w-56 shrink-0 flex-col lg:flex">
          <div className="overflow-hidden rounded-xl border border-card-border bg-white dark:border-gray-800 dark:bg-gray-900">
            {ABAS.map((item, idx) => {
              const Icon = item.icon;
              const ativa = aba === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => ir(item.id)}
                  aria-current={ativa ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm transition-colors',
                    idx < ABAS.length - 1 && 'border-b border-gray-50 dark:border-gray-800',
                    ativa
                      ? 'border-r-2 border-primary bg-primary/5 font-semibold text-primary'
                      : 'text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800/60',
                  )}
                  data-testid={`xgestao-config-aba-${item.id}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="min-w-0 flex-1">
          <Secao />
        </div>
      </div>
    </div>
  );
}
