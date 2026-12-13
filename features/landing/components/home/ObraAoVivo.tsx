'use client';

import { RiCameraLine, RiCheckLine, RiEyeLine, RiWallet3Line } from 'react-icons/ri';
import { cn } from '@shared/lib/utils';
import s from './home.module.css';
import { useTocarNaTela } from './use-tocar-na-tela';

const ETAPAS_PRONTAS = ['Fundação', 'Estrutura'];

function Check({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[#333333] text-white dark:bg-white dark:text-[#1C1F22]', className)}>
      <RiCheckLine className="text-xs" aria-hidden="true" />
    </span>
  );
}

/** Foto do diário desenhada (parede de tijolos), sem baixar imagem. */
function FotoParede() {
  return (
    <svg viewBox="0 0 64 48" className="size-full" aria-hidden="true">
      <rect width="64" height="48" className="fill-slate-200 dark:fill-white/10" />
      {[0, 1, 2, 3, 4, 5].map((linha) => (
        <g key={linha}>
          {[0, 1, 2, 3, 4].map((col) => (
            <rect
              key={col}
              x={col * 14 - (linha % 2 ? 7 : 0) + 1}
              y={linha * 8 + 1}
              width="12"
              height="6"
              rx="1"
              className="fill-white dark:fill-white/20"
            />
          ))}
        </g>
      ))}
      <path d="M0 48l18-14 10 8 14-12 22 18Z" className="fill-[#333333]/25 dark:fill-black/40" />
    </svg>
  );
}

/**
 * Animação do card do xgestão: o painel de uma obra andando sozinho. A etapa
 * avança, chega foto no diário, o gasto se compara ao orçamento e o cliente
 * acompanha pelo link público. O quadro final já conta a história inteira.
 */
export function ObraAoVivo() {
  const ref = useTocarNaTela<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={cn('relative w-full overflow-hidden rounded-2xl border border-black/[0.05] bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-[#1C1F22]', s.cena)}
      role="img"
      aria-label="Painel do xgestão: obra Residencial Jardins com 78% de avanço, alvenaria concluída, foto nova no diário, 62% do orçamento usado e o cliente acompanhando pelo link público."
      data-testid="animacao-obra-ao-vivo"
    >
      <div aria-hidden="true">
        {/* Cabeçalho */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">xgestão</p>
            <p className="truncate text-sm font-extrabold sm:text-base">Residencial Jardins</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F4F5F5] px-2.5 py-1 text-[11px] font-bold text-[#333333] dark:bg-[#2A2D30] dark:text-white">
            <span className={cn('size-1.5 rounded-full bg-amber-400', s.a, s.pulso)} />
            Ao vivo
          </span>
        </div>

        {/* Avanço + etapas */}
        <div className="flex items-center gap-4 rounded-xl bg-[#F4F5F5] p-3 sm:gap-5 sm:p-4 dark:bg-[#2A2D30]">
          <div className="relative size-20 shrink-0 sm:size-24">
            <svg viewBox="0 0 40 40" className="size-full -rotate-90">
              <circle cx="20" cy="20" r="16" fill="none" strokeWidth="4.5" className="stroke-white dark:stroke-white/10" />
              <circle
                cx="20" cy="20" r="16" fill="none" strokeWidth="4.5" strokeLinecap="round" pathLength={100}
                className={cn('stroke-[#333333] dark:stroke-white', s.a, s.v, s.anel)}
              />
            </svg>
            <span className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={cn('text-lg font-extrabold tabular-nums leading-none sm:text-xl', s.a, s.v, s.anelPct)} />
              <span className="mt-0.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">avanço</span>
            </span>
          </div>
          <ul className="min-w-0 flex-1 space-y-2 text-xs font-bold sm:text-sm">
            {ETAPAS_PRONTAS.map((etapa) => (
              <li key={etapa} className="flex items-center gap-2">
                <Check />
                <span className="truncate">{etapa}</span>
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span className="relative inline-flex size-5 shrink-0">
                <span className="absolute inset-0 rounded-full border-2 border-slate-300 dark:border-white/20" />
                <Check className={cn('absolute inset-0', s.a, s.v, s.alvenariaOk)} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">Alvenaria</span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white dark:bg-white/10">
                  <span className={cn('block h-full rounded-full bg-[#333333] dark:bg-white', s.a, s.v, s.alvenaria)} />
                </span>
              </span>
            </li>
            <li className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <span className="size-5 shrink-0 rounded-full border-2 border-dashed border-slate-300 dark:border-white/20" />
              <span className="truncate">Instalações</span>
              <span className={cn('ml-auto hidden shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] sm:inline text-[#333333] dark:bg-white/10 dark:text-white', s.a, s.v, s.andamento)}>
                Em andamento
              </span>
            </li>
          </ul>
        </div>

        {/* Diário */}
        <div className={cn('mt-3 flex items-center gap-3 rounded-xl border border-black/[0.05] p-2.5 dark:border-white/10', s.a, s.v, s.foto)}>
          <span className="h-12 w-16 shrink-0 overflow-hidden rounded-lg">
            <FotoParede />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-extrabold sm:text-sm">
              <RiCameraLine aria-hidden="true" />
              Foto nova no diário
            </p>
            <p className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">Hoje, 14:32 · Alvenaria concluída</p>
          </div>
        </div>

        {/* Financeiro */}
        <div className="mt-3 rounded-xl border border-black/[0.05] p-3 dark:border-white/10">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold sm:text-sm">
            <span className="flex items-center gap-1.5">
              <RiWallet3Line aria-hidden="true" />
              Gasto x orçamento
            </span>
            <span className={cn('rounded-full bg-[#F4F5F5] px-2 py-0.5 text-[10px] font-bold text-[#333333] dark:bg-[#2A2D30] dark:text-white', s.a, s.v, s.gastoOk)}>
              Dentro do orçamento
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#F4F5F5] dark:bg-[#2A2D30]">
            <div className="h-full w-[62%]">
              <div className={cn('h-full rounded-full bg-[#333333] dark:bg-white', s.a, s.v, s.gasto)} />
            </div>
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">R$ 186 mil de R$ 300 mil</p>
        </div>

        {/* Aviso do link público */}
        <div className={cn('mt-3 flex items-center gap-2 rounded-xl bg-[#333333] px-3 py-2.5 text-xs font-bold text-white sm:text-sm dark:bg-white dark:text-[#1C1F22]', s.a, s.v, s.aviso)}>
          <RiEyeLine className="shrink-0" aria-hidden="true" />
          O cliente acompanhou pelo link público
        </div>
      </div>
    </div>
  );
}
