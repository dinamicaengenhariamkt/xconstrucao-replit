import Image from 'next/image';
import type { IconType } from 'react-icons';
import { RiCameraLine, RiCheckboxCircleFill, RiWallet3Line } from 'react-icons/ri';
import { cn } from '@shared/lib/utils';
import s from './home.module.css';

const CHIPS: Array<{ Icone: IconType; titulo: string; texto: string; posicao: string; atraso: string; soComputador?: boolean }> = [
  { Icone: RiCheckboxCircleFill, titulo: 'Etapa concluída', texto: 'Alvenaria · 100%', posicao: 'left-2 top-3 sm:-left-6 sm:top-10', atraso: '0.9s' },
  { Icone: RiCameraLine, titulo: 'Foto no diário', texto: 'Hoje, 14:32', posicao: 'right-2 top-1/2 sm:-right-6', atraso: '1.15s', soComputador: true },
  { Icone: RiWallet3Line, titulo: 'Orçamento em dia', texto: '62% usado', posicao: 'right-2 bottom-3 sm:-left-4 sm:right-auto sm:bottom-10', atraso: '1.4s' },
];

/**
 * Imagem do topo da home com cartões flutuando ao redor (o que o xgestão faz no
 * dia a dia). A imagem é o maior elemento da tela: carrega com prioridade e no
 * tamanho certo para cada aparelho, e a animação mexe só na posição dela.
 */
export function HeroVitrine() {
  return (
    <div className={cn('relative mt-12 w-full', s.hero)}>
      <div className={cn('relative overflow-hidden rounded-3xl shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)] ring-1 ring-black/5 dark:ring-white/10', s.a, s.heroImagem)}>
        <Image
          src="/images/bg-homepage-dark.png"
          alt="Ilustração XConstrução"
          width={1000}
          height={600}
          priority
          sizes="(max-width: 1048px) calc(100vw - 48px), 1000px"
          className="h-auto w-full"
        />
        <span aria-hidden="true" className={cn('pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0', s.a, s.brilho)} />
      </div>
      {CHIPS.map(({ Icone, titulo, texto, posicao, atraso, soComputador }, i) => (
        <div
          key={titulo}
          aria-hidden="true"
          className={cn('absolute z-10', posicao, soComputador && 'hidden md:block', s.a, s.chip)}
          style={{ animationDelay: atraso }}
        >
          <div className={cn(s.a, s.flutua)} style={{ animationDelay: `${i * -2}s` }}>
            <div className="flex items-center gap-2.5 rounded-2xl border border-black/5 bg-white/90 px-3 py-2 text-left shadow-[0_18px_40px_-18px_rgba(0,0,0,0.35)] backdrop-blur-md sm:px-4 sm:py-3 dark:border-white/10 dark:bg-[#2A2D30]/90">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#333333] text-white sm:size-9 dark:bg-white dark:text-[#1C1F22]">
                <Icone className="text-base sm:text-lg" />
              </span>
              <span className="leading-tight">
                <span className="block text-xs font-extrabold text-[#101819] sm:text-sm dark:text-white">{titulo}</span>
                <span className="block text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">{texto}</span>
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Traço desenhado embaixo de "construção civil" no título. */
export function Sublinhado() {
  return (
    <svg viewBox="0 0 300 12" preserveAspectRatio="none" className={cn('pointer-events-none absolute -bottom-1 left-0 h-2.5 w-full sm:-bottom-2 sm:h-3', s.hero)} aria-hidden="true">
      <path
        d="M3 8 C 80 2, 200 2, 297 7"
        pathLength={100}
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        className={cn('stroke-[#333333]/70 dark:stroke-slate-300/70', s.a, s.sublinha)}
      />
    </svg>
  );
}

export const classesHero = { texto: cn(s.hero, s.a, s.heroTexto), botoes: cn(s.hero, s.a, s.heroBotoes) };
