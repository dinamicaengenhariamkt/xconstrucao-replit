/**
 * Medição de desempenho no formato aberto OpenTelemetry (OTLP/JSON), enviada ao
 * SigNoz. Vale para o navegador e para o servidor, sem SDK: o formato é simples
 * e a biblioteca oficial pesaria na página. Nunca vai dado de pessoa: sem id de
 * usuário, sem texto digitado, sem busca da URL; a rota sai sem identificadores.
 */
export type Atributos = Record<string, string | number | boolean | undefined>;

export type Medida = {
  nome: string;
  inicioMs: number;
  fimMs: number;
  /** 1 interno (padrão), 2 servidor, 3 chamada a outro serviço. */
  tipo?: 1 | 2 | 3;
  erro?: boolean;
  atributos?: Atributos;
};

export type Servico = 'xconstrucao-web' | 'xconstrucao-api';

/** Palavras de rota são minúsculas com hífen; o resto é id, token ou código. */
const PALAVRA = /^(?=.{1,30}$)[a-z]+(-[a-z]+)*$/;

/** "/xgestao/obras/8f1c…" → "/xgestao/obras/:id"; "/publico/obra/<token>" → "/publico/obra/:id". */
export function rotaSemIds(caminho: string): string {
  const partes = caminho.replace(/[?#].*$/, '').split('/').filter(Boolean);
  const publico = partes[0] === 'api' ? 1 : 0;
  const rota = partes.map((parte, i) => {
    // O token do link público é a credencial da obra: sai sempre, qualquer que seja o formato.
    if (partes[publico] === 'publico' && i >= publico + 2) return ':id';
    return parte === '2fa' || PALAVRA.test(parte) ? parte : ':id';
  });
  return `/${rota.join('/')}`.slice(0, 120);
}

export type Area = 'site' | 'xgestao' | 'admin-xgestao' | 'marketplace';

const DO_MARKETPLACE = new Set(['contratante', 'empreiteiro', 'anunciante', 'dashboard', 'admin', 'onboarding', 'planos']);

export function areaDaRota(rota: string): Area {
  const [a, b] = rota.split('/').filter(Boolean);
  if (a === 'xgestao') return 'xgestao';
  if (a === 'admin' && b === 'xgestao') return 'admin-xgestao';
  return DO_MARKETPLACE.has(a ?? '') ? 'marketplace' : 'site';
}

/** Mensagem de erro sem e-mail, link, número longo nem texto entre aspas. */
export function textoSemDados(texto: string): string {
  return texto
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/[^\s@"']+@[^\s@"']+/g, '[email]')
    .replace(/(["'`])(?:(?!\1).)*\1/g, '[texto]')
    .replace(/[\w-]*\d[\w-]{7,}/g, '[id]')
    .replace(/\d[\d.\-/ ]{5,}\d/g, '[numero]')
    .slice(0, 160);
}

function valor(v: string | number | boolean) {
  if (typeof v === 'boolean') return { boolValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { intValue: String(v) } : { doubleValue: v };
  return { stringValue: v.slice(0, 200) };
}

function lista(atributos: Atributos) {
  return Object.entries(atributos)
    .filter((par): par is [string, string | number | boolean] => par[1] !== undefined && !Number.isNaN(par[1]))
    .map(([key, v]) => ({ key, value: valor(v) }));
}

function hex(tamanho: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(tamanho / 2));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Como texto: em nanossegundos o número passa do inteiro seguro do JavaScript. */
const nanos = (ms: number) => `${Math.max(0, Math.round(ms * 1000))}000`;

export function corpoOtlp(servico: Servico, recurso: Atributos, medidas: Medida[]): string {
  return JSON.stringify({
    resourceSpans: [{
      resource: {
        attributes: lista({
          ...recurso,
          'service.name': servico,
          'service.namespace': 'xconstrucao',
          'deployment.environment': 'prod',
        }),
      },
      scopeSpans: [{
        scope: { name: 'xconstrucao' },
        spans: medidas.map((m) => ({
          traceId: hex(32),
          spanId: hex(16),
          name: m.nome,
          kind: m.tipo ?? 1,
          startTimeUnixNano: nanos(m.inicioMs),
          endTimeUnixNano: nanos(Math.max(m.fimMs, m.inicioMs)),
          attributes: lista(m.atributos ?? {}),
          status: { code: m.erro ? 2 : 0 },
        })),
      }],
    }],
  });
}

const FILA_MAXIMA = 300;
const POR_ENVIO = 50;

/** Fila com teto: com o SigNoz fora do ar, perde a medição mais antiga e o app segue igual. */
export function criarFila(enviar: (corpo: string) => Promise<unknown>, servico: Servico, recurso: Atributos = {}) {
  const fila: Medida[] = [];
  return {
    registrar(medida: Medida) {
      fila.push(medida);
      if (fila.length > FILA_MAXIMA) fila.shift();
    },
    async despachar() {
      while (fila.length > 0) {
        await enviar(corpoOtlp(servico, recurso, fila.splice(0, POR_ENVIO))).catch(() => undefined);
      }
    },
    pendentes: () => fila.length,
  };
}

/** As duas variáveis existem só nos segredos da publicação. Sem elas, nada é medido. */
export function configuracaoOtel(): { url: string; chave: string } | null {
  const url = process.env.NEXT_PUBLIC_OTEL_URL;
  const chave = process.env.NEXT_PUBLIC_OTEL_KEY;
  return url && chave ? { url: `${url.replace(/\/+$/, '')}/v1/traces`, chave } : null;
}
