'use client';

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from '@shared/lib/utils';
import { formatCurrencyCompact, formatCurrencyRounded } from '@shared/lib/formatters';
import { IconAnalytics, IconAttachMoney, IconPayments, IconReceiptLong, IconTrendingUp } from '@shared/components/icons';
import type { MarginVariant, ProfitMetrics, ProfitSummaryData } from '@features/shared/profit';
import { CLASSE_SUPERFICIE_CARD, IndicadorCard } from '@features/xgestao/components/painel/IndicadorCard';

// Cópia do ProfitSummary/ProfitCard (compartilhados com o marketplace, que
// ficam intactos) com os cards do xgestão: o mesmo IndicadorCard do Dashboard,
// com a linha no topo e o relevo no hover.

const COR_ICONE = {
  receita: 'bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-300',
  custo: 'bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-300',
  lucro: 'bg-green-50 text-green-600 dark:bg-green-900/20 dark:text-green-300',
  margem: 'bg-purple-50 text-purple-600 dark:bg-purple-900/20 dark:text-purple-300',
};

const ROTULO_MARGEM: Record<MarginVariant, string> = { success: 'Saudável', warning: 'Atenção', error: 'Crítica' };

function variacaoMargem(margem: number): MarginVariant {
  if (margem >= 15) return 'success';
  if (margem >= 5) return 'warning';
  return 'error';
}

function formatarMargem(margem: number) {
  return `${margem.toFixed(1).replace('.', ',')}%`;
}

function Cabecalho({ titulo, descricao, extra }: { titulo: string; descricao: string; extra?: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-lg font-semibold tracking-tight text-gray-900 dark:text-foreground">
          <IconPayments className="size-5 shrink-0 text-primary" aria-hidden />
          {titulo}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>
      </div>
      {extra && <span className="shrink-0 text-xs text-muted-foreground">{extra}</span>}
    </div>
  );
}

function CardsLucro({ metrics, mostrarCusto, testId }: { metrics: ProfitMetrics; mostrarCusto: boolean; testId: string }) {
  const variacao = variacaoMargem(metrics.margem);
  return (
    <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0', mostrarCusto && 'sm:grid-cols-2 xl:grid-cols-4')}>
      <IndicadorCard
        compact
        label="Receita total"
        value={formatCurrencyRounded(metrics.receitaTotal)}
        icon={IconAttachMoney}
        iconBgColor={COR_ICONE.receita}
        testId={`${testId}-receita`}
      />
      {mostrarCusto && (
        <IndicadorCard
          compact
          label="Custo total"
          value={formatCurrencyRounded(metrics.custoTotal)}
          icon={IconReceiptLong}
          iconBgColor={COR_ICONE.custo}
          testId={`${testId}-custo`}
        />
      )}
      <IndicadorCard
        compact
        label="Lucro estimado"
        value={formatCurrencyRounded(metrics.lucroEstimado)}
        icon={IconTrendingUp}
        iconBgColor={COR_ICONE.lucro}
        badge={metrics.lucroEstimado < 0 ? { label: 'Prejuízo', variant: 'error' } : undefined}
        testId={`${testId}-lucro`}
      />
      <IndicadorCard
        compact
        label={mostrarCusto ? 'Margem' : 'Margem média'}
        value={formatarMargem(metrics.margem)}
        icon={IconAnalytics}
        iconBgColor={COR_ICONE.margem}
        badge={{ label: ROTULO_MARGEM[variacao], variant: variacao }}
        testId={`${testId}-margem`}
      />
    </div>
  );
}

/** Lucro agregado (Financeiro e detalhe do assinante): 3 cards e a tendência de 6 meses. */
export function ResumoLucroXgestao({
  summary,
  titulo,
  descricao,
  testId = 'xgestao-lucro',
}: {
  summary: ProfitSummaryData;
  titulo: string;
  descricao: string;
  testId?: string;
}) {
  const { metrics, trend, totalObras } = summary;
  return (
    <div className={cn(CLASSE_SUPERFICIE_CARD, 'space-y-5 p-5')} data-testid={testId}>
      <Cabecalho titulo={titulo} descricao={descricao} extra={`${totalObras} obras`} />
      <CardsLucro metrics={metrics} mostrarCusto={false} testId={testId} />
      <div>
        <p className="mb-2 text-xs font-semibold text-muted-foreground">Tendência de lucro (6 meses)</p>
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="xgestao-lucro-gradiente" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22846D" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#22846D" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="mes" stroke="currentColor" fontSize={11} tickLine={false} axisLine={false} className="text-muted-foreground" />
              <YAxis hide />
              <Tooltip
                formatter={(value: number) => [formatCurrencyCompact(value), 'Lucro']}
                contentStyle={{ borderRadius: 8, fontSize: 12 }}
              />
              <Area type="monotone" dataKey="lucro" stroke="#22846D" strokeWidth={2} fill="url(#xgestao-lucro-gradiente)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

/** Lucro de uma obra (detalhe da obra no admin): receita, custo, lucro e margem. */
export function LucroObraXgestao({
  metrics,
  titulo,
  descricao,
  testId = 'xgestao-lucro-obra',
}: {
  metrics: ProfitMetrics;
  titulo: string;
  descricao: string;
  testId?: string;
}) {
  return (
    <div className={cn(CLASSE_SUPERFICIE_CARD, 'space-y-5 p-5')} data-testid={testId}>
      <Cabecalho titulo={titulo} descricao={descricao} />
      <CardsLucro metrics={metrics} mostrarCusto testId={testId} />
    </div>
  );
}
