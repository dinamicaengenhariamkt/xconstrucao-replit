import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  areaDeRecorte,
  escalaCobrir,
  prenderDeslocamento,
  PROPORCAO_CAPA,
} from '../../features/xgestao/components/RecorteCapaDialog';

const quadro = { largura: 640, altura: 280 };

test('a escala mínima faz a foto cobrir o quadro inteiro (retrato e paisagem)', () => {
  // Foto em pé: a largura manda.
  assert.equal(escalaCobrir({ largura: 1000, altura: 2000 }, quadro), 0.64);
  // Panorâmica: a altura manda.
  assert.equal(escalaCobrir({ largura: 4000, altura: 1000 }, quadro), 0.28);
});

test('o arraste nunca deixa faixa vazia nas bordas', () => {
  const imagem = { largura: 1280, altura: 560 };
  assert.deepEqual(prenderDeslocamento({ x: 50, y: 30 }, imagem, quadro), { x: 0, y: 0 });
  assert.deepEqual(prenderDeslocamento({ x: -9999, y: -9999 }, imagem, quadro), { x: -640, y: -280 });
  assert.deepEqual(prenderDeslocamento({ x: -100, y: -40 }, imagem, quadro), { x: -100, y: -40 });
});

test('a área recortada corresponde ao que está visível, na escala da foto original', () => {
  assert.deepEqual(areaDeRecorte({ x: -100, y: -50 }, 0.5, quadro), { sx: 200, sy: 100, sw: 1280, sh: 560 });
});

test('a proporção da capa é a do preview (16:7)', () => {
  assert.equal(PROPORCAO_CAPA, 16 / 7);
});
