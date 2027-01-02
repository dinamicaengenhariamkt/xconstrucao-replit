'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { RiMapPinLine, RiCalendarLine } from 'react-icons/ri';
import { cn } from '@shared/lib/utils';
import { formatCurrencyRounded as formatCurrency } from '@shared/lib/formatters';
import { ProgressBar } from '@features/shared/components/ProgressBar';
import {
  STATUS_BORDER_COLORS,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
  PROGRESS_COLORS,
} from '@shared/constants/status';
import { HealthBadge } from '@features/shared/health';
import {
  VISIBILIDADE_LABELS,
  VISIBILIDADE_BADGE_CLASSES,
} from '@features/obras/adapters';
import type { ObraCardProps } from './types';

export function ObraCard({
  obraId,
  titulo,
  endereco,
  imagemUrl,
  capaColorida = false,
  semCapa,
  status,
  progresso,
  orcamento,
  formatarOrcamento = formatCurrency,
  dataInicio,
  dataPrevisaoFim,
  tipo,
  parteContraria,
  parteContrariaRole,
  basePath,
  dateMode,
  candidaturas,
  visibilidade,
  statusModeracao,
  motivoModeracao,
  healthStatus,
  indicadores,
  badgeClasses,
}: ObraCardProps) {
  // Só faz sentido sinalizar moderação em obras publicadas (Task #86).
  // Aprovadas não recebem badge extra (o status "publicada" já comunica isso).
  const showModBadge =
    visibilidade === 'publicada' &&
    (statusModeracao === 'pendente' || statusModeracao === 'rejeitada');
  const modBadgeLabel =
    statusModeracao === 'pendente' ? 'Em revisão' : 'Rejeitada';
  const modBadgeClass =
    statusModeracao === 'pendente'
      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
      : 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200';
  const borderColor = STATUS_BORDER_COLORS[status] || 'border-l-gray-300';
  const progressColor = (PROGRESS_COLORS[status] || 'primary') as
    | 'success'
    | 'warning'
    | 'error'
    | 'info'
    | 'primary';
  const showCandidaturas = typeof candidaturas === 'number' && candidaturas > 0;

  return (
    <Link href={`${basePath}/${obraId}`} data-testid={`obra-card-${obraId}`}>
      <motion.div
        whileHover={{ y: -8, boxShadow: '0 20px 50px rgba(0,0,0,0.10)' }}
        transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        className={cn(
          'group relative bg-white dark:bg-card rounded-3xl overflow-hidden',
          'shadow-[0_4px_30px_rgba(0,0,0,0.03)] border border-gray-50 dark:border-border',
          'border-l-4',
          borderColor,
        )}
      >
        {/* Realce luminous no hover — alinhado ao padrão dos cards do dashboard
            (LuminousHoverCard): linha primary fina no topo + gradiente sutil. */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-primary to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 z-[3]"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/[0.03] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 z-0"
        />
        <div className="relative aspect-[16/9] overflow-hidden rounded-t-3xl">
          {!imagemUrl && semCapa ? (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900">{semCapa}</div>
          ) : capaColorida && imagemUrl ? (
            // XG60 — xgestão: skeleton até a foto chegar, depois entra com fade.
            <CapaComCarga url={imagemUrl} />
          ) : (
            <div
              className={cn(
                'w-full h-full bg-cover bg-center transition-[filter] duration-300',
                !capaColorida && 'grayscale contrast-[1.1] group-hover:grayscale-0 group-hover:contrast-100',
              )}
              style={{ backgroundImage: `url('${imagemUrl}')` }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
          <div className="absolute top-4 left-4 flex items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center font-bold rounded-full uppercase tracking-wider text-[10px] px-2.5 py-1 backdrop-blur-sm',
                (badgeClasses ?? STATUS_BADGE_CLASSES)[status] || 'bg-gray-800/80 text-white',
              )}
            >
              {STATUS_LABELS[status] || status}
            </span>
            {healthStatus && (
              <HealthBadge
                status={healthStatus}
                size="sm"
                variant="solid"
                className="backdrop-blur-sm"
              />
            )}
            {visibilidade && (
              <span
                className={cn(
                  'inline-flex items-center font-bold rounded-full uppercase tracking-wider text-[10px] px-2.5 py-1 backdrop-blur-sm',
                  VISIBILIDADE_BADGE_CLASSES[visibilidade] || 'bg-gray-200 text-gray-700',
                )}
                data-testid={`badge-visibilidade-${obraId}`}
              >
                {VISIBILIDADE_LABELS[visibilidade] || visibilidade}
              </span>
            )}
            {showModBadge && (
              <span
                className={cn(
                  'inline-flex items-center font-bold rounded-full uppercase tracking-wider text-[10px] px-2.5 py-1 backdrop-blur-sm',
                  modBadgeClass,
                )}
                title={statusModeracao === 'rejeitada' && motivoModeracao ? `Motivo: ${motivoModeracao}` : undefined}
                data-testid={`badge-moderacao-${obraId}`}
              >
                {modBadgeLabel}
              </span>
            )}
          </div>
          {showCandidaturas && (
            <div className="absolute top-4 right-4 bg-white/90 dark:bg-card/90 backdrop-blur-sm rounded-full px-3 py-1">
              <span className="text-[10px] font-bold text-primary">
                {candidaturas} candidaturas
              </span>
            </div>
          )}
        </div>

        <div className="p-6 flex flex-col gap-4">
          <div>
            <p className="text-xs font-semibold text-gray-400 dark:text-muted-foreground uppercase tracking-wider mb-1">
              {tipo}
            </p>
            <h3 className="text-lg font-bold text-gray-900 dark:text-foreground leading-tight">
              {titulo}
            </h3>
            <p className="text-sm text-gray-500 dark:text-muted-foreground mt-1 flex items-center gap-1">
              <RiMapPinLine className="w-3.5 h-3.5 text-gray-400 dark:text-muted-foreground" />
              {endereco}
            </p>
          </div>

          {/* XG29 — o percentual de execução sai na obra própria do xgestão. O
              cliente: "a gente não tem controle sobre essa quantidade (...)
              independente da informação que você coloque lá, ele não tá
              modificando essa porcentagem".

              No marketplace e no contratante o bloco fica: lá `progresso` é a
              soma das medições aprovadas pelo contratante e tem peso contratual.

              `indicadores` é um slot, e não um `if` por produto aqui dentro,
              para este componente compartilhado não precisar conhecer o xgestão
              — quem monta o conteúdo é o card do produto. Os sinais que entram
              ali não repetem a linha "Orçamento / Prazo" logo abaixo: eles dizem
              como está (no prazo? estourou?), ela diz quanto é. */}
          {indicadores ?? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-gray-500 dark:text-muted-foreground">Progresso</span>
                <span className="text-xs font-bold text-gray-700 dark:text-slate-300">
                  {progresso}%
                </span>
              </div>
              <ProgressBar value={progresso} color={progressColor} size="sm" />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-sm">
            <div>
              <p className="text-gray-400 dark:text-muted-foreground text-xs">Orçamento</p>
              <p className="font-bold text-gray-900 dark:text-foreground">
                {formatarOrcamento(orcamento)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-gray-400 dark:text-muted-foreground text-xs">
                {dateMode === 'range' ? 'Prazo' : 'Entrega'}
              </p>
              {dateMode === 'range' ? (
                <p className="font-semibold text-gray-700 dark:text-slate-300 text-xs">
                  {dataInicio} - {dataPrevisaoFim}
                </p>
              ) : (
                <p className="font-semibold text-gray-700 dark:text-slate-300 text-xs flex items-center gap-1 justify-end">
                  <RiCalendarLine className="w-3 h-3" />
                  {dataPrevisaoFim}
                </p>
              )}
            </div>
          </div>

          {parteContraria && (
            <div className="border-t border-gray-100 dark:border-border pt-4 flex items-center gap-3">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold',
                  parteContraria.cor,
                )}
              >
                {parteContraria.iniciais}
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-700 dark:text-slate-300">
                  {parteContraria.nome}
                </p>
                <p className="text-[10px] text-gray-400 dark:text-muted-foreground">{parteContrariaRole}</p>
              </div>
            </div>
          )}

          <span className="block w-full text-center py-2.5 rounded-xl text-sm font-semibold transition-colors bg-primary/10 text-primary hover:bg-primary/20">
            Ver detalhes
          </span>
        </div>
      </motion.div>
    </Link>
  );
}

/**
 * XG60 — capa do cartão no xgestão. Antes a foto era fundo CSS: o cartão
 * aparecia e a área ficava branca até baixar. Agora mostra o skeleton e a
 * foto entra com fade. `complete` cobre a foto que já veio do cache antes de
 * o React ligar o `onLoad`.
 */
function CapaComCarga({ url }: { url: string }) {
  const [pronta, setPronta] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setPronta(Boolean(ref.current?.complete && ref.current.naturalWidth > 0));
  }, [url]);
  return (
    <>
      {!pronta && (
        <div aria-hidden className="absolute inset-0 animate-pulse bg-gradient-to-br from-slate-200 via-slate-100 to-slate-300 dark:from-slate-700 dark:via-slate-800 dark:to-slate-700" data-testid="obra-card-capa-carregando" />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        onLoad={() => setPronta(true)}
        onError={() => setPronta(true)}
        className={cn(
          'h-full w-full object-cover transition-[opacity,transform] duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100',
          pronta ? 'opacity-100' : 'opacity-0',
        )}
      />
    </>
  );
}
