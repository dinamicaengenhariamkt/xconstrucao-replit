/**
 * Medição no navegador: Core Web Vitals (biblioteca oficial do Google), carga da
 * página, chamadas a /api e erros de JavaScript. Baixada num pedaço à parte,
 * depois que a página fica ociosa. Sem cookie, sem armazenamento, sem visitante.
 * Só o site público e o xgestão são medidos; as áreas do marketplace ficam fora.
 */
import { onCLS, onFCP, onINP, onLCP, onTTFB, type MetricWithAttribution } from 'web-vitals/attribution';
import { areaDaRota, criarFila, rotaSemIds, textoSemDados, type Atributos } from './otlp';

const ENVIO_MS = 30_000;

function instalado(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** O elemento culpado, só pela forma ("main>img.capa"): nunca o texto. */
function alvo(m: MetricWithAttribution): string | undefined {
  if (m.name === 'LCP') return m.attribution.target;
  if (m.name === 'CLS') return m.attribution.largestShiftTarget;
  if (m.name === 'INP') return m.attribution.interactionTarget;
  return undefined;
}

export function iniciarMedicao(config: { url: string; chave: string }) {
  const fila = criarFila(
    (body) => fetch(config.url, {
      method: 'POST',
      keepalive: true, // o envio sobrevive à aba fechando
      credentials: 'omit',
      referrerPolicy: 'no-referrer', // o endereço do link público é a credencial da obra
      headers: { 'content-type': 'application/json', 'x-ingest-key': config.chave },
      body,
    }),
    'xconstrucao-web',
    { 'browser.mobile': window.matchMedia('(pointer: coarse)').matches, 'app.instalado': instalado() },
  );

  const registrar = (
    nome: string, inicioMs: number, fimMs: number, atributos: Atributos,
    extra: { erro?: boolean; tipo?: 3; rota?: string } = {},
  ) => {
    const rota = extra.rota ?? rotaSemIds(location.pathname);
    const area = areaDaRota(rota);
    if (area === 'marketplace') return;
    fila.registrar({ nome, inicioMs, fimMs, erro: extra.erro, tipo: extra.tipo, atributos: { 'pagina.rota': rota, 'pagina.area': area, ...atributos } });
  };

  const origem = performance.timeOrigin;
  // LCP, FCP, TTFB e CLS são da página que abriu, mesmo que a pessoa já tenha navegado.
  const rotaDeEntrada = rotaSemIds(location.pathname);
  const vital = (m: MetricWithAttribution) => {
    registrar('web_vital', origem, origem + (m.name === 'CLS' ? 0 : m.value), {
      'vital.nome': m.name,
      'vital.valor': Math.round(m.value * 1000) / 1000,
      'vital.nota': m.rating,
      'vital.alvo': alvo(m)?.replace(/#[^\s>.]+/g, '#id'),
      'nav.tipo': m.navigationType,
    }, { rota: rotaDeEntrada });
  };
  onTTFB(vital);
  onFCP(vital);
  onLCP(vital);
  onCLS(vital);
  onINP(vital);

  const carga = () => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.loadEventEnd > 0) {
      registrar('pagina_carga', origem, origem + nav.loadEventEnd, { 'nav.tipo': nav.type, 'pagina.bytes': nav.transferSize }, { rota: rotaDeEntrada });
    }
  };
  carga();

  try {
    new PerformanceObserver((lista) => {
      for (const r of lista.getEntries() as PerformanceResourceTiming[]) {
        const url = new URL(r.name, location.href);
        if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) continue;
        const status = (r as { responseStatus?: number }).responseStatus || undefined;
        registrar('api', origem + r.startTime, origem + r.responseEnd, {
          'http.route': rotaSemIds(url.pathname),
          'http.response.status_code': status,
        }, { tipo: 3, erro: (status ?? 200) >= 500 });
      }
    }).observe({ type: 'resource', buffered: true });
  } catch {
    // Navegador antigo, sem essa medida: segue com as outras.
  }

  const erroJs = (motivo: unknown) => {
    const e = motivo instanceof Error ? motivo : new Error(String(motivo));
    const agora = Date.now();
    registrar('erro_js', agora, agora, { 'erro.tipo': e.name.slice(0, 40), 'erro.resumo': textoSemDados(e.message) }, { erro: true });
  };
  window.addEventListener('error', (e) => { if (e.error) erroJs(e.error); });
  window.addEventListener('unhandledrejection', (e) => erroJs(e.reason));

  setInterval(() => void fila.despachar(), ENVIO_MS);
  // Depois dos ouvintes da biblioteca, que fecha LCP, CLS e INP nesse mesmo momento.
  const aoSair = () => setTimeout(() => void fila.despachar(), 0);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') aoSair(); });
  window.addEventListener('pagehide', () => void fila.despachar());
  return fila;
}
