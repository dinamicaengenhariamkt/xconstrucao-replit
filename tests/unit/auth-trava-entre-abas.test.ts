import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { comTravaEntreAbas } from '@features/auth/utils/trava-entre-abas';

const descritor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function definirNavigator(valor: unknown) {
  Object.defineProperty(globalThis, 'navigator', { value: valor, configurable: true, writable: true });
}

/** Imitação mínima da Web Locks API: uma fila por nome, como o navegador. */
function locksFalsos() {
  const filas = new Map<string, Promise<unknown>>();
  return {
    request(nome: string, cb: () => Promise<unknown>) {
      const anterior = filas.get(nome) ?? Promise.resolve();
      const atual = anterior.catch(() => undefined).then(cb);
      filas.set(nome, atual);
      return atual;
    },
  };
}

afterEach(() => {
  if (descritor) Object.defineProperty(globalThis, 'navigator', descritor);
});

describe('comTravaEntreAbas (renovação da sessão)', () => {
  it('duas renovações ao mesmo tempo rodam uma depois da outra', async () => {
    definirNavigator({ locks: locksFalsos() });
    const eventos: string[] = [];
    const renovar = (aba: string) => comTravaEntreAbas('xcon-auth-refresh', async () => {
      eventos.push(`${aba}:inicio`);
      await new Promise((r) => setTimeout(r, 20));
      eventos.push(`${aba}:fim`);
      return aba;
    });

    const resultado = await Promise.all([renovar('A'), renovar('B')]);

    assert.deepEqual(resultado, ['A', 'B']);
    assert.deepEqual(eventos, ['A:inicio', 'A:fim', 'B:inicio', 'B:fim']);
  });

  it('sem a API roda direto, como antes', async () => {
    definirNavigator({});
    assert.equal(await comTravaEntreAbas('x', async () => 42), 42);
  });

  it('se a trava falhar antes de rodar, segue sem ela e roda uma vez só', async () => {
    definirNavigator({ locks: { request: () => Promise.reject(new Error('sem trava')) } });
    let vezes = 0;
    assert.equal(await comTravaEntreAbas('x', async () => { vezes += 1; return 'ok'; }), 'ok');
    assert.equal(vezes, 1);
  });

  it('erro da própria renovação sobe sem repetir a chamada', async () => {
    definirNavigator({ locks: locksFalsos() });
    let vezes = 0;
    await assert.rejects(
      comTravaEntreAbas('x', async () => { vezes += 1; throw new Error('rede'); }),
      /rede/,
    );
    assert.equal(vezes, 1);
  });
});
