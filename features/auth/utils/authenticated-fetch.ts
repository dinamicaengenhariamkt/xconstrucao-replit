'use client';

import { useAuthStore } from '@features/auth/store/auth-store';
import { fetchSeguro, renovaSessaoSozinho } from '@features/xgestao/sincronia/envio';

/**
 * Faz uma requisição autenticada e tenta recuperar uma sessão cujo access
 * token expirou. A repetição é deliberadamente limitada a uma tentativa para
 * não transformar uma sessão inválida em loop de requests.
 */
export class SessionExpiredError extends Error {
  constructor() {
    super('Sua sessão expirou. Faça login novamente para continuar.');
    this.name = 'SessionExpiredError';
  }
}

/** No xgestão, criação leva chave de envio e queda de rede vira frase clara. Fora dele é o `fetch` puro. */
const enviar = (input: RequestInfo | URL, init: RequestInit) =>
  typeof input === 'string' ? fetchSeguro(input, init) : fetch(input, init);

export async function fetchWithSessionRefresh(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const requestInit: RequestInit = {
    ...init,
    credentials: 'include',
  };

  const response = await enviar(input, requestInit);
  if (response.status !== 401) return response;
  // No xgestão o `fetchSeguro` já renovou e repetiu: insistir só repetiria a recusa.
  if (typeof input === 'string' && renovaSessaoSozinho()) throw new SessionExpiredError();

  const refreshed = await useAuthStore.getState().refreshToken();
  if (!refreshed) throw new SessionExpiredError();

  const retried = await enviar(input, requestInit);
  if (retried.status === 401) throw new SessionExpiredError();
  return retried;
}