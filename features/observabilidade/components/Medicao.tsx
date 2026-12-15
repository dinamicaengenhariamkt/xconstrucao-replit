'use client';

import { useEffect } from 'react';
import { configuracaoOtel } from '../lib/otlp';

const DOMINIOS = new Set(['xconstrucao.com.br', 'www.xconstrucao.com.br']);
let iniciada = false;

/** Não desenha nada. Só mede no site publicado e só depois que a página fica ociosa. */
export function Medicao() {
  useEffect(() => {
    const config = configuracaoOtel();
    if (!config || iniciada || !DOMINIOS.has(location.hostname)) return;
    const iniciar = () => {
      if (iniciada) return;
      iniciada = true;
      void import('../lib/navegador').then((m) => m.iniciarMedicao(config)).catch(() => undefined);
    };
    // O Safari não tem requestIdleCallback.
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(iniciar, { timeout: 5_000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(iniciar, 2_000);
    return () => clearTimeout(id);
  }, []);
  return null;
}
