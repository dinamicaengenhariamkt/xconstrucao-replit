'use client';

/**
 * Faixa de conexão do painel (10/12/2026). Sem internet, o React Query segura as
 * gravações e envia quando a rede volta, desde que o app continue aberto: a
 * faixa explica isso e o navegador pergunta antes de fechar com envio pendente.
 * Mesmo estilo das faixas de teste grátis e de instalar o app.
 *
 * 15/12/2026: também avisa quando a sessão acabou de vez. O login abre em outra
 * aba para não perder o formulário; a próxima ação que der certo tira a faixa.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useMutationState } from '@tanstack/react-query';
import { RiLockLine, RiWifiOffLine } from 'react-icons/ri';
import { XGESTAO_LOGIN_HREF } from '../routes';
import { EVENTO_SESSAO } from './envio';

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

  const [sessaoEncerrada, setSessaoEncerrada] = useState(false);

  useEffect(registrarServiceWorker, []);

  useEffect(() => {
    const aoMudar = (evento: Event) => setSessaoEncerrada((evento as CustomEvent<boolean>).detail);
    window.addEventListener(EVENTO_SESSAO, aoMudar);
    return () => window.removeEventListener(EVENTO_SESSAO, aoMudar);
  }, []);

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
      {/* Fora do painel e acima das janelas: o aviso nasce com um formulário aberto.
          Parar o toque aqui impede a janela de fechar e levar o que foi digitado. */}
      {sessaoEncerrada && createPortal(
        <div
          role="status"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed inset-x-3 bottom-3 z-[90] flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-background px-4 py-3 text-sm text-foreground shadow-lg sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-3 sm:w-max sm:max-w-[calc(100vw-2rem)] sm:-translate-x-1/2"
          data-testid="xgestao-aviso-sessao"
        >
          <RiLockLine className="shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">Sua sessão expirou por segurança. Entre de novo e continue de onde parou.</span>
          <a href={XGESTAO_LOGIN_HREF} target="_blank" rel="noopener" className="font-semibold underline underline-offset-2">
            Entrar de novo
          </a>
        </div>,
        document.body,
      )}
    </div>
  );
}
