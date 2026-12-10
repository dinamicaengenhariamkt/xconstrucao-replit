/**
 * CNPJ e CPF do fornecedor (ajustes 09/12/2026).
 *
 * O banco guarda só os dígitos: "12.345.678/0001-95" e "12345678000195" são o
 * mesmo fornecedor, e o índice único por empresa só funciona assim. A máscara
 * volta na hora de mostrar.
 *
 * Roda nos dois lados (formulário e rota), sem dependência de servidor.
 */

export type TipoDocumento = 'cnpj' | 'cpf';

export function somenteDigitos(valor: string | null | undefined): string {
  return (valor ?? '').replace(/\D/g, '');
}

function todosIguais(digitos: string): boolean {
  return /^(\d)\1+$/.test(digitos);
}

export function cpfValido(valor: string): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 11 || todosIguais(d)) return false;
  const digito = (base: string, pesoInicial: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(d.slice(0, 9), 10) === Number(d[9]) && digito(d.slice(0, 10), 11) === Number(d[10]);
}

export function cnpjValido(valor: string): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 14 || todosIguais(d)) return false;
  const digito = (base: string) => {
    const pesos = base.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((acc, peso, i) => acc + Number(base[i]) * peso, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(d.slice(0, 12)) === Number(d[12]) && digito(d.slice(0, 13)) === Number(d[13]);
}

/** `cnpj`, `cpf` ou `null` quando não é nenhum dos dois válido. */
export function tipoDocumento(valor: string | null | undefined): TipoDocumento | null {
  const d = somenteDigitos(valor);
  if (d.length === 14 && cnpjValido(d)) return 'cnpj';
  if (d.length === 11 && cpfValido(d)) return 'cpf';
  return null;
}

/**
 * Normaliza para gravar: vazio vira `null`, válido vira só dígitos e inválido
 * lança erro com a mensagem que o formulário mostra.
 */
export function normalizarDocumento(valor: string | null | undefined): string | null {
  const d = somenteDigitos(valor);
  if (!d) return null;
  if (!tipoDocumento(d)) {
    throw new Error('CNPJ ou CPF inválido. Confira os números.');
  }
  return d;
}

/** "12345678000195" → "12.345.678/0001-95"; CPF → "123.456.789-09". */
export function formatarDocumento(valor: string | null | undefined): string {
  const d = somenteDigitos(valor);
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return valor ?? '';
}
