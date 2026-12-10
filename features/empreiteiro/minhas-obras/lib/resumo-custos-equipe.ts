import { ladoDoLancamento } from "./lado-lancamento";

interface ContratoEquipe {
  id: string;
  ativo: boolean;
  valorContrato: string | number | null;
}

interface LancamentoEquipe {
  tipo: string;
  categoria: string | null;
  status: string;
  valor: string | number | null;
  fornecedorId: string | null;
  recebedorUserId: string | null;
  pagadorUserId: string | null;
}

/** Proposta de serviço terceirizado ligada a uma etapa (ajustes 09/12/2026). */
interface PropostaEtapa {
  fornecedorId: string | null;
  propostaValor: string | number | null;
}

const centavos = (valor: string | number | null) => Math.round(Number(valor ?? 0) * 100);

/**
 * Valor previsto de cada prestador ativo, em centavos.
 *
 * O contrato da equipe vale primeiro. Sem contrato, entra a soma das propostas
 * das etapas que ele executa. Somar os dois contaria o mesmo serviço duas vezes:
 * a proposta aceita é o que vira o contrato. Proposta sem fornecedor não entra,
 * porque não há a quem pagar.
 */
export function previstoPorPrestador(
  equipe: readonly ContratoEquipe[],
  propostas: readonly PropostaEtapa[] = [],
): Map<string, number> {
  const somaPropostas = new Map<string, number>();
  for (const p of propostas) {
    if (!p.fornecedorId || p.propostaValor == null) continue;
    const valor = centavos(p.propostaValor);
    if (valor <= 0) continue;
    somaPropostas.set(p.fornecedorId, (somaPropostas.get(p.fornecedorId) ?? 0) + valor);
  }
  const previsto = new Map<string, number>();
  for (const m of equipe) {
    if (!m.ativo) continue;
    const contrato = m.valorContrato == null ? 0 : centavos(m.valorContrato);
    const valor = contrato > 0 ? contrato : (somaPropostas.get(m.id) ?? 0);
    if (valor > 0) previsto.set(m.id, valor);
  }
  return previsto;
}

/**
 * Compara apenas pagamentos de mão de obra ligados a contratos ativos.
 * Compras de material (mesmo que o beneficiário seja membro da equipe) e mão
 * de obra avulsa continuam no custo total da obra, calculado separadamente.
 * O saldo é por contrato: pagar a mais a um prestador não quita outro.
 */
export function resumirCustosEquipe(
  equipe: readonly ContratoEquipe[],
  lancamentos: readonly LancamentoEquipe[],
  empreiteiroUserId: string | null,
  propostas: readonly PropostaEtapa[] = [],
) {
  const contratos = previstoPorPrestador(equipe, propostas);
  const pagamentos = new Map<string, number>();
  let foraDosContratos = 0;

  for (const l of lancamentos) {
    if (
      l.status !== "pago" ||
      l.tipo !== "saida" ||
      l.categoria !== "mao_de_obra" ||
      ladoDoLancamento(l, empreiteiroUserId) !== "custo"
    ) continue;
    const valor = centavos(l.valor);
    if (l.fornecedorId && contratos.has(l.fornecedorId)) {
      pagamentos.set(l.fornecedorId, (pagamentos.get(l.fornecedorId) ?? 0) + valor);
    } else {
      foraDosContratos += valor;
    }
  }

  let previsto = 0;
  let pago = 0;
  let restante = 0;
  let excedente = 0;
  for (const [id, contrato] of contratos) {
    const recebido = pagamentos.get(id) ?? 0;
    previsto += contrato;
    pago += recebido;
    restante += Math.max(0, contrato - recebido);
    excedente += Math.max(0, recebido - contrato);
  }
  return {
    custoPrevistoEquipe: previsto / 100,
    custoPagoEquipeContratada: pago / 100,
    custoAindaDesembolsarEquipe: restante / 100,
    custoExcedenteEquipe: excedente / 100,
    custoMaoDeObraForaContratos: foraDosContratos / 100,
  };
}