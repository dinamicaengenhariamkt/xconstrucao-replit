'use client';

import { TimelineDisplay } from '@features/shared/components/TimelineDisplay';
import { useAtividadesObra, toAtividadeDisplay } from '@features/atividades/hooks/use-atividades';
import type { TimelineEvent } from '../types';

interface TimelineSectionProps {
  /** ID real da obra para hidratar do feed J07. */
  obraId: string;
  /** Eventos de fallback (derivados do build-detalhe server) — mostrados enquanto a query carrega. */
  fallbackEvents?: TimelineEvent[];
  ocultarFiltroTarefas?: boolean;
}

export function TimelineSection({ obraId, fallbackEvents = [], ocultarFiltroTarefas = false }: TimelineSectionProps) {
  const { data, isLoading } = useAtividadesObra(obraId, 100);

  const events: TimelineEvent[] = isLoading || !data
    ? fallbackEvents
    : data.items.map((item) => {
        const d = toAtividadeDisplay(item, 'empreiteiro');
        return {
          id: d.id,
          tipo: d.tipoTimeline,
          titulo: d.titulo,
          descricao: d.descricao,
          // Work timeline shows attribution only for an actor the server
          // actually resolved; the shared marketplace timeline keeps its
          // existing display policy.
          autor: item.actorName?.trim() || null,
          data: d.createdAt,
        };
      });

  return (
    <div
      className="bg-white dark:bg-card p-8 in-data-[app=xgestao]:max-sm:p-4 rounded-2xl border border-gray-100 dark:border-border shadow-sm"
      data-tour="aba-timeline"
    >
      <TimelineDisplay
        events={events}
        title="Timeline Operacional"
        subtitle="Histórico real de eventos desta obra"
        ocultarFiltroTarefas={ocultarFiltroTarefas}
      />
    </div>
  );
}
