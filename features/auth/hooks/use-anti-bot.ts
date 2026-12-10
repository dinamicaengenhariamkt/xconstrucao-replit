'use client';

import { useEffect, useRef, useState } from 'react';
import { idadeDeclarada, TEMPO_MINIMO_MS } from '@features/auth/utils/tempo-formulario';

/** Hora do servidor (cabeçalho `Date`); sem resposta em 3 s, vale a do aparelho. */
async function agoraNoServidor(): Promise<number> {
  try {
    const r = await fetch('/sem-internet-xgestao.html', {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(3_000),
    });
    const hora = Date.parse(r.headers.get('date') ?? '');
    if (Number.isFinite(hora)) return hora;
  } catch {
    // segue com o relógio do aparelho
  }
  return Date.now();
}

/**
 * Hook que devolve o payload anti-bot a ser enviado em cada submit:
 *  - `website`: honeypot (sempre "")
 *  - `mountedAt`: timestamp em ms de quando o form foi montado
 *
 * Use junto do componente <HoneypotField /> para o campo invisível.
 *
 * `prepararPayload` é a versão do xgestão. O servidor recusa formulário enviado em
 * menos de 1,5 s, aberto há mais de 1 h ou vindo de aparelho com relógio errado, e
 * responde "Email ou senha inválidos" mesmo com a senha certa. No app instalado isso
 * prendia a pessoa no login: senha salva + toque rápido, ou app reaberto horas depois.
 * Aqui a tela espera o mínimo e informa o tempo pela hora do servidor.
 */
export function useAntiBotPayload() {
  const mountedAtRef = useRef<number>(Date.now());
  const abertoEmRef = useRef<number>(0);
  const [website, setWebsite] = useState('');

  useEffect(() => {
    mountedAtRef.current = Date.now();
    abertoEmRef.current = performance.now();
  }, []);

  return {
    website,
    setWebsite,
    getPayload: () => ({ website, mountedAt: mountedAtRef.current }),
    prepararPayload: async () => {
      const falta = TEMPO_MINIMO_MS - (performance.now() - abertoEmRef.current);
      if (falta > 0) await new Promise((r) => setTimeout(r, falta));
      const agora = await agoraNoServidor();
      return { website, mountedAt: agora - idadeDeclarada(performance.now() - abertoEmRef.current) };
    },
  };
}
