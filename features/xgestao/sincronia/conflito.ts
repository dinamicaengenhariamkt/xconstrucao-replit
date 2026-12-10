/**
 * Edição ao mesmo tempo no xgestão (10/12/2026).
 *
 * Duas pessoas da mesma empresa abrem o mesmo item. Antes, quem salvava por
 * último gravava o formulário inteiro e apagava, sem aviso, o que a outra tinha
 * acabado de mudar.
 *
 * Agora o cliente manda só os campos que a pessoa alterou e, em `_base`, o valor
 * que esses campos tinham quando ela abriu o formulário. O servidor compara com
 * o que está gravado: campos diferentes se juntam; o mesmo campo mudado pelos
 * dois vira 409 `CONFLITO_EDICAO`. Sem `_base` (marketplace, app antigo aberto
 * numa aba) nada muda.
 *
 * Puro e sem dependência de servidor: os dois lados usam a mesma comparação.
 */

export const CODIGO_CONFLITO = 'CONFLITO_EDICAO';

const ROTULOS: Record<string, string> = {
  nome: 'nome', titulo: 'título', texto: 'texto', descricao: 'descrição', responsavel: 'responsável',
  dataInicio: 'data de início', dataPrevisao: 'previsão de término', prazo: 'fim previsto', data: 'data',
  progresso: 'percentual', status: 'situação', valor: 'valor', valorTotal: 'valor do contrato',
  valorContrato: 'valor do contrato', categoria: 'categoria', gravidade: 'gravidade', tipo: 'tipo',
  areaM2: 'área', endereco: 'endereço', numero: 'número', complemento: 'complemento', cep: 'CEP',
  cidade: 'cidade', uf: 'UF', papel: 'função', telefone: 'telefone', email: 'e-mail', registro: 'registro',
  pixChave: 'chave PIX', empresa: 'empresa', documento: 'CNPJ ou CPF', servico: 'serviço',
  observacao: 'observação', observacaoResolucao: 'observação da resolução', cor: 'cor', membros: 'integrantes',
  fornecedorId: 'fornecedor', fornecedorNome: 'fornecedor', fornecedorCatalogoId: 'vínculo com o cadastro',
  propostaValor: 'valor da proposta', propostaFileId: 'proposta', propostaLinkUrl: 'link da proposta',
  contratoFileId: 'contrato', contratoLinkUrl: 'link do contrato', comprovanteFileId: 'comprovante',
  fotoFileId: 'foto', recorrencia: 'recorrência', recorrenciaDiaSemana: 'dia da semana', itens: 'itens',
};

const ISO_DATA = /^\d{4}-\d{2}-\d{2}(T.*)?$/;
const NUMERO = /^-?\d+(\.\d+)?$/;
/** Identificadores em que "007" e "7" são coisas diferentes. */
const SEMPRE_TEXTO = new Set(['telefone', 'documento', 'cep', 'numero', 'registro', 'pixChave', 'nome', 'titulo', 'texto', 'descricao']);

/** Mesma forma para o valor do formulário e o do banco: vazio, data, dinheiro e texto. */
export function normalizarValor(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === 'number') return String(valor);
  if (typeof valor === 'boolean') return valor ? 'true' : 'false';
  // Itens do checklist: só o texto e a ordem; a marcação é de outra ação.
  if (campo === 'itens' && Array.isArray(valor)) {
    return JSON.stringify(valor.map((i) => (typeof i === 'string' ? i : String((i as { titulo?: unknown })?.titulo ?? '')).trim()));
  }
  if (typeof valor !== 'string') return JSON.stringify(valor);
  const texto = valor.replace(/\r\n/g, '\n').trim();
  if (campo === 'documento' || campo === 'cep') return texto.replace(/\D/g, '');
  if (SEMPRE_TEXTO.has(campo)) return texto;
  if (ISO_DATA.test(texto)) return texto.slice(0, 10);
  if (NUMERO.test(texto)) return String(Number(texto));
  return texto;
}

/** Só o que mudou desde que o formulário abriu, com o valor original em `_base`. */
export function montarAlteracoes<T extends object>(inicial: Partial<T>, atual: T): (Partial<T> & { _base: Partial<T> }) | null {
  const alterados: Partial<T> = {};
  const base: Partial<T> = {};
  for (const campo of Object.keys(atual) as (keyof T & string)[]) {
    if (atual[campo] === undefined) continue;
    if (normalizarValor(campo, atual[campo]) === normalizarValor(campo, inicial[campo])) continue;
    alterados[campo] = atual[campo];
    base[campo] = (inicial[campo] ?? null) as T[typeof campo];
  }
  return Object.keys(alterados).length > 0 ? { ...alterados, _base: base } : null;
}

/** Separa `_base` do corpo, para os schemas estritos continuarem estritos. */
export function separarBase(corpo: unknown): { dados: unknown; base: Record<string, unknown> | null } {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo) || !('_base' in corpo)) return { dados: corpo, base: null };
  const { _base, ...dados } = corpo as Record<string, unknown>;
  const valida = _base && typeof _base === 'object' && !Array.isArray(_base);
  return { dados, base: valida ? (_base as Record<string, unknown>) : null };
}

/**
 * Campos que outra pessoa mudou desde que o formulário abriu. Se o banco já tem
 * o valor que está sendo enviado, não há disputa (as duas fizeram o mesmo).
 */
export function camposEmConflito(
  atual: Record<string, unknown>,
  base: Record<string, unknown> | null,
  enviado: Record<string, unknown>,
): string[] {
  if (!base) return [];
  return Object.keys(base).filter((campo) => {
    if (!Object.hasOwn(atual, campo) || enviado[campo] === undefined) return false;
    const gravado = normalizarValor(campo, atual[campo]);
    return gravado !== normalizarValor(campo, base[campo]) && gravado !== normalizarValor(campo, enviado[campo]);
  });
}

/** Corpo do 409. Leva só o nome dos campos, nunca o valor: pode ser dado que a pessoa não vê. */
export function corpoConflito(campos: string[]) {
  const nomes = [...new Set(campos.map((c) => ROTULOS[c] ?? c))];
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes[0];
  return {
    code: CODIGO_CONFLITO,
    campos,
    message: `Outra pessoa alterou ${lista} enquanto você editava. Para manter a sua versão, salve de novo. Para ver a dela, feche e abra outra vez.`,
  };
}

export class ConflitoEdicaoError extends Error {
  code = CODIGO_CONFLITO;
  constructor(public campos: string[]) {
    super(corpoConflito(campos).message);
  }
}
