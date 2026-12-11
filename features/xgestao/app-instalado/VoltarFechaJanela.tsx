'use client';

import { useEffect } from 'react';
import { ligarVoltarFechaJanela } from './voltar-fecha-janela';

/** Ver `voltar-fecha-janela.ts`. Só no layout do xgestão. */
export function VoltarFechaJanela() {
  useEffect(() => ligarVoltarFechaJanela(), []);
  return null;
}
