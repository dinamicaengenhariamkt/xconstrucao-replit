/**
 * Percebe, de fora, o que as telas fazem: janelas que abrem e fecham, gravações
 * do login e cadastro e cliques repetidos. Assim nenhuma tela precisa de código
 * de medição, e o login compartilhado com o marketplace não muda.
 */
import { EVENTO_SESSAO } from '@features/xgestao/sincronia/envio';
import { fluxoDaJanela, type NomeFluxo } from './fluxos';
import { abrirFluxo, fecharFluxo, medirGravacao, registrar } from './jornada';

/** Rotas de entrada: só recebem POST e não passam pelo `fetchSeguro`. */
const ENTRADA = /^\/api\/(auth\/(login|oauth-convert|2fa\/verificar|register|resend-verification|forgot-password|reset-password|definir-senha-inicial|change-password-forced|logout)|onboarding\/concluir)$/;

const JANELA = '[role="dialog"],[role="alertdialog"]';

function tituloDe(janela: Element): string {
  const id = janela.getAttribute('aria-labelledby');
  return (id ? document.getElementById(id)?.textContent : null) ?? '';
}

export function observar(medindo: () => boolean): void {
  const janelas = new Map<Element, NomeFluxo>();
  // As janelas são filhas diretas do body: não é preciso vigiar a página inteira.
  new MutationObserver((mudancas) => {
    for (const m of mudancas) {
      for (const no of m.removedNodes) {
        const fluxo = janelas.get(no as Element);
        if (!fluxo) continue;
        janelas.delete(no as Element);
        fecharFluxo(fluxo, { campo_invalido: (no as Element).querySelector('[aria-invalid="true"]') !== null });
      }
      for (const no of m.addedNodes) {
        if (!(no instanceof Element)) continue;
        const janela = no.matches(JANELA) ? no : no.querySelector(JANELA);
        if (!janela || !medindo()) continue;
        const fluxo = fluxoDaJanela(tituloDe(janela));
        if (!fluxo) continue;
        janelas.set(no, fluxo);
        abrirFluxo(fluxo);
      }
    }
  }).observe(document.body, { childList: true });

  try {
    new PerformanceObserver((lista) => {
      for (const r of lista.getEntries() as PerformanceResourceTiming[]) {
        const url = new URL(r.name, location.href);
        const status = (r as { responseStatus?: number }).responseStatus;
        // O Safari antigo não informa o código: sem certeza, não registra.
        if (url.origin !== location.origin || !status || !ENTRADA.test(url.pathname) || !medindo()) continue;
        medirGravacao('POST', url.pathname, status, r.duration);
      }
    }).observe({ type: 'resource', buffered: true });
  } catch {
    // Navegador sem essa medida: as páginas e as janelas seguem medidas.
  }

  window.addEventListener(EVENTO_SESSAO, (e) => {
    if ((e as CustomEvent<boolean>).detail && medindo()) registrar('sessao_encerrada');
  });

  // Três cliques em menos de um segundo no mesmo lugar: a pessoa espera algo que não vem.
  let ultimos: { alvo: EventTarget | null; em: number }[] = [];
  document.addEventListener('click', (e) => {
    const alvo = e.target instanceof Element ? e.target.closest('button,a,[role="button"]') ?? e.target : null;
    const em = Date.now();
    ultimos = [...ultimos.filter((c) => c.alvo === alvo && em - c.em < 1000), { alvo, em }];
    if (ultimos.length !== 3 || !medindo()) return;
    const botao = alvo?.getAttribute('data-testid')?.replace(/[-_]?[0-9a-f]{8}-[0-9a-f-]{27}|[-_]?\d+/gi, '').slice(0, 60);
    registrar('cliques_repetidos', { botao });
  }, { capture: true, passive: true });
}
