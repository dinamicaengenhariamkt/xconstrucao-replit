'use client';

import { useState } from 'react';
import { cn } from '@shared/lib/utils';
import { IconTimeline, IconPerson, IconTrendingUp, IconCheckCircle, IconDescription, IconWarning, IconStickyNote } from '@shared/components/icons';
import type { ComponentType } from 'react';

export type TimelineTipo = 'progresso' | 'tarefa' | 'documento' | 'problema' | 'nota';

export interface TimelineItem {
  id: string;
  tipo: TimelineTipo;
  titulo: string;
  descricao: string;
  autor: string | null;
  data: string;
}

function formatTimelineDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed).replace('.', '');
}

interface TimelineDisplayProps {
  events: TimelineItem[];
  title?: string;
  subtitle?: string;
  /** Obra própria do xgestão não tem aba Tarefas; o marketplace segue com o filtro. */
  ocultarFiltroTarefas?: boolean;
}

type TimelineFilter = 'todos' | TimelineTipo;

const TIPO_CONFIG: Record<TimelineTipo, {
  label: string;
  dotClass: string;
  badgeBg: string;
  badgeText: string;
  Icon: ComponentType<{ className?: string }>;
}> = {
  progresso: {
    label: 'Progresso',
    dotClass: 'bg-green-500',
    badgeBg: 'bg-green-100 dark:bg-green-900/30',
    badgeText: 'text-green-700 dark:text-green-400',
    Icon: IconTrendingUp,
  },
  tarefa: {
    label: 'Tarefa',
    dotClass: 'bg-blue-500',
    badgeBg: 'bg-blue-100 dark:bg-blue-900/30',
    badgeText: 'text-blue-700 dark:text-blue-400',
    Icon: IconCheckCircle,
  },
  documento: {
    label: 'Documento',
    dotClass: 'bg-purple-500',
    badgeBg: 'bg-purple-100 dark:bg-purple-900/30',
    badgeText: 'text-purple-700 dark:text-purple-400',
    Icon: IconDescription,
  },
  problema: {
    label: 'Problema',
    dotClass: 'bg-amber-500',
    badgeBg: 'bg-amber-100 dark:bg-amber-900/30',
    badgeText: 'text-amber-700 dark:text-amber-400',
    Icon: IconWarning,
  },
  nota: {
    label: 'Nota',
    dotClass: 'bg-gray-400',
    badgeBg: 'bg-gray-100 dark:bg-muted',
    badgeText: 'text-gray-600 dark:text-slate-300',
    Icon: IconStickyNote,
  },
};

const FILTER_OPTIONS: { key: TimelineFilter; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'progresso', label: 'Progresso' },
  { key: 'tarefa', label: 'Tarefas' },
  { key: 'problema', label: 'Problemas' },
  { key: 'documento', label: 'Documentos' },
];

export function TimelineDisplay({ events, title = 'Timeline', subtitle, ocultarFiltroTarefas = false }: TimelineDisplayProps) {
  const [activeFilter, setActiveFilter] = useState<TimelineFilter>('todos');

  const filtered = activeFilter === 'todos'
    ? events
    : events.filter((e) => e.tipo === activeFilter);

  return (
    <div>
      {/* Header */}
      <div className="mb-5">
        <h3 className="text-base font-bold text-gray-900 dark:text-foreground">{title}</h3>
        {subtitle && <p className="text-sm text-gray-500 dark:text-muted-foreground">{subtitle}</p>}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-6">
        {FILTER_OPTIONS.filter((opt) => !(ocultarFiltroTarefas && opt.key === 'tarefa')).map((opt) => {
          const count = opt.key === 'todos'
            ? events.length
            : events.filter((e) => e.tipo === opt.key).length;
          return (
            <button
              key={opt.key}
              onClick={() => setActiveFilter(opt.key)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer',
                activeFilter === opt.key
                  ? 'bg-primary text-white dark:text-primary-foreground'
                  : 'bg-gray-100 dark:bg-muted text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-white/10'
              )}
            >
              {opt.label}
              <span className={cn(
                'text-[10px] font-bold px-1.5 py-0.5 rounded-full',
                activeFilter === opt.key ? 'bg-white/20 text-white dark:bg-black/10 dark:text-primary-foreground' : 'bg-gray-200 dark:bg-white/10 text-gray-500 dark:text-slate-300'
              )}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Timeline list */}
      {filtered.length === 0 ? (
        <div className="text-center py-14">
          <IconTimeline className="text-4xl text-gray-200 dark:text-gray-700 in-data-[app=xgestao]:mx-auto" />
          <p className="text-sm font-semibold text-gray-500 mt-3 dark:text-muted-foreground">Nenhuma atualização encontrada</p>
          <p className="text-xs text-gray-400 mt-1 dark:text-muted-foreground">Sem eventos para o filtro selecionado.</p>
        </div>
      ) : (
        <div className="relative">
          <div className="absolute left-[15px] top-3 bottom-3 w-0.5 bg-gray-100 dark:bg-muted" />
          <div className="space-y-1">
            {filtered.map((event) => {
              const config = TIPO_CONFIG[event.tipo];
              const isProblema = event.tipo === 'problema';
              return (
                <div key={event.id} className="flex gap-4">
                  <div className="relative flex-shrink-0 mt-3">
                    <div className={cn('w-8 h-8 rounded-full flex items-center justify-center z-10 relative', `${config.dotClass}/20`)}>
                      <div className={cn('w-3 h-3 rounded-full', config.dotClass)} />
                    </div>
                  </div>
                  <div className={cn(
                    'flex-1 rounded-xl p-4 mb-2 border',
                    isProblema
                      ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800/40'
                      : 'bg-white dark:bg-card border-gray-100 dark:border-border'
                  )}>
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={cn(
                          'inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full',
                          config.badgeBg,
                          config.badgeText
                        )}>
                          <config.Icon className="text-[12px]" />
                          {config.label}
                        </span>
                        <span className="text-sm font-semibold text-gray-800 dark:text-foreground">
                          {event.titulo}
                        </span>
                      </div>
                      <time dateTime={event.data} className="text-xs text-gray-400 whitespace-nowrap dark:text-muted-foreground">
                        {formatTimelineDate(event.data)}
                      </time>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-slate-300 mb-2">{event.descricao}</p>
                    {event.autor && event.autor !== '—' && (
                      <p className="text-xs text-gray-400 flex items-center gap-1 dark:text-muted-foreground">
                        <IconPerson className="text-[12px]" />
                        {event.autor}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
