/**
 * PostHog (conta própria da XConstrução, EUA). Só páginas e fluxos com nome:
 * sem gravação de tela, sem captura automática de cliques, sem cookie. O
 * identificador fica na aba (sessionStorage) e some quando ela fecha; com a
 * pessoa logada, usa o id interno da conta, nunca nome, e-mail ou documento.
 */
import posthog from 'posthog-js';
import { areaDaRota } from './otlp';
import { ligarEnvio } from './jornada';
import { soPermitidos } from './permitidos';

/** Chave pública, só de escrita: foi feita para ficar no navegador. */
const CHAVE = 'phc_rNjZJuK3RjxFnGYLuSec5ujNyWnXkJNPn5fJcyPyRDBP';

let rotaAtual = '/';

export function iniciarPosthog(appInstalado: boolean, papel: () => 'visitante' | 'assinante' | 'admin') {
  posthog.init(CHAVE, {
    api_host: 'https://us.i.posthog.com',
    persistence: 'sessionStorage',
    person_profiles: 'identified_only',
    respect_dnt: true,
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: true,
    capture_performance: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_exceptions: false,
    disable_session_recording: true,
    disable_surveys: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    before_send: (evento) => {
      if (!evento) return null;
      const rota = typeof evento.properties.rota === 'string' ? evento.properties.rota : rotaAtual;
      const area = areaDaRota(rota);
      if (area === 'marketplace' && rota !== '/onboarding') return null;
      evento.properties = { ...soPermitidos(evento.properties, location.origin, rota), area, papel: papel(), app_instalado: appInstalado };
      // A biblioteca guarda aqui o endereço completo da primeira visita.
      delete evento.$set;
      delete evento.$set_once;
      return evento;
    },
  });
  ligarEnvio(({ nome, rota, em, dados }) => {
    rotaAtual = rota;
    posthog.capture(nome, { ...dados, rota }, { timestamp: em });
  });
  return {
    identificar: (id: string) => posthog.identify(id),
    esquecer: () => posthog.reset(),
  };
}
