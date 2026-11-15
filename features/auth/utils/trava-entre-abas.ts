/**
 * Roda `fn` com exclusividade entre todas as abas e janelas do mesmo site
 * (Web Locks API). Usado na renovação da sessão: `/api/auth/refresh` troca o
 * token a cada chamada, então duas abas renovando no mesmo instante faziam a
 * segunda levar "Sessão revogada" e deslogar. Com a trava, a segunda espera a
 * primeira terminar e já sai com o cookie novo.
 *
 * Sem a API (navegador antigo, contexto sem HTTPS, servidor), roda direto,
 * exatamente como antes. `fn` nunca roda duas vezes.
 */
export async function comTravaEntreAbas<T>(nome: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks || typeof locks.request !== 'function') return fn();

  let rodou = false;
  try {
    return await locks.request(nome, () => {
      rodou = true;
      return fn();
    });
  } catch (erro) {
    // Falha da própria trava (antes de rodar): segue sem ela.
    if (!rodou) return fn();
    throw erro;
  }
}
