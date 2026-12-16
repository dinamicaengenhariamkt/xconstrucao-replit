const DOMINIOS = new Set(['xconstrucao.com.br', 'www.xconstrucao.com.br']);

/** Desenvolvimento, testes e prévias nunca medem. */
export const siteEmProducao = () => DOMINIOS.has(window.location.hostname);

/** Roda quando a página fica ociosa; devolve o cancelamento. O Safari não tem requestIdleCallback. */
export function quandoOciosa(fazer: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fazer, { timeout: 5_000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fazer, 2_000);
  return () => clearTimeout(id);
}
