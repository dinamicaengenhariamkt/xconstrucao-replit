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

function novaChave(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * `fetch` com chave de envio nas criações e mensagem em português quando a rede
 * falha. Fora do xgestão é o `fetch` puro.
 */
export async function fetchSeguro(url: string, init: RequestInit = {}): Promise<Response> {
  if (!emXgestao()) return fetch(url, init);
  const metodo = (init.method ?? 'GET').toUpperCase();
  const criar = metodo === 'POST' && (init.body === undefined || init.body === null || typeof init.body === 'string');
  const assinatura = criar ? `${url}\n${init.body ?? ''}` : null;
  const headers = new Headers(init.headers);
  if (assinatura) {
    const chave = pendentes.get(assinatura) ?? novaChave();
    pendentes.set(assinatura, chave);
    headers.set(CABECALHO_ENVIO, chave);
  }
  let resposta: Response;
  try {
    resposta = await fetch(url, { ...init, headers });
  } catch (erro) {
    // Cancelamento pedido pela tela não é queda de rede.
    if (erro instanceof DOMException && erro.name === 'AbortError') throw erro;
    throw new Error(MENSAGEM_SEM_CONEXAO);
  }
  // 5xx pode ter gravado antes de falhar: mantém a chave para a próxima tentativa.
  if (assinatura && resposta.status < 500 && resposta.status !== 409 && resposta.status !== 401) pendentes.delete(assinatura);
  return resposta;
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
