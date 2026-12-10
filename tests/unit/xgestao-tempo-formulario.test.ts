import test from 'node:test';
import assert from 'node:assert/strict';
import { idadeDeclarada } from '../../features/auth/utils/tempo-formulario';
import { validateAntiBot } from '../../features/auth/api/anti-bot';

const aceita = (idade: number) => validateAntiBot({ website: '', mountedAt: Date.now() - idade }).ok;

test('login do xgestão: o servidor aceita toque rápido, app aberto há dias e tempo inválido', () => {
  for (const aberto of [0, 200, 1_499, 5_000, 59 * 60_000, 61 * 60_000, 3 * 86_400_000, Number.NaN]) {
    assert.equal(aceita(idadeDeclarada(aberto)), true, `aberto há ${aberto} ms`);
  }
});

test('login do xgestão: o anti-robô do servidor continua valendo para quem não passa pela tela', () => {
  assert.equal(aceita(200), false);
  assert.equal(aceita(61 * 60_000), false);
  assert.equal(validateAntiBot({ website: 'http://spam', mountedAt: Date.now() - 5_000 }).ok, false);
});
