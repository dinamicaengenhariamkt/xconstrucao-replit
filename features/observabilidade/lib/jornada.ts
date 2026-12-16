/**
 * Acompanha os fluxos abertos e transforma em eventos: iniciado, concluído, erro
 * e abandonado. Leve de propósito: as telas importam só isto, e a biblioteca do
 * PostHog baixa depois, à parte. Nunca recebe o que a pessoa preencheu.
 */
import { ehLimiteDoPlano, fluxoDaChamada, type NomeFluxo } from './fluxos';
import { rotaSemIds } from './otlp';

export type NomeEvento =
  | '$pageview' | 'xgestao_aberto' | 'sessao_encerrada' | 'cliques_repetidos' | 'limite_do_plano_atingido'
  | 'fluxo_iniciado' | 'fluxo_passo' | 'fluxo_concluido' | 'fluxo_erro' | 'fluxo_abandonado';
type Dados = Record<string, string | number | boolean | undefined>;
export type Evento = { nome: NomeEvento; rota: string; em: Date; dados?: Dados };

let enviar: ((evento: Evento) => void) | null = null;
const espera: Evento[] = [];

export function registrar(nome: NomeEvento, dados?: Dados, rota = rotaSemIds(window.location.pathname)): void {
  const evento = { nome, rota, em: new Date(), dados };
  if (enviar) enviar(evento);
  // Sem a medição ligada (desenvolvimento, testes), a fila não cresce além disto.
  else if (espera.length < 50) espera.push(evento);
}

export function ligarEnvio(fn: (evento: Evento) => void): void {
  enviar = fn;
  espera.splice(0).forEach(fn);
}

type Aberto = { inicio: number; erros: number; concluido: boolean };
const abertos = new Map<NomeFluxo, Aberto>();
const segundos = (inicio: number) => Math.round((Date.now() - inicio) / 1000);

/** Passo atual dos fluxos de várias telas. A tela avisa antes de o fluxo abrir: por isso fica à parte. */
const passos = new Map<NomeFluxo, string>();

/** `passo` é sempre fixo do código (nome ou número), nunca algo preenchido. */
export function passoDoFluxo(fluxo: NomeFluxo, passo: string): void {
  if (passos.get(fluxo) === passo) return;
  passos.set(fluxo, passo);
  if (abertos.has(fluxo)) registrar('fluxo_passo', { fluxo, passo });
}

/** Para o fluxo que termina na tela, sem gravação. */
export function concluirFluxo(fluxo: NomeFluxo): void {
  const aberto = abertos.get(fluxo);
  if (!aberto || aberto.concluido) return;
  aberto.concluido = true;
  registrar('fluxo_concluido', { fluxo, passo: passos.get(fluxo), segundos: segundos(aberto.inicio) });
}

const saindo = new Map<NomeFluxo, ReturnType<typeof setTimeout>>();

/** Sair da página: espera a resposta do envio, que chega junto com a troca de tela. */
export function sairDoFluxo(fluxo: NomeFluxo): void {
  clearTimeout(saindo.get(fluxo));
  saindo.set(fluxo, setTimeout(() => { saindo.delete(fluxo); fecharFluxo(fluxo); }, 1_500));
}

export function abrirFluxo(fluxo: NomeFluxo): void {
  // Voltou antes de a saída valer: é a mesma tentativa.
  clearTimeout(saindo.get(fluxo));
  saindo.delete(fluxo);
  if (abertos.has(fluxo)) return;
  abertos.set(fluxo, { inicio: Date.now(), erros: 0, concluido: false });
  registrar('fluxo_iniciado', { fluxo });
  const passo = passos.get(fluxo);
  if (passo) registrar('fluxo_passo', { fluxo, passo });
}

export function fecharFluxo(fluxo: NomeFluxo, extra: Dados = {}): void {
  const aberto = abertos.get(fluxo);
  const passo = passos.get(fluxo);
  passos.delete(fluxo);
  if (!aberto) return;
  abertos.delete(fluxo);
  if (!aberto.concluido) registrar('fluxo_abandonado', { fluxo, passo, segundos: segundos(aberto.inicio), erros: aberto.erros, ...extra });
}

/** Chamado a cada gravação, com o resultado dela. */
export function medirGravacao(metodo: string, url: string, status: number, esperaMs: number, codigo?: unknown): void {
  const fluxo = fluxoDaChamada(metodo, url, [...abertos.keys()]);
  if (ehLimiteDoPlano(status, codigo)) registrar('limite_do_plano_atingido', { fluxo: fluxo ?? 'outro' });
  if (!fluxo) return;
  const aberto = abertos.get(fluxo);
  const dados = {
    fluxo, status, espera_ms: Math.round(esperaMs),
    segundos: aberto ? segundos(aberto.inicio) : undefined, erros: aberto?.erros,
  };
  if (status >= 200 && status < 300) {
    if (aberto) aberto.concluido = true;
    registrar('fluxo_concluido', dados);
    return;
  }
  if (aberto) aberto.erros += 1;
  // Só código fixo do servidor (LIMITE_PLANO); frase pode citar nome.
  registrar('fluxo_erro', { ...dados, codigo: typeof codigo === 'string' && /^[A-Z][A-Z0-9_]{2,40}$/.test(codigo) ? codigo : undefined });
}
