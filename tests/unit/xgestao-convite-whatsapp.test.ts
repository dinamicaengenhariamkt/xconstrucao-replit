import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatarTelefoneBR,
  linkWhatsApp,
  mensagemConviteWhatsApp,
  normalizarTelefoneBR,
} from '../../features/xgestao/equipe/whatsapp';

test('normaliza celular com máscara, +55, zero do DDD e espaços', () => {
  assert.equal(normalizarTelefoneBR('(11) 98765-4321'), '5511987654321');
  assert.equal(normalizarTelefoneBR('+55 11 98765-4321'), '5511987654321');
  assert.equal(normalizarTelefoneBR('011 98765 4321'), '5511987654321');
  assert.equal(normalizarTelefoneBR('0055 21 99999-0000'), '5521999990000');
  assert.equal(normalizarTelefoneBR('11 3456-7890'), '551134567890');
});

test('recusa telefone curto, DDD inválido e celular sem o 9', () => {
  for (const invalido of ['', '   ', '1234', '(00) 98765-4321', '(11) 88765-43210', '11 8765-43210', 'abc']) {
    assert.equal(normalizarTelefoneBR(invalido), null, invalido);
  }
  assert.equal(normalizarTelefoneBR(null), null);
  assert.equal(normalizarTelefoneBR(undefined), null);
});

test('formata para exibição', () => {
  assert.equal(formatarTelefoneBR('5511987654321'), '(11) 98765-4321');
  assert.equal(formatarTelefoneBR('551134567890'), '(11) 3456-7890');
  assert.equal(formatarTelefoneBR(null), '');
});

test('mensagem usa o primeiro nome, quem convidou e o link', () => {
  const msg = mensagemConviteWhatsApp({
    nome: '  Pedro Costa ', convidadoPor: 'Marcos Ribeiro', url: 'https://xconstrucao.com.br/definir-senha-inicial?token=abc',
  });
  assert.match(msg, /^Olá, Pedro!/);
  assert.match(msg, /Marcos Ribeiro convidou você/);
  assert.ok(msg.endsWith('https://xconstrucao.com.br/definir-senha-inicial?token=abc'));
  assert.match(mensagemConviteWhatsApp({ nome: 'Ana', url: 'u' }), /Você foi convidado/);
});

test('link do WhatsApp vai direto para o número, ou para a lista de contatos', () => {
  const comNumero = linkWhatsApp('(11) 98765-4321', 'Oi & tchau?');
  assert.equal(comNumero, 'https://wa.me/5511987654321?text=Oi%20%26%20tchau%3F');
  assert.equal(linkWhatsApp(null, 'Oi'), 'https://wa.me/?text=Oi');
  assert.equal(linkWhatsApp('123', 'Oi'), 'https://wa.me/?text=Oi');
});
