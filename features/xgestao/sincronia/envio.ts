import { medirGravacao } from '@features/observabilidade/lib/jornada';
import { CODIGO_CONFLITO } from './conflito';

/**
 * Envio seguro em rede ruim (10/12/2026): canteiro de obra tem sinal que cai.
 *
 * O caso que duplicava registro: a pessoa salva, o servidor grava, a resposta se
 * perde no caminho, a tela diz que falhou e ela salva de novo. Cada criação leva
 * uma chave; a mesma tentativa repete a MESMA chave e o servidor devolve o que
 * já gravou. Depois de um sucesso a chave é descartada, então lançar de
 * propósito dois valores iguais continua funcionando.
 *
 * Só no xgestão: os hooks são compartilhados com o marketplace, que não muda.
 */

export const CABECALHO_ENVIO = 'X-Envio-Id';
export const MENSAGEM_SEM_CONEXAO =
  'Sem conexão com a internet. O que você preencheu continua aqui: tente de novo quando o sinal voltar.';

const pendentes = new Map<string, string>();

export function emXgestao(): boolean {
  return typeof window !== 'undefined' && window.location.pathname.startsWith('/xgestao');
}

/** Painel do assinante e painel administrativo do xgestão: renovam a sessão sozinhos. */
export function renovaSessaoSozinho(): boolean {
  return emXgestao() || (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin/xgestao'));
}

/** Avisa a faixa do painel que a sessão acabou (`true`) ou voltou (`false`). */
export const EVENTO_SESSAO = 'xgestao:sessao-encerrada';
export const MENSAGEM_SESSAO_ENCERRADA =
  'Sua sessão expirou por segurança. Entre de novo para continuar: o que você preencheu continua aqui.';
const MENSAGEM_SESSAO_INCERTA = 'Não foi possível confirmar seu acesso agora. Tente de novo em instantes.';

let sessaoEncerrada = false;
function avisarSessao(encerrada: boolean) {
  if (sessaoEncerrada === encerrada) return;
  sessaoEncerrada = encerrada;
  window.dispatchEvent(new CustomEvent<boolean>(EVENTO_SESSAO, { detail: encerrada }));
}

function comCorpo(resposta: Response, corpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corpo), {
    status: resposta.status,
    statusText: resposta.statusText,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * 15/12/2026 — a tela nunca mostra erro cru (`{"error":"Não autenticado"}`,
 * "Erro 500", página HTML). Toda recusa sai daqui com `message` em português;
 * os outros campos (`code`, `error`, `campos`) seguem iguais.
 */
async function comMensagem(resposta: Response): Promise<Response> {
  if (resposta.ok || resposta.status < 400) return resposta;
  const corpo: unknown = await resposta.clone().json().catch(() => null);
  const dados = corpo && typeof corpo === 'object' && !Array.isArray(corpo) ? (corpo as Record<string, unknown>) : {};
  if (typeof dados.message === 'string' && dados.message) return resposta;
  // `error` às vezes é frase para a pessoa, às vezes é código (EMAIL_NOT_VERIFIED).
  const frase = typeof dados.error === 'string' && /\s/.test(dados.error) ? dados.error : null;
  return comCorpo(resposta, { ...dados, message: frase ?? 'Não foi possível concluir agora. Tente de novo em instantes.' });
}

/**
 * O acesso dura 15 min. Se venceu (computador suspenso, app em segundo plano),
 * renova e repete UMA vez: o servidor recusou antes de gravar, então repetir é
 * seguro. Só quando a renovação é recusada a pessoa precisa entrar de novo.
 *
 * Import dinâmico: o auth-store importa este módulo.
 */
async function renovarERepetir(resposta: Response, repetir: () => Promise<Response>): Promise<Response> {
  const { useAuthStore, renovacaoInconclusiva } = await import('@features/auth/store/auth-store');
  // Sem usuário (saindo da conta): o 401 é esperado.
  if (useAuthStore.getState().user === null) return comCorpo(resposta, { error: 'Não autenticado', message: MENSAGEM_SESSAO_ENCERRADA });
  if (await useAuthStore.getState().refreshToken()) return repetir();
  if (renovacaoInconclusiva()) return comCorpo(resposta, { error: 'Não autenticado', message: MENSAGEM_SESSAO_INCERTA });
  avisarSessao(true);
  return comCorpo(resposta, { error: 'Não autenticado', message: MENSAGEM_SESSAO_ENCERRADA });
}

/** Jornada (PostHog): o fluxo, o resultado e a espera, nunca o que foi preenchido. */
async function medirFluxo(metodo: string, url: string, resposta: Response, inicio: number): Promise<void> {
  if (metodo === 'GET') return;
  const espera = performance.now() - inicio;
  const recusa = resposta.ok ? null : await resposta.clone().json().catch(() => null) as { code?: unknown } | null;
  medirGravacao(metodo, url, resposta.status, espera, recusa?.code);
}

function novaChave(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Caminho único das telas do xgestão até o servidor: renova a sessão vencida,
 * leva chave de envio nas criações e devolve recusas com mensagem em português.
 * Fora do xgestão é o `fetch` puro.
 *
 * `tests/unit/xgestao-fetch-unico.test.ts` falha se uma tela usar `fetch` direto.
 */
export async function fetchSeguro(url: string, init: RequestInit = {}): Promise<Response> {
  if (!renovaSessaoSozinho()) return fetch(url, init);
  const metodo = (init.method ?? 'GET').toUpperCase();
  const criar = emXgestao() && metodo === 'POST' && (init.body === undefined || init.body === null || typeof init.body === 'string');
  const assinatura = criar ? `${url}\n${init.body ?? ''}` : null;
  const headers = new Headers(init.headers);
  if (assinatura) {
    const chave = pendentes.get(assinatura) ?? novaChave();
    pendentes.set(assinatura, chave);
    headers.set(CABECALHO_ENVIO, chave);
  }
  const enviar = async () => {
    try {
      return await fetch(url, { ...init, headers });
    } catch (erro) {
      // Cancelamento pedido pela tela não é queda de rede.
      if (erro instanceof DOMException && erro.name === 'AbortError') throw erro;
      throw new Error(MENSAGEM_SEM_CONEXAO);
    }
  };
  const inicio = performance.now();
  let resposta = await enviar();
  if (resposta.status === 401) resposta = await renovarERepetir(resposta, enviar);
  if (resposta.ok) avisarSessao(false);
  void medirFluxo(metodo, url, resposta.clone(), inicio);
  // 5xx pode ter gravado antes de falhar: mantém a chave para a próxima tentativa.
  if (assinatura && resposta.status < 500 && resposta.status !== 409 && resposta.status !== 401) pendentes.delete(assinatura);
  return comMensagem(resposta);
}

/** Reconhece o 409 de edição simultânea em qualquer dos helpers de fetch. */
export function ehConflito(erro: unknown): boolean {
  if (!(erro instanceof Error)) return false;
  return (erro as { code?: string }).code === CODIGO_CONFLITO || erro.message.startsWith('Outra pessoa alterou ');
}

/**
 * `apiRequest` lança "409: {json}". Na tela isso aparecia cru; aqui vira só a
 * frase que o servidor escreveu para a pessoa.
 */
export function erroLegivel(erro: unknown): Error {
  if (!(erro instanceof Error)) return new Error('Não foi possível concluir. Tente de novo.');
  if (!emXgestao()) return erro;
  const partes = /^(\d{3}): ([\s\S]*)$/.exec(erro.message);
  if (!partes) return erro;
  try {
    const corpo = JSON.parse(partes[2]) as { message?: unknown };
    if (typeof corpo.message === 'string') return new Error(corpo.message);
  } catch { /* resposta que não é JSON, como página de erro do servidor */ }
  return new Error('Não foi possível concluir agora. Tente de novo em instantes.');
}

/** Nas listas da obra: ao voltar para o app, buscar o que um colega mudou. */
export const atualizarAoVoltar = () => emXgestao();
