'use client';

import { useEffect } from 'react';
import { configuracaoOtel } from '../lib/otlp';
import { quandoOciosa, siteEmProducao } from '../lib/quando';

let iniciada = false;

/** Não desenha nada. Só mede no site publicado e só depois que a página fica ociosa. */
export function Medicao() {
  useEffect(() => {
    const config = configuracaoOtel();
    if (!config || iniciada || !siteEmProducao()) return;
    return quandoOciosa(() => {
      if (iniciada) return;
      iniciada = true;
      void import('../lib/navegador').then((m) => m.iniciarMedicao(config)).catch(() => undefined);
    });
  }, []);
  return null;
}
