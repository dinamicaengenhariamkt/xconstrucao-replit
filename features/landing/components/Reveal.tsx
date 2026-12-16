'use client';

/**
 * Site público: o bloco aparece com um leve deslize quando entra na tela.
 * Uma vez só, curto (0,6 s), e desligado para quem pede menos movimento no
 * sistema (`prefers-reduced-motion`).
 *
 * 13/12/2026: sem biblioteca de animação. O mesmo efeito com o observador nativo
 * do navegador e uma transição de CSS; tirou cerca de 40 KB de JavaScript da home.
 *
 * 16/12/2026: o bloco sai do servidor já visível. Antes ele nascia transparente e,
 * em conexão lenta, o texto só aparecia depois dos scripts. Agora só se esconde,
 * com a página pronta, o que ainda está abaixo da tela.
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
  const [fase, setFase] = useState<'parado' | 'escondido' | 'entrando'>('parado');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    // O que a pessoa já está vendo não pisca nem some.
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    setFase('escondido');
    const observador = new IntersectionObserver(([entrada]) => {
      if (!entrada.isIntersecting) return;
      setFase('entrando');
      observador.disconnect();
    }, { rootMargin: '0px 0px -60px 0px' });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  const estilos: Record<typeof fase, CSSProperties | undefined> = {
    parado: undefined,
    escondido: { opacity: 0, transform: `translateY(${y}px)` },
    entrando: { opacity: 1, transform: 'none', transition: `opacity 0.6s cubic-bezier(0.22,1,0.36,1) ${delay}s, transform 0.6s cubic-bezier(0.22,1,0.36,1) ${delay}s` },
  };

  return (
    <div ref={ref} className={className} style={estilos[fase]} data-revelado={fase === 'escondido' ? undefined : ''}>
      {children}
    </div>
  );
}
