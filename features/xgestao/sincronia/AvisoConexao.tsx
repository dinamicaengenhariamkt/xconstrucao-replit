'use client';

/**
 * Faixa de conexão do painel (10/12/2026). Sem internet, o React Query segura as
 * gravações e envia quando a rede volta, desde que o app continue aberto: a
 * faixa explica isso e o navegador pergunta antes de fechar com envio pendente.
 * Mesmo estilo das faixas de teste grátis e de instalar o app.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { useMutationState } from '@tanstack/react-query';
import { RiWifiOffLine } from 'react-icons/ri';

function assinar(aoMudar: () => void) {
  window.addEventListener('online', aoMudar);
  window.addEventListener('offline', aoMudar);
  return () => {
    window.removeEventListener('online', aoMudar);
    window.removeEventListener('offline', aoMudar);
  };
}

function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Falhar aqui só tira a tela "sem internet"; o app segue igual.
  navigator.serviceWorker.register('/sw-xgestao.js', { scope: '/xgestao', updateViaCache: 'none' }).catch(() => undefined);
}

export function AvisoConexao() {
  const online = useSyncExternalStore(assinar, () => navigator.onLine, () => true);
  const pendentes = useMutationState({ filters: { predicate: (m) => m.state.isPaused } }).length;

  useEffect(registrarServiceWorker, []);

  useEffect(() => {
    if (pendentes === 0) return;
    const avisar = (evento: BeforeUnloadEvent) => evento.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [pendentes]);

  return (
    <div role="status" aria-live="polite">
      {!online && (
        <div
          className="flex items-center gap-2 border-b border-primary/10 bg-primary/5 px-4 py-2 text-xs text-gray-700 dark:text-slate-300 sm:text-sm"
          data-testid="xgestao-aviso-sem-conexao"
        >
          <RiWifiOffLine className="shrink-0" aria-hidden />
          <span className="min-w-0">
            {pendentes === 0 && 'Sem internet. Você está vendo os últimos dados carregados.'}
            {pendentes === 1 && 'Sem internet. 1 alteração espera o sinal e será enviada sozinha. Não feche o app.'}
            {pendentes > 1 && `Sem internet. ${pendentes} alterações esperam o sinal e serão enviadas sozinhas. Não feche o app.`}
          </span>
        </div>
      )}
    </div>
  );
}
