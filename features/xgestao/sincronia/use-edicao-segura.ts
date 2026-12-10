'use client';

import { useRef } from 'react';
import { montarAlteracoes } from './conflito';
import { ehConflito } from './envio';

/**
 * Edição segura de um formulário: `abrir` guarda como o item estava, `montar`
 * devolve só o que mudou (ou null), `falhou` libera o "salvar de novo" depois de
 * um conflito, quando a pessoa decide manter a própria versão.
 */
export function useEdicaoSegura<T extends object>() {
  const inicial = useRef<Partial<T> | null>(null);
  const manterMinha = useRef(false);
  return useRef({
    abrir(valores: Partial<T>) {
      inicial.current = valores;
      manterMinha.current = false;
    },
    montar(atual: T): Partial<T> | null {
      const alteracoes = montarAlteracoes<T>(inicial.current ?? {}, atual);
      if (!alteracoes) return null;
      if (!manterMinha.current) return alteracoes;
      const { _base: _ignorada, ...dados } = alteracoes;
      return dados as Partial<T>;
    },
    falhou(erro: unknown) {
      if (ehConflito(erro)) manterMinha.current = true;
    },
  }).current;
}
