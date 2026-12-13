'use client';

import { useEffect, useRef } from 'react';

/**
 * Animação da home só toca enquanto está na tela e a aba está aberta: fora disso,
 * pausa (não gasta bateria nem processador). Marca `data-tocando` no elemento; o CSS
 * pausa as animações sem essa marca. Quem pede menos movimento vê o quadro final.
 */
export function useTocarNaTela<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let visivel = false;
    const aplicar = () => {
      if (visivel && document.visibilityState === 'visible') el.setAttribute('data-tocando', '');
      else el.removeAttribute('data-tocando');
    };
    const observador = new IntersectionObserver(([entrada]) => {
      visivel = entrada.isIntersecting;
      aplicar();
    }, { threshold: 0.15 });
    observador.observe(el);
    document.addEventListener('visibilitychange', aplicar);
    return () => {
      observador.disconnect();
      document.removeEventListener('visibilitychange', aplicar);
    };
  }, []);
  return ref;
}
