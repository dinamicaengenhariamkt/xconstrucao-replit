'use client';

/**
 * Site público: o bloco aparece com um leve deslize quando entra na tela.
 * Uma vez só, curto (0,6 s), e desligado para quem pede menos movimento no
 * sistema (`prefers-reduced-motion`).
 *
 * 13/12/2026: sem biblioteca de animação. O mesmo efeito com o observador nativo
 * do navegador e uma transição de CSS; tirou cerca de 40 KB de JavaScript da home.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export function Reveal({
  children,
  delay = 0,
  y = 24,
  className,
}: {
  children: ReactNode;
  /** Em segundos. Para cards em sequência: `i * 0.08`. */
  delay?: number;
  y?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      setVisivel(true);
      return;
    }
    const observador = new IntersectionObserver(([entrada]) => {
      if (!entrada.isIntersecting) return;
      setVisivel(true);
      observador.disconnect();
    }, { rootMargin: '0px 0px -60px 0px' });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  const estilo: CSSProperties = visivel
    ? { opacity: 1, transform: 'none', transition: `opacity 0.6s cubic-bezier(0.22,1,0.36,1) ${delay}s, transform 0.6s cubic-bezier(0.22,1,0.36,1) ${delay}s` }
    : { opacity: 0, transform: `translateY(${y}px)` };

  return (
    <div ref={ref} className={className} style={estilo} data-revelado={visivel ? '' : undefined}>
      {children}
    </div>
  );
}
