import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cnpjValido,
  cpfValido,
  formatarDocumento,
  normalizarDocumento,
  tipoDocumento,
} from "../../features/xgestao/fornecedores/documento";
import {
  previstoPorPrestador,
  resumirCustosEquipe,
} from "../../features/empreiteiro/minhas-obras/lib/resumo-custos-equipe";

test("CNPJ e CPF: dígitos verificadores, máscara e sequências repetidas", () => {
  assert.equal(cnpjValido("11.222.333/0001-81"), true);
  assert.equal(cnpjValido("11.222.333/0001-82"), false);
  assert.equal(cnpjValido("00.000.000/0000-00"), false);
  assert.equal(cpfValido("529.982.247-25"), true);
  assert.equal(cpfValido("529.982.247-24"), false);
  assert.equal(cpfValido("111.111.111-11"), false);
  assert.equal(tipoDocumento("11222333000181"), "cnpj");
  assert.equal(tipoDocumento("52998224725"), "cpf");
  assert.equal(tipoDocumento("123"), null);
});

test("normalizarDocumento grava só dígitos, aceita vazio e recusa inválido", () => {
  assert.equal(normalizarDocumento(" 11.222.333/0001-81 "), "11222333000181");
  assert.equal(normalizarDocumento("529.982.247-25"), "52998224725");
  assert.equal(normalizarDocumento(""), null);
  assert.equal(normalizarDocumento(null), null);
  assert.throws(() => normalizarDocumento("11.222.333/0001-00"), /CNPJ ou CPF inválido/);
  assert.throws(() => normalizarDocumento("12345"), /CNPJ ou CPF inválido/);
});

test("formatarDocumento devolve a máscara de cada tipo", () => {
  assert.equal(formatarDocumento("11222333000181"), "11.222.333/0001-81");
  assert.equal(formatarDocumento("52998224725"), "529.982.247-25");
  assert.equal(formatarDocumento("abc"), "abc");
});

test("previsto: contrato vale primeiro; sem contrato, soma as propostas das etapas", () => {
  const equipe = [
    { id: "com-contrato", ativo: true, valorContrato: "1000.00" },
    { id: "so-proposta", ativo: true, valorContrato: null },
    { id: "inativo", ativo: false, valorContrato: null },
  ];
  const previsto = previstoPorPrestador(equipe, [
    { fornecedorId: "com-contrato", propostaValor: "800.00" },
    { fornecedorId: "so-proposta", propostaValor: "300.10" },
    { fornecedorId: "so-proposta", propostaValor: "199.90" },
    { fornecedorId: "inativo", propostaValor: "50.00" },
    { fornecedorId: null, propostaValor: "999.00" },
    { fornecedorId: "so-proposta", propostaValor: null },
  ]);
  assert.deepEqual(Object.fromEntries(previsto), {
    "com-contrato": 100000,
    "so-proposta": 50000,
  });
});

test("resumo da equipe: proposta entra no previsto e o pagamento abate dela", () => {
  const resumo = resumirCustosEquipe(
    [{ id: "eletrica", ativo: true, valorContrato: null }],
    [{
      tipo: "saida", categoria: "mao_de_obra", status: "pago", valor: "200.00",
      fornecedorId: "eletrica", recebedorUserId: null, pagadorUserId: "dono",
    }],
    "dono",
    [{ fornecedorId: "eletrica", propostaValor: "750.00" }],
  );
  assert.equal(resumo.custoPrevistoEquipe, 750);
  assert.equal(resumo.custoPagoEquipeContratada, 200);
  assert.equal(resumo.custoAindaDesembolsarEquipe, 550);
  assert.equal(resumo.custoMaoDeObraForaContratos, 0);
});
