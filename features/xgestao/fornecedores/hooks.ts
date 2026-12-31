'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FornecedorApi } from './schema';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

/** Cadastro de fornecedores da empresa (ajustes 09/12/2026). */
export const CHAVE_FORNECEDORES = ['xgestao', 'fornecedores'] as const;

export interface ListaFornecedores {
  rows: FornecedorApi[];
  podeGerenciar: boolean;
}

export interface DadosCnpj {
  cnpj: string;
  razaoSocial: string | null;
  nomeFantasia: string | null;
  telefone: string | null;
  email: string | null;
  endereco: string | null;
  situacao: string | null;
}

export type FornecedorPayload = {
  nome: string;
  empresa?: string | null;
  documento?: string | null;
  telefone?: string | null;
  email?: string | null;
  servico?: string | null;
  pixChave?: string | null;
  registro?: string | null;
  observacao?: string | null;
};

async function requisicao<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetchSeguro(url, {
    credentials: 'include',
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });
  const texto = await res.text();
  let corpo: unknown = null;
  try { corpo = texto ? JSON.parse(texto) : null; } catch { /* corpo não JSON */ }
  if (!res.ok) {
    const mensagem = corpo && typeof corpo === 'object' && 'message' in corpo
      ? String((corpo as { message?: unknown }).message)
      : `Erro ${res.status}`;
    throw new Error(mensagem);
  }
  return corpo as T;
}

export function useFornecedores(enabled = true) {
  return useQuery({
    queryKey: CHAVE_FORNECEDORES,
    queryFn: () => requisicao<ListaFornecedores>('/api/xgestao/fornecedores'),
    enabled,
    staleTime: 30_000,
  });
}

export function useSalvarFornecedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dados }: { id?: string; dados: Partial<FornecedorPayload> }) =>
      requisicao<{ row: FornecedorApi }>(
        id ? `/api/xgestao/fornecedores/${encodeURIComponent(id)}` : '/api/xgestao/fornecedores',
        { method: id ? 'PATCH' : 'POST', body: JSON.stringify(dados) },
      ).then((r) => r.row),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_FORNECEDORES }),
  });
}

export function useExcluirFornecedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      requisicao<{ ok: true }>(`/api/xgestao/fornecedores/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_FORNECEDORES }),
  });
}

/** Razão social e contato pelo CNPJ. Falha vira mensagem; o formulário segue manual. */
/** XG58 — desativar/reativar no cadastro. */
export function useAtivoFornecedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ativo }: { id: string; ativo: boolean }) =>
      requisicao<{ row: FornecedorApi }>(`/api/xgestao/fornecedores/${encodeURIComponent(id)}`, {
        method: 'POST',
        body: JSON.stringify({ acao: ativo ? 'reativar' : 'desativar' }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE_FORNECEDORES }),
  });
}

export function consultarCnpj(cnpj: string): Promise<DadosCnpj> {
  return requisicao<DadosCnpj>(`/api/xgestao/fornecedores/cnpj/${encodeURIComponent(cnpj)}`);
}
