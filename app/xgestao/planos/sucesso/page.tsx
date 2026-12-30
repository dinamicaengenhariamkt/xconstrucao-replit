'use client';

/**
 * XG33 AJ-01 — retorno do checkout de assinatura do xgestão.
 *
 * Mesma mecânica de `/planos/sucesso` (marketplace): a ativação acontece no
 * webhook do gateway, então a tela consulta o plano até ele mudar. A diferença é
 * o produto: lê o plano da persona xgestão e devolve o assinante ao dashboard do
 * xgestão. Fica sob `app/xgestao/`, então herda o layout com a guarda de acesso.
 */

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { RiCheckboxCircleFill, RiLoader4Line, RiTimeLine, RiArrowRightLine } from 'react-icons/ri';
import type { PerfilPlano } from '@features/planos/ui/use-planos';
import { XGESTAO_HOME } from '@features/xgestao/routes';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 10000;
// Depois do "Quase lá!" a tela segue conferindo, mais devagar, por 3 minutos.
const POLL_LENTO_MS = 5000;
const POLL_MAXIMO_MS = 3 * 60 * 1000;
const PLANO_HREF = '/xgestao/configuracoes?tab=plano';

async function fetchPerfilPlanoXgestao(): Promise<PerfilPlano> {
  const res = await fetchSeguro('/api/perfil/plano?persona=xgestao', { cache: 'no-store' });
  if (!res.ok) throw new Error('Erro ao verificar plano');
  return res.json();
}

type Status = 'polling' | 'activated' | 'timeout';

export default function XGestaoPlanoSucessoPage() {
  const startTimeRef = useRef<number>(Date.now());
  const [status, setStatus] = useState<Status>('polling');
  const [tierInicial, setTierInicial] = useState<string | null>(null);
  // XG35 — no teste do Pro, assinar o Pro não muda o tier: a ativação aparece
  // como "deixou de estar em teste" com plano pago.
  const [estavaEmTeste, setEstavaEmTeste] = useState(false);
  // XG50 — quem volta com cancelamento agendado ou inadimplente assina o mesmo
  // plano: a ativação aparece como a saída desses estados.
  const [estavaCancelandoOuAtrasado, setEstavaCancelandoOuAtrasado] = useState(false);

  const { data, isError } = useQuery<PerfilPlano, Error>({
    queryKey: ['xgestao', 'plano', 'sucesso-poll'],
    queryFn: fetchPerfilPlanoXgestao,
    refetchInterval: () =>
      status === 'activated' || Date.now() - startTimeRef.current > POLL_MAXIMO_MS
        ? false
        : status === 'polling' ? POLL_INTERVAL_MS : POLL_LENTO_MS,
    staleTime: 0,
    gcTime: 0,
    retry: 2,
  });

  useEffect(() => {
    if (!data) return;

    if (tierInicial === null) {
      setTierInicial(data.plano);
      setEstavaEmTeste(Boolean(data.teste?.emTeste));
      setEstavaCancelandoOuAtrasado(Boolean(data.cancelamentoAgendado || data.inadimplente || data.somenteLeitura));
      return;
    }

    const saiuDoTeste = estavaEmTeste && !data.teste?.emTeste;
    const voltou = estavaCancelandoOuAtrasado && !data.cancelamentoAgendado && !data.inadimplente && !data.somenteLeitura;
    if (data.plano !== 'free' && (data.plano !== tierInicial || saiuDoTeste || voltou)) {
      setStatus('activated');
      return;
    }

    if (Date.now() - startTimeRef.current >= POLL_TIMEOUT_MS) {
      setStatus('timeout');
    }
  }, [data, tierInicial, estavaEmTeste, estavaCancelandoOuAtrasado]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (status === 'polling') setStatus('timeout');
    }, POLL_TIMEOUT_MS + POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <div className="flex items-center justify-center px-4 py-12" data-testid="xgestao-plano-sucesso-page">
      <div className="w-full max-w-md bg-white dark:bg-card rounded-2xl shadow-sm border border-gray-100 dark:border-border p-8 text-center space-y-6">
        {status === 'polling' && !isError && (
          <>
            <div className="flex justify-center">
              <RiLoader4Line className="w-16 h-16 text-primary animate-spin" data-testid="icon-polling-spinner" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-foreground">
                Pagamento registrado!
              </h1>
              <p className="text-gray-500 dark:text-muted-foreground text-sm leading-relaxed">
                Sua assinatura será ativada em instantes. Aguarde enquanto confirmamos com a operadora.
              </p>
            </div>
            <div className="h-1.5 w-full bg-gray-100 dark:bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full animate-pulse w-3/4" />
            </div>
          </>
        )}

        {status === 'activated' && (
          <>
            <div className="flex justify-center">
              <RiCheckboxCircleFill className="w-16 h-16 text-emerald-500 dark:text-emerald-400" data-testid="icon-activated" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-foreground">
                Assinatura ativada!
              </h1>
              <p className="text-gray-500 dark:text-muted-foreground text-sm leading-relaxed">
                Seu plano{' '}
                <span className="font-semibold text-gray-900 dark:text-foreground">
                  {data?.catalogo?.nome ?? data?.plano}
                </span>{' '}
                já está ativo.
              </p>
              {data?.cobranca?.proximaEm && (
                <p className="text-gray-500 dark:text-muted-foreground text-sm leading-relaxed" data-testid="xgestao-sucesso-cobranca">
                  {data.cobranca.primeiraCobranca ? '1ª cobrança' : 'Próxima cobrança'} em{' '}
                  {new Date(data.cobranca.proximaEm).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}:{' '}
                  {(data.cobranca.valor + data.cobranca.diferencaPendente).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  {' '}por {data.cobranca.ciclo === 'anual' ? 'ano' : 'mês'}.
                </p>
              )}
            </div>
            <Link
              href={XGESTAO_HOME}
              className="inline-flex items-center gap-2 bg-primary text-white dark:text-primary-foreground font-semibold px-6 py-3 rounded-xl hover:bg-primary/90 transition-colors text-sm"
              data-testid="link-ir-dashboard"
            >
              Ir para o dashboard
              <RiArrowRightLine className="w-4 h-4" />
            </Link>
          </>
        )}

        {(status === 'timeout' || isError) && status !== 'activated' && (
          <>
            <div className="flex justify-center">
              <RiTimeLine className="w-16 h-16 text-amber-500 dark:text-amber-400" data-testid="icon-timeout" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-gray-900 dark:text-foreground">
                Quase lá!
              </h1>
              <p className="text-gray-500 dark:text-muted-foreground text-sm leading-relaxed">
                {isError
                  ? 'Não foi possível verificar a assinatura agora. Confira o seu plano em instantes.'
                  : 'O Asaas recebeu seu cartão e estamos confirmando o pagamento. Esta tela atualiza sozinha nos próximos minutos.'}
                <br /><br />
                Se o plano não aparecer ativo em alguns minutos, entre em contato com o suporte.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link
                href={PLANO_HREF}
                className="inline-flex items-center justify-center gap-2 border border-gray-200 dark:border-border font-semibold px-6 py-3 rounded-xl hover:bg-gray-50 dark:hover:bg-muted transition-colors text-sm"
                data-testid="link-ver-plano"
              >
                Ver meu plano
              </Link>
              <Link
                href={XGESTAO_HOME}
                className="inline-flex items-center justify-center gap-2 bg-primary text-white dark:text-primary-foreground font-semibold px-6 py-3 rounded-xl hover:bg-primary/90 transition-colors text-sm"
                data-testid="link-ir-dashboard-timeout"
              >
                Ir para o dashboard
                <RiArrowRightLine className="w-4 h-4" />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
