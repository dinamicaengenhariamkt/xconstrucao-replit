import { z } from 'zod';
import { normalizarDocumento } from './documento';

/**
 * Campos do cadastro de fornecedores (ajustes 09/12/2026). Usado na rota e no
 * formulário, para as duas pontas recusarem o mesmo dado.
 */
const textoOpcional = (max: number) =>
  z.string().trim().max(max).nullable().optional()
    .transform((v) => (v ? v : null));

export const fornecedorInputSchema = z.object({
  nome: z.string().trim().min(2, 'Informe o nome do fornecedor.').max(120),
  empresa: textoOpcional(160),
  documento: z.string().trim().max(24).nullable().optional()
    .transform((v, ctx) => {
      try {
        return normalizarDocumento(v);
      } catch (erro) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: (erro as Error).message });
        return z.NEVER;
      }
    }),
  telefone: textoOpcional(40),
  email: z.string().trim().max(160).email('E-mail inválido.').nullable().optional()
    .or(z.literal('').transform(() => null))
    .transform((v) => (v ? v.toLowerCase() : null)),
  servico: textoOpcional(120),
  pixChave: textoOpcional(140),
  registro: textoOpcional(80),
  observacao: textoOpcional(500),
});

export type FornecedorInput = z.infer<typeof fornecedorInputSchema>;

/** PATCH: os mesmos campos, todos opcionais (`undefined` mantém o valor). */
export const fornecedorPatchSchema = fornecedorInputSchema.partial();

/** O que a API devolve. `pixChave` some para quem só consulta o cadastro. */
export interface FornecedorApi {
  id: string;
  nome: string;
  empresa: string | null;
  documento: string | null;
  telefone: string | null;
  email: string | null;
  servico: string | null;
  pixChave?: string | null;
  registro: string | null;
  observacao: string | null;
  /** XG58 — desativado não aparece para escolher na obra nem na etapa. */
  ativo: boolean;
  /** XG60 — obras em que está hoje (só na listagem). */
  obras?: Array<{ id: string; nome: string }>;
  createdAt: string;
  updatedAt: string;
}
