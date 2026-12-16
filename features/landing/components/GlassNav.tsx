"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { RiMenuLine } from 'react-icons/ri';
import { Sheet, SheetTrigger } from "@shared/components/ui/sheet";
import type { GlassNavProps } from '../types';
import { usePublicConfig } from '@features/shared/hooks/use-public-config';
import { XGESTAO_LOGIN_HREF } from '@features/xgestao/routes';
import { SiteTemaBotao } from './SiteTemaBotao';
import { MenuSite } from './MenuSite';

/** Seções da home no menu (13/12/2026): só xgestão. */
const SECOES = [
  { id: "inicio", rotulo: "Início" },
  { id: "solucoes", rotulo: "Soluções" },
  { id: "inovacao", rotulo: "Inovação" },
  { id: "planos", rotulo: "Planos" },
  { id: "instalar-app", rotulo: "App" },
] as const;

/** Na home, destaca no menu a seção que está na tela. */
function useSecaoAtiva(ligado: boolean) {
  const [ativa, setAtiva] = useState<string>("inicio");
  useEffect(() => {
    if (!ligado) return;
    const visiveis = new Map<string, number>();
    const observador = new IntersectionObserver((entradas) => {
      for (const e of entradas) visiveis.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
      let melhor = "inicio";
      let maior = 0;
      for (const { id } of SECOES) {
        const r = visiveis.get(id) ?? 0;
        if (r > maior) { maior = r; melhor = id; }
      }
      if (maior > 0) setAtiva(melhor);
    }, { rootMargin: "-35% 0px -55% 0px", threshold: [0, 0.01, 0.25, 0.5, 1] });
    for (const { id } of SECOES) {
      const el = document.getElementById(id);
      if (el) observador.observe(el);
    }
    return () => observador.disconnect();
  }, [ligado]);
  return ligado ? ativa : null;
}

const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40";

/** Link do menu desktop; quando ativo, fica em negrito. */
function linkDesktop(ativo: boolean) {
  return `relative rounded-full text-sm transition-opacity hover:opacity-70 ${FOCO} ${
    ativo
      ? "font-semibold"
      : "font-medium"
  }`;
}

/**
 * XG16 — a prop `showAdminButton` foi aposentada: o link público para a área
 * administrativa saiu da navegação. Não é uma barreira de segurança (o
 * `proxy.ts` e as rotas de API é que protegem `/admin/*`), e sim a decisão de
 * não anunciar publicamente uma área que o produto ativo não usa.
 *
 * Site público (12/11/2026): botão de tema (só aparece dentro de
 * `SiteTemaRaiz`), ponto no link ativo e sombra maior ao rolar.
 */
export function GlassNav({ showAccessButton = true }: GlassNavProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { config, isLoading } = usePublicConfig();
  const accessHref = config.marketplaceVisivel
    ? "/acesso-plataforma"
    : XGESTAO_LOGIN_HREF;
  const accessLabel = config.marketplaceVisivel ? "Acesso à Plataforma" : "Acessar xgestão";
  const naHome = pathname === "/";
  const secaoAtiva = useSecaoAtiva(naHome);

  useEffect(() => {
    const aoRolar = () => setScrolled(window.scrollY > 8);
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, []);

  const botaoMenu = (
    <button
      type="button"
      className={`-mr-3 inline-flex size-11 items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/10 md:mr-0 lg:hidden ${FOCO}`}
      aria-label="Menu"
    >
      <RiMenuLine className="h-6 w-6" />
    </button>
  );

  const navContent = (
    <header className="fixed top-0 left-0 right-0 z-50 flex justify-center py-4 px-6">
      <nav
        className="flex items-center justify-between w-full max-w-[1200px] px-8 py-3 rounded-full border border-white/20 dark:border-white/10 backdrop-blur-xl bg-white/70 dark:bg-[#1C1F22]/70 text-[#101819] dark:text-white transition-shadow duration-300"
        style={{
          boxShadow: scrolled
            ? "0 18px 50px -14px rgba(0, 0, 0, 0.16)"
            : "0 10px 40px -10px rgba(0, 0, 0, 0.04)",
        }}
      >
        <Link href="/" className={`rounded-lg ${FOCO}`}>
          <Image
            src="/images/logo-xconstrucao-horizontal-01.png"
            alt="XConstrução"
            width={320}
            height={96}
            style={{ height: "2.5rem", width: "auto" }}
            className="dark:invert"
            priority
          />
        </Link>

        <div className="hidden lg:flex items-center gap-8">
          {SECOES.map(({ id, rotulo }) => {
            const ativo = secaoAtiva === id;
            return (
              <Link
                key={id}
                className={linkDesktop(ativo)}
                href={`/#${id}`}
                aria-current={ativo ? (id === "inicio" ? "page" : "location") : undefined}
                data-testid={`link-nav-${id === "instalar-app" ? "app" : id}`}
              >
                {rotulo}
              </Link>
            );
          })}
          {!isLoading && config.marketplaceVisivel && (
            <Link
              className={linkDesktop(false)}
              href="/#projetos"
              data-testid="link-nav-projetos"
            >
              Projetos
            </Link>
          )}
        </div>

        {/* Abaixo de 1024px: o menu fica sempre na ponta direita, e o tema mora dentro dele. */}
        <div className="flex items-center gap-2">
          <SiteTemaBotao className={`hidden lg:inline-flex ${FOCO}`} />
          {showAccessButton && isLoading && (
            <div
              className="hidden md:block h-9 w-40 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse"
              aria-label="Carregando acesso"
              role="status"
            />
          )}
          {showAccessButton && !isLoading && (
            <Link
              href={accessHref}
              prefetch={false}
              className={`hidden md:inline-block bg-[#333333] text-white dark:bg-white dark:text-[#1C1F22] text-sm font-bold px-6 py-2 rounded-full hover:brightness-110 transition-all ${FOCO}`}
              data-testid="link-acesso-plataforma"
            >
              {accessLabel}
            </Link>
          )}
          <SheetTrigger asChild>{botaoMenu}</SheetTrigger>
        </div>
      </nav>
    </header>
  );

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      {navContent}

      <MenuSite
        secoes={!isLoading && config.marketplaceVisivel ? [...SECOES, { id: "projetos", rotulo: "Projetos" }] : SECOES}
        ativa={secaoAtiva}
        aoNavegar={() => setIsOpen(false)}
        acesso={
          !showAccessButton ? null
            : isLoading ? undefined
              : { href: accessHref, rotulo: accessLabel, criarConta: !config.marketplaceVisivel }
        }
      />
    </Sheet>
  );
}
