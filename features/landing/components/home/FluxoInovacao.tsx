'use client';

import type { IconType } from 'react-icons';
import { RiCheckLine, RiFlashlightLine, RiFocus3Line, RiShieldCheckLine } from 'react-icons/ri';
import { cn } from '@shared/lib/utils';
import s from './home.module.css';
import { useTocarNaTela } from './use-tocar-na-tela';

const PILARES: Array<{ Icone: IconType; titulo: string; texto: string; selo: string }> = [
  { Icone: RiShieldCheckLine, titulo: 'Segurança e agilidade', texto: 'Pagamento só com comprovação e histórico verificado.', selo: 'Comprovado' },
  { Icone: RiFocus3Line, titulo: 'Precisão digital e previsibilidade', texto: 'Cronograma e custos atualizados em tempo real.', selo: 'No prazo' },
  { Icone: RiFlashlightLine, titulo: 'Gestão ágil e monitorada', texto: 'Equipe, fotos e diário em sincronia.', selo: 'Ao vivo' },
];

const LEGENDAS = [
  'Cada pagamento sai com comprovação.',
  'Prazo e custo visíveis a qualquer hora.',
  'Todo mundo trabalhando na mesma página.',
  'Tudo conectado na mesma plataforma.',
];

const ACESO = [s.aceso1, s.aceso2, s.aceso3];
const CHECK = [s.check1, s.check2, s.check3];
const VIAJA = [s.viaja1, s.viaja2, s.viaja3];
const DESCE = [s.desce1, s.desce2, s.desce3];
const JANELA = [s.janela1, s.janela2, s.janela3];
const LEGENDA = [s.legenda1, s.legenda2, s.legenda3, s.legenda4];

/** Prédio em obra, em tons do site: as janelas acendem andar por andar com cada pilar. */
function Predio() {
  const andares = [0, 1, 2];
  return (
    <svg viewBox="0 0 220 150" className="h-auto w-full" aria-hidden="true">
      {/* guindaste */}
      <g className="stroke-slate-300 dark:stroke-white/15" strokeWidth="2" fill="none">
        <path d="M168 140V22M150 22h52M168 30l-14-8M168 30l20-8" />
        <path d="M196 22v18" strokeDasharray="2 3" />
      </g>
      <rect x="191" y="40" width="10" height="7" rx="1.5" className="fill-[#333333] dark:fill-white/70" />
      {/* chão */}
      <path d="M8 140h204" className="stroke-slate-300 dark:stroke-white/15" strokeWidth="2" />
      {/* prédio: frente e lateral em dois tons */}
      <path d="M52 140V44l44-14v110Z" className="fill-white dark:fill-[#30343A]" />
      <path d="M96 30l44 12v98H96Z" className="fill-[#F4F5F5] dark:fill-[#2A2D30]" />
      <path d="M52 44l44-14 44 12" className="stroke-[#333333] dark:stroke-white/60" strokeWidth="2" fill="none" strokeLinejoin="round" />
      <path d="M52 140V44M96 30v110M140 42v98" className="stroke-[#333333]/70 dark:stroke-white/40" strokeWidth="1.5" />
      {andares.map((i) => {
        const y = 112 - i * 28;
        return (
          <g key={i}>
            {[60, 76].map((x) => (
              <g key={x}>
                <rect x={x} y={y - (x - 52) * 0.05} width="11" height="14" rx="1.5" className="fill-slate-200 dark:fill-white/10" />
                <rect x={x} y={y - (x - 52) * 0.05} width="11" height="14" rx="1.5" className={cn('fill-[#333333] dark:fill-white/80', s.a, s.f, JANELA[i])} />
              </g>
            ))}
            {[104, 120].map((x) => (
              <g key={x}>
                <rect x={x} y={y - 4 + (x - 96) * 0.04} width="11" height="14" rx="1.5" className="fill-slate-200/80 dark:fill-white/5" />
                <rect x={x} y={y - 4 + (x - 96) * 0.04} width="11" height="14" rx="1.5" className={cn('fill-[#333333]/80 dark:fill-white/60', s.a, s.f, JANELA[i])} />
              </g>
            ))}
          </g>
        );
      })}
      <ellipse cx="96" cy="142" rx="58" ry="3" className="fill-black/[0.06] dark:fill-black/30" />
    </svg>
  );
}

function CartaoObra() {
  return (
    <div className="relative rounded-2xl border border-black/[0.05] bg-white p-5 shadow-sm sm:p-6 dark:border-white/10 dark:bg-[#1C1F22]">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">Sua obra</p>
          <p className="truncate text-base font-extrabold">Residencial Jardins</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F4F5F5] px-2.5 py-1 text-[11px] font-bold text-[#333333] dark:bg-[#2A2D30] dark:text-white">
          <span className={cn('size-1.5 rounded-full bg-amber-400', s.a, s.pulso)} />
          Em andamento
        </span>
      </div>
      <Predio />
      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
          <span className="text-slate-500 dark:text-slate-400">Avanço da obra</span>
          <span className={cn('tabular-nums', s.a, s.f, s.pct)} />
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[#F4F5F5] dark:bg-[#2A2D30]">
          <div className={cn('h-full rounded-full bg-[#333333] dark:bg-white', s.a, s.f, s.avanco)} />
        </div>
      </div>
    </div>
  );
}

function Pilar({ i }: { i: number }) {
  const { Icone, titulo, texto, selo } = PILARES[i];
  return (
    <div className="relative flex items-center gap-4 rounded-2xl border border-black/[0.05] bg-white p-4 sm:p-5 dark:border-white/10 dark:bg-[#1C1F22]">
      {/* Aceso: contorno e sombra (camada por cima, só opacidade) */}
      <div
        aria-hidden="true"
        className={cn('pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-[#333333] shadow-[0_16px_40px_-20px_rgba(0,0,0,0.35)] dark:ring-white/60', s.a, s.f, ACESO[i])}
      />
      <span className="relative inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#F4F5F5] text-[#333333] dark:bg-[#2A2D30] dark:text-white">
        <Icone className="text-2xl" aria-hidden="true" />
        <span className={cn('absolute inset-0 inline-flex items-center justify-center rounded-xl bg-[#333333] text-white dark:bg-white dark:text-[#1C1F22]', s.a, s.f, ACESO[i])}>
          <Icone className="text-2xl" aria-hidden="true" />
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold leading-snug sm:text-base">{titulo}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">{texto}</p>
      </div>
      <span className={cn('hidden shrink-0 items-center gap-1 rounded-full bg-[#333333] px-2.5 py-1 text-[11px] font-bold text-white sm:inline-flex dark:bg-white dark:text-[#1C1F22]', s.a, s.f, CHECK[i])}>
        <RiCheckLine aria-hidden="true" />
        {selo}
      </span>
      <span className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[#333333] text-white sm:hidden dark:bg-white dark:text-[#1C1F22]', s.a, s.f, CHECK[i])}>
        <RiCheckLine aria-hidden="true" />
      </span>
    </div>
  );
}

/**
 * Animação da seção "Inovação em cada etapa": a obra no centro e os três pilares
 * acendendo em sequência, ligados por linhas. Feita em HTML e SVG com CSS: texto
 * real, nítida, segue o tema do site e pesa poucos KB.
 */
export function FluxoInovacao() {
  const ref = useTocarNaTela<HTMLDivElement>();
  return (
    <figure
      ref={ref}
      className={cn('relative mt-10 overflow-hidden rounded-3xl border border-black/[0.04] bg-[#F4F5F5] p-4 sm:mt-12 sm:p-8 lg:p-10 dark:border-white/5 dark:bg-[#2A2D30]', s.cena)}
      data-testid="animacao-fluxo-inovacao"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(0,0,0,0.035)_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(ellipse_70%_70%_at_30%_50%,black_10%,transparent_75%)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)]"
      />
      <div className="relative grid grid-cols-1 md:grid-cols-[minmax(0,5fr)_72px_minmax(0,7fr)] md:items-center">
        <CartaoObra />

        {/* Linhas da obra até cada pilar (computador e tablet) */}
        <svg viewBox="0 0 72 300" preserveAspectRatio="none" className="hidden h-full w-full md:block" aria-hidden="true">
          {[50, 150, 250].map((y, i) => {
            const d = `M0 150 C 36 150, 36 ${y}, 72 ${y}`;
            return (
              <g key={y}>
                <path d={d} fill="none" strokeWidth="2" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" className="stroke-slate-400/70 dark:stroke-white/25" />
                <path
                  d={d}
                  fill="none"
                  pathLength={100}
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray="6 94"
                  vectorEffect="non-scaling-stroke"
                  className={cn('stroke-[#333333] dark:stroke-white', s.a, s.f, VIAJA[i])}
                  style={{ strokeDashoffset: 6, opacity: 0 }}
                />
              </g>
            );
          })}
        </svg>

        <div className="flex flex-col md:gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              {/* Celular: linha curta entre a obra e cada cartão, com o ponto descendo */}
              <div className="relative mx-auto h-8 w-px bg-slate-300 md:hidden dark:bg-white/15" aria-hidden="true">
                <span className={cn('absolute -left-[3px] top-0 size-[7px] rounded-full bg-[#333333] opacity-0 dark:bg-white', s.a, s.f, DESCE[i])} />
              </div>
              <Pilar i={i} />
            </div>
          ))}
        </div>
      </div>

      <figcaption className="relative mt-6 grid text-center text-sm font-bold text-[#333333] sm:mt-8 sm:text-base dark:text-white">
        {LEGENDAS.map((texto, i) => (
          <span key={texto} className={cn('col-start-1 row-start-1', i < 3 && 'opacity-0', s.a, s.f, LEGENDA[i])} aria-hidden={i < 3 ? true : undefined}>
            {texto}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
