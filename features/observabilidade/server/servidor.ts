/**
 * Medição no servidor: tempo e resultado de cada rota de /api, erros, rotinas e
 * saúde do processo. Usa os canais de diagnóstico do próprio Node, sem alterar
 * rota nenhuma. Falha de envio some: medir nunca derruba nem atrasa o app.
 */
import { subscribe } from 'node:diagnostics_channel';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { areaDaRota, configuracaoOtel, criarFila, rotaSemIds, textoSemDados } from '../lib/otlp';

const ENVIO_MS = 10_000;
const SAUDE_MS = 60_000;

// No globalThis: o Next empacota instrumentation e rotas em separado, e as duas cópias usam a mesma fila.
const g = globalThis as typeof globalThis & { __xconMedicao?: ReturnType<typeof criarFila> };

function areaDeQuemChamou(req: IncomingMessage) {
  try {
    return areaDaRota(rotaSemIds(new URL(req.headers.referer ?? '').pathname));
  } catch {
    return undefined; // webhook, rotina ou chamada sem página de origem
  }
}

export function iniciarMedicaoServidor(): void {
  const config = configuracaoOtel();
  // REPLIT_DEPLOYMENT só existe no app publicado: o ambiente de desenvolvimento nunca envia.
  if (!config || g.__xconMedicao || process.env.REPLIT_DEPLOYMENT !== '1') return;

  const fila = criarFila(
    (body) => fetch(config.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ingest-key': config.chave },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    }),
    'xconstrucao-api',
  );
  g.__xconMedicao = fila;

  const inicios = new WeakMap<IncomingMessage, number>();
  subscribe('http.server.request.start', (m) => {
    inicios.set((m as { request: IncomingMessage }).request, performance.now());
  });
  subscribe('http.server.response.finish', (m) => {
    const { request, response } = m as { request: IncomingMessage; response: ServerResponse };
    const inicio = inicios.get(request);
    if (inicio === undefined || !request.url?.startsWith('/api/')) return;
    const area = areaDeQuemChamou(request);
    if (area === 'marketplace') return;
    const fim = Date.now();
    fila.registrar({
      nome: 'rota',
      tipo: 2,
      inicioMs: fim - (performance.now() - inicio),
      fimMs: fim,
      erro: response.statusCode >= 500,
      atributos: {
        'http.route': rotaSemIds(request.url),
        'http.request.method': request.method,
        'http.response.status_code': response.statusCode,
        'pagina.area': area,
      },
    });
  });

  const atraso = monitorEventLoopDelay({ resolution: 20 });
  atraso.enable();
  setInterval(() => {
    const agora = Date.now();
    fila.registrar({
      nome: 'saude_processo', inicioMs: agora, fimMs: agora,
      atributos: {
        'processo.memoria_mb': Math.round(process.memoryUsage().rss / 1_048_576),
        'processo.atraso_p99_ms': Math.round(atraso.percentile(99) / 1e6),
        'processo.ligado_s': Math.round(process.uptime()),
      },
    });
    atraso.reset();
  }, SAUDE_MS).unref();
  setInterval(() => void fila.despachar(), ENVIO_MS).unref();
}

/** Erro já tratado pelo `logError` ou pelo Next. Sem usuário e sem dado da mensagem. */
export function medirErro(mensagem: string, rota: string | undefined, origem: string): void {
  const agora = Date.now();
  g.__xconMedicao?.registrar({
    nome: 'erro', inicioMs: agora, fimMs: agora, erro: true,
    atributos: {
      'erro.resumo': textoSemDados(mensagem),
      'erro.origem': origem,
      // `route` também recebe nomes internos, como "bootstrap.schema-health".
      'http.route': rota?.startsWith('/') ? rotaSemIds(rota) : rota?.slice(0, 60),
    },
  });
}

export function medirRotina(nome: string, falhou: boolean, inicio: Date, fim: Date): void {
  // Cada partida do servidor roda dezenas de `bootstrap.*`: só interessa quando falha.
  if (!falhou && nome.startsWith('bootstrap.')) return;
  g.__xconMedicao?.registrar({
    nome: 'rotina', inicioMs: inicio.getTime(), fimMs: fim.getTime(), erro: falhou,
    atributos: { 'rotina.nome': nome.slice(0, 60) },
  });
}
