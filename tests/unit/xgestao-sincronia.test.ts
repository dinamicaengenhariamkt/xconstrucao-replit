import assert from "node:assert/strict";
import { test } from "node:test";
import {
  camposEmConflito,
  corpoConflito,
  montarAlteracoes,
  normalizarValor,
  separarBase,
} from "../../features/xgestao/sincronia/conflito";

/** 10/12/2026 — edição ao mesmo tempo: o que vira alteração e o que vira conflito. */

test("normaliza formulário e banco para a mesma forma", () => {
  assert.equal(normalizarValor("valor", "8500.00"), normalizarValor("valor", 8500));
  assert.equal(normalizarValor("descricao", null), normalizarValor("descricao", ""));
  assert.equal(normalizarValor("prazo", new Date("2026-12-10T15:00:00Z")), normalizarValor("prazo", "2026-12-10T15:00:00.000Z"));
  assert.equal(normalizarValor("documento", "11.222.333/0001-81"), normalizarValor("documento", "11222333000181"));
  // Identificador não é número: zero à esquerda conta.
  assert.notEqual(normalizarValor("numero", "007"), normalizarValor("numero", "7"));
  // Itens do checklist: marcar não é editar o texto.
  assert.equal(
    normalizarValor("itens", [{ titulo: "Capacete", concluida: false }]),
    normalizarValor("itens", [{ titulo: "Capacete ", concluida: true }]),
  );
});

test("manda só o que mudou, com o valor original", () => {
  const inicial = { nome: "Elétrica", valor: "8500.00", responsavel: null };
  assert.deepEqual(
    montarAlteracoes<Record<string, unknown>>(inicial, { nome: "Elétrica", valor: 9000, responsavel: null }),
    { valor: 9000, _base: { valor: "8500.00" } },
  );
  assert.equal(montarAlteracoes<Record<string, unknown>>(inicial, { nome: "Elétrica", valor: 8500, responsavel: "" }), null);
  // `undefined` é "não mexer"; null é "limpar".
  assert.equal(montarAlteracoes<Record<string, unknown>>(inicial, { nome: undefined }), null);
  assert.deepEqual(montarAlteracoes<Record<string, unknown>>(inicial, { nome: null }), { nome: null, _base: { nome: "Elétrica" } });
});

test("campos diferentes se juntam; o mesmo campo mudado pelos dois é conflito", () => {
  const atual = { nome: "Elétrica geral", progresso: 10 };
  assert.deepEqual(camposEmConflito(atual, { progresso: 10 }, { progresso: 50 }), []);
  assert.deepEqual(camposEmConflito(atual, { nome: "Elétrica" }, { nome: "Elétrica do térreo" }), ["nome"]);
  // Os dois escreveram a mesma coisa: nada a resolver.
  assert.deepEqual(camposEmConflito(atual, { nome: "Elétrica" }, { nome: "Elétrica geral" }), []);
  // Sem base (marketplace, app antigo): comportamento de sempre.
  assert.deepEqual(camposEmConflito(atual, null, { nome: "X" }), []);
  // Nome de campo que não existe na linha não quebra nem bloqueia.
  assert.deepEqual(camposEmConflito(atual, { constructor: "x" }, { constructor: "y" }), []);
});

test("separa a base do corpo e o aviso não leva valor", () => {
  assert.deepEqual(separarBase({ nome: "A", _base: { nome: "B" } }), { dados: { nome: "A" }, base: { nome: "B" } });
  assert.deepEqual(separarBase({ nome: "A", _base: "lixo" }), { dados: { nome: "A" }, base: null });
  assert.deepEqual(separarBase(null), { dados: null, base: null });
  const corpo = corpoConflito(["valorContrato", "nome"]);
  assert.match(corpo.message, /valor do contrato e nome/);
  assert.deepEqual(Object.keys(corpo).sort(), ["campos", "code", "message"]);
});
