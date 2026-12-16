'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@features/auth/store/auth-store';
import { fluxoDaPagina } from '../lib/fluxos';
import { abrirFluxo, registrar, sairDoFluxo } from '../lib/jornada';
import { areaDaRota, rotaSemIds } from '../lib/otlp';
import { quandoOciosa, siteEmProducao } from '../lib/quando';

type Cliente = ReturnType<typeof import('../lib/posthog').iniciarPosthog>;
let carregando: Promise<Cliente> | null = null;
/** Aberto uma vez por carga da página, e não a cada tela. */
let abriuPainel = false;

const DA_EQUIPE = new Set(['admin', 'superadmin']);
const ehDaEquipe = () => DA_EQUIPE.has(useAuthStore.getState().user?.role ?? '');

const CHAVE_ORIGEM = 'xgestao-origem';
/** Cadastro, login e primeiros passos são compartilhados: só interessa quem veio pelo xgestão. */
function veioDoXgestao(): boolean {
  const q = new URLSearchParams(window.location.search);
  const perfil = q.get('perfil');
  try {
    if (perfil === 'xgestao' || q.get('context') === 'xgestao') sessionStorage.setItem(CHAVE_ORIGEM, '1');
    else if (perfil) sessionStorage.removeItem(CHAVE_ORIGEM);
    return sessionStorage.getItem(CHAVE_ORIGEM) === '1';
  } catch {
    return perfil === 'xgestao';
  }
}

/** Lido na hora, e não pelo hook: na primeira pintura o usuário ainda não foi carregado. */
function medindoAgora(): boolean {
  const rota = rotaSemIds(window.location.pathname);
  const area = areaDaRota(rota);
  if (area === 'admin-xgestao') return true;
  if (ehDaEquipe()) return false;
  if (area === 'xgestao') return true;
  if (rota === '/onboarding') return veioDoXgestao();
  if (area !== 'site') return false;
  const perfil = new URLSearchParams(window.location.search).get('perfil');
  return perfil === null || veioDoXgestao();
}

function papelAtual() {
  // Pela área, e não pelo usuário: na primeira página ele ainda não foi carregado.
  const area = areaDaRota(rotaSemIds(window.location.pathname));
  if (area === 'admin-xgestao') return 'admin' as const;
  return area === 'xgestao' ? 'assinante' as const : 'visitante' as const;
}

/** Registra as páginas e os fluxos do site, do xgestão e do admin dele. Não desenha nada. */
export function Jornada() {
  const caminho = usePathname();
  const usuario = useAuthStore((s) => s.user);
  const identificado = useRef(false);

  useEffect(() => {
    if (carregando || !siteEmProducao() || !medindoAgora()) return;
    return quandoOciosa(() => {
      if (carregando) return;
      carregando = Promise.all([import('../lib/posthog'), import('../lib/observadores')]).then(([m, o]) => {
        const cliente = m.iniciarPosthog(window.matchMedia('(display-mode: standalone)').matches, papelAtual);
        o.observar(medindoAgora);
        return cliente;
      });
      carregando.catch(() => { carregando = null; });
    });
  }, [caminho]);

  useEffect(() => {
    if (!siteEmProducao() || !medindoAgora()) return;
    const rota = rotaSemIds(caminho ?? '/');
    registrar('$pageview', undefined, rota);
    const fluxo = fluxoDaPagina(rota);
    if (!fluxo) return;
    abrirFluxo(fluxo);
    return () => sairDoFluxo(fluxo);
  }, [caminho]);

  // A conta só é ligada à jornada dentro do produto: quem usa apenas o marketplace segue anônimo.
  const area = areaDaRota(rotaSemIds(caminho ?? '/'));
  const id = area === 'xgestao' || area === 'admin-xgestao' ? usuario?.id : undefined;
  useEffect(() => {
    if (!id || !siteEmProducao() || !medindoAgora()) return;
    const espera = setInterval(() => {
      if (!carregando) return;
      clearInterval(espera);
      void carregando.then((c) => {
        c.identificar(id);
        identificado.current = true;
        if (abriuPainel) return;
        abriuPainel = true;
        registrar('xgestao_aberto');
      }).catch(() => undefined);
    }, 500);
    return () => clearInterval(espera);
  }, [id]);

  // Saiu da conta: o próximo a usar este aparelho não herda a jornada.
  useEffect(() => {
    if (usuario !== null || !identificado.current) return;
    identificado.current = false;
    abriuPainel = false;
    void carregando?.then((c) => c.esquecer()).catch(() => undefined);
  }, [usuario]);

  return null;
}
