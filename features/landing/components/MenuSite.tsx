'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { IconType } from 'react-icons';
import {
  RiArrowRightLine, RiBuilding2Line, RiHome5Line, RiLightbulbFlashLine, RiMoonLine, RiPriceTag3Line,
  RiSmartphoneLine, RiStackLine, RiSunLine,
} from 'react-icons/ri';
import { SheetContent, SheetDescription, SheetTitle } from '@shared/components/ui/sheet';
import { useSiteTemaOpcional, type SiteTema } from '../lib/site-tema';

const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40';

const DETALHES: Record<string, { Icone: IconType; frase: string }> = {
  inicio: { Icone: RiHome5Line, frase: 'Visão geral' },
  solucoes: { Icone: RiStackLine, frase: 'O que você resolve aqui' },
  inovacao: { Icone: RiLightbulbFlashLine, frase: 'Como a obra anda no app' },
  planos: { Icone: RiPriceTag3Line, frase: 'Escolha o seu' },
  'instalar-app': { Icone: RiSmartphoneLine, frase: 'Leve no celular' },
  projetos: { Icone: RiBuilding2Line, frase: 'Obras em destaque' },
};

const TEMAS: { valor: SiteTema; rotulo: string; Icone: IconType }[] = [
  { valor: 'light', rotulo: 'Claro', Icone: RiSunLine },
  { valor: 'dark', rotulo: 'Escuro', Icone: RiMoonLine },
];

type MenuSiteProps = {
  secoes: readonly { id: string; rotulo: string }[];
  ativa: string | null;
  aoNavegar: () => void;
  /** `null`: a página não mostra acesso. `undefined`: ainda carregando. */
  acesso: { href: string; rotulo: string; criarConta: boolean } | null | undefined;
};

/** Menu lateral do site no celular e no tablet. Abre do lado do botão que o chama. */
export function MenuSite({ secoes, ativa, aoNavegar, acesso }: MenuSiteProps) {
  const tema = useSiteTemaOpcional();
  const escuro = tema?.tema === 'dark';

  return (
    <SheetContent
      side="right"
      data-testid="menu-site"
      className={`w-[min(88vw,360px)] border-0 bg-transparent p-0 shadow-none sm:max-w-none [&>button]:right-5 [&>button]:top-5 [&>button]:inline-flex [&>button]:size-10 [&>button]:items-center [&>button]:justify-center [&>button]:rounded-full [&>button]:opacity-100 [&>button>svg]:size-5 ${
        escuro
          ? '[&>button]:!bg-white/10 [&>button]:text-white'
          : '[&>button]:!bg-black/5 [&>button]:text-[#333333]'
      }`}
    >
      {/* O menu abre fora do invólucro da página: o tema do site precisa ser repetido aqui. */}
      <div className={`h-full ${escuro ? 'dark' : ''}`} style={{ colorScheme: escuro ? 'dark' : 'light' }}>
        <div className="relative flex h-full flex-col overflow-hidden rounded-l-[28px] bg-white text-[#101819] shadow-2xl dark:bg-[#1C1F22] dark:text-white">
          {/* Mesma malha da abertura da home. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-56 text-[#333333]/[0.06] [background-image:linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] [background-size:40px_40px] [mask-image:linear-gradient(to_bottom,black,transparent)] dark:text-white/[0.06]"
          />

          <div className="relative flex h-20 shrink-0 items-center px-6">
            <Image
              src="/images/logo-xconstrucao-horizontal-01.png"
              alt="XConstrução"
              width={320}
              height={96}
              style={{ height: '2.25rem', width: 'auto' }}
              className="dark:invert"
            />
          </div>
          <SheetTitle className="sr-only">Menu de navegação</SheetTitle>
          <SheetDescription className="sr-only">Seções do site, tema e acesso à sua conta</SheetDescription>

          <nav className="relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4 py-2" aria-label="Seções do site">
            {secoes.map(({ id, rotulo }) => {
              const marcada = ativa === id;
              const { Icone, frase } = DETALHES[id];
              return (
                <Link
                  key={id}
                  href={`/#${id}`}
                  aria-label={rotulo}
                  onClick={aoNavegar}
                  aria-current={marcada ? (id === 'inicio' ? 'page' : 'location') : undefined}
                  data-testid={`link-nav-${id === 'instalar-app' ? 'app' : id}-mobile`}
                  className={`group flex shrink-0 items-center gap-3.5 rounded-2xl p-2.5 transition-colors ${FOCO} ${
                    marcada
                      ? 'bg-[#333333] text-white dark:bg-white dark:text-[#1C1F22]'
                      : 'hover:bg-[#F4F5F5] active:bg-[#F4F5F5] dark:hover:bg-white/5 dark:active:bg-white/5'
                  }`}
                >
                  <span
                    className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl ${
                      marcada
                        ? 'bg-white/15 dark:bg-[#1C1F22]/10'
                        : 'bg-[#F4F5F5] text-[#333333] ring-1 ring-black/5 dark:bg-[#2A2D30] dark:text-white dark:ring-white/10'
                    }`}
                  >
                    <Icone className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold leading-tight">{rotulo}</span>
                    {/* Celular estreito ou baixo: sem a frase, para caber tudo sem rolar. */}
                    <span className={`block text-[13px] leading-snug max-[359px]:hidden [@media(max-height:680px)]:hidden ${marcada ? 'opacity-75' : 'text-slate-500 dark:text-slate-400'}`}>
                      {frase}
                    </span>
                  </span>
                  <RiArrowRightLine
                    className={`mr-1 size-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${marcada ? '' : 'text-slate-400'}`}
                    aria-hidden
                  />
                </Link>
              );
            })}
          </nav>

          <div className="relative shrink-0 space-y-3 border-t border-black/5 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 dark:border-white/10">
            {tema && (
              <div role="group" aria-label="Tema do site" className="grid grid-cols-2 gap-1 rounded-full bg-[#F4F5F5] p-1 dark:bg-[#2A2D30]">
                {TEMAS.map(({ valor, rotulo, Icone }) => {
                  const escolhido = tema.tema === valor;
                  return (
                    <button
                      key={valor}
                      type="button"
                      aria-pressed={escolhido}
                      onClick={() => { if (!escolhido) tema.alternar(); }}
                      data-testid={`button-tema-${valor === 'light' ? 'claro' : 'escuro'}`}
                      className={`inline-flex h-10 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors ${FOCO} ${
                        escolhido
                          ? 'bg-white text-[#101819] shadow-sm dark:bg-[#1C1F22] dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icone className="size-4" aria-hidden />
                      {rotulo}
                    </button>
                  );
                })}
              </div>
            )}
            {acesso === undefined && (
              <div className="h-12 w-full animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" aria-label="Carregando acesso" role="status" />
            )}
            {acesso && (
              <>
                <Link
                  href={acesso.href}
                  prefetch={false}
                  onClick={aoNavegar}
                  className={`flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#333333] text-sm font-bold text-white transition-all hover:brightness-110 dark:bg-white dark:text-[#1C1F22] ${FOCO}`}
                  data-testid="link-acesso-plataforma-mobile"
                >
                  {acesso.rotulo}
                  <RiArrowRightLine className="size-4" aria-hidden />
                </Link>
                {acesso.criarConta && (
                  <Link
                    href="/cadastro?perfil=xgestao"
                    prefetch={false}
                    onClick={aoNavegar}
                    className={`flex h-12 w-full items-center justify-center rounded-full border-2 border-[#333333] text-sm font-bold text-[#333333] transition-colors hover:bg-black/5 dark:border-white/70 dark:text-white dark:hover:bg-white/5 ${FOCO}`}
                    data-testid="link-criar-conta-mobile"
                  >
                    Criar conta xgestão
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </SheetContent>
  );
}
