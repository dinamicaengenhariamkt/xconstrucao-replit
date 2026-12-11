/**
 * Botão "voltar" do Android (10/12/2026). No app instalado não há barra do
 * navegador: com um formulário aberto, o voltar saía da página e levava junto o
 * que a pessoa tinha digitado. Aqui ele fecha a janela, o menu ou a gaveta de cima.
 *
 * Usa o `CloseWatcher` do Chrome, que existe para isso e não mexe no histórico.
 * Onde ele não existe (iPhone, que não tem botão voltar), nada muda.
 */
interface Vigia { onclose: (() => void) | null; destroy: () => void }
type CriarVigia = new () => Vigia;

const ABERTAS = [
  '[role="dialog"]:not([data-state="closed"])',
  '[role="alertdialog"]:not([data-state="closed"])',
  '[role="menu"][data-state="open"]',
  '[role="listbox"][data-state="open"]',
].join(',');

/** Liga o comportamento. Devolve a função que desliga. */
export function ligarVoltarFechaJanela(): () => void {
  const Vigiar = (window as unknown as { CloseWatcher?: CriarVigia }).CloseWatcher;
  // No computador o Esc já fecha as janelas.
  if (!Vigiar || !window.matchMedia('(pointer: coarse)').matches) return () => {};

  const vigias: Vigia[] = [];
  let quadro = 0;

  const acertar = () => {
    quadro = 0;
    const abertas = document.querySelectorAll(ABERTAS).length;
    while (vigias.length > abertas) vigias.pop()!.destroy();
    while (vigias.length < abertas) {
      const vigia = new Vigiar();
      vigia.onclose = () => {
        const i = vigias.indexOf(vigia);
        if (i < 0) return;
        vigias.splice(i, 1);
        // O mesmo caminho do Esc: cada janela decide se pode fechar (durante um envio, não fecha).
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        agendar();
      };
      vigias.push(vigia);
    }
  };
  const agendar = () => { if (!quadro) quadro = requestAnimationFrame(acertar); };

  const observador = new MutationObserver(agendar);
  observador.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state'] });
  agendar();
  return () => {
    observador.disconnect();
    cancelAnimationFrame(quadro);
    while (vigias.length) vigias.pop()!.destroy();
  };
}
