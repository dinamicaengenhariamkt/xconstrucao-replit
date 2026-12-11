/**
 * Abre um arquivo cuja URL é assinada na hora (comprovante, documento).
 *
 * O iPhone bloqueia, sem avisar, a aba aberta depois de esperar o servidor. No
 * xgestão a aba abre no próprio toque e recebe o endereço quando ele chega. Fora
 * do xgestão continua como era: estas telas também são usadas pelo marketplace.
 *
 * Devolve `false` quando não há URL; quem chama mostra o aviso.
 */
export async function abrirArquivoAssinado(obterUrl: () => Promise<string | null | undefined>): Promise<boolean> {
  const noXgestao = Boolean(document.querySelector('[data-app="xgestao"]'));
  const aba = noXgestao ? window.open('', '_blank') : null;
  let url: string | null | undefined;
  try {
    url = await obterUrl();
  } catch (erro) {
    aba?.close();
    throw erro;
  }
  if (!url) {
    aba?.close();
    return false;
  }
  if (aba && !aba.closed) {
    aba.opener = null;
    aba.location.replace(url);
  } else if (noXgestao && !aba) {
    // Nem a aba vazia foi permitida: abre no lugar, e o voltar traz de volta.
    window.location.assign(url);
  } else if (!noXgestao) {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return true;
}
