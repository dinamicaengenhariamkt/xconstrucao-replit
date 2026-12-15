'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { atualizarAoVoltar, fetchSeguro } from '@features/xgestao/sincronia/envio';

/* ====================== TYPES ====================== */
export type EtapaStatus = 'pendente' | 'em_andamento' | 'bloqueado' | 'concluido';
export interface ObraEtapaApi {
  id: string;
  obraId: string;
  nome: string;
  descricao: string | null;
  ordem: number;
  progresso: number;
  status: EtapaStatus;
  responsavel: string | null;
  /** XG10 — par de datas do Gantt. Nulo em etapas criadas antes do campo. */
  dataInicio: string | null;
  prazo: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * Ajustes 09/12 — serviço terceirizado (obra do xgestão). Valor e anexo só
   * chegam para quem vê o contrato da obra; o link público não os recebe.
   */
  fornecedorId?: string | null;
  fornecedorNome?: string | null;
  fornecedorEmpresa?: string | null;
  propostaValor?: string | null;
  propostaFileId?: string | null;
  propostaLinkUrl?: string | null;
  propostaUrl?: string | null;
  propostaNome?: string | null;
}

/** Campos do serviço terceirizado que o POST/PATCH de etapa aceita. */
export interface ServicoEtapaBody {
  fornecedorId?: string | null;
  propostaValor?: number | null;
  propostaFileId?: string | null;
  propostaLinkUrl?: string | null;
}

export interface ObraDiarioApi {
  id: string;
  texto: string;
  autorId: string;
  autorNome: string;
  autorRole: string;
  createdAt: string;
  fotos: string[];
}

export type OcorrenciaGravidade = 'critico' | 'medio' | 'baixo';
export type OcorrenciaStatus = 'aberta' | 'resolvida';
export interface ObraOcorrenciaApi {
  id: string;
  titulo: string;
  descricao: string;
  gravidade: OcorrenciaGravidade;
  status: OcorrenciaStatus;
  autorId: string;
  autorNome: string;
  fotoUrl: string | null;
  resolvidoPorId: string | null;
  resolvidoPorNome: string | null;
  resolvidoEm: string | null;
  /** Como o problema foi resolvido. Também vai ao link do cliente. */
  observacaoResolucao?: string | null;
  atualizadoEm?: string | null;
  createdAt: string;
  /** Obra própria do xgestão: autor, dono ou gestor podem editar, excluir e reabrir. */
  podeGerenciar?: boolean;
  /** Há foto anexada, mesmo que a URL não seja pública. */
  temFoto?: boolean;
}

export type ObraFotoFase = 'antes' | 'durante' | 'agora' | null;
export interface ObraFotoApi {
  id: string;
  fileId?: string;
  url: string;
  fase: ObraFotoFase;
  tag: string | null;
  enviadaAoContratante: boolean;
  autorId: string;
  autorNome: string;
  autorRole: string;
  createdAt: string;
}

/* ====================== FETCH HELPERS ====================== */
async function getJSON<T>(url: string): Promise<T> {
  const res = await fetchSeguro(url, { credentials: 'include' });
  if (!res.ok) throw new Error((await res.text()) || `${res.status}`);
  return res.json();
}

async function sendJSON<T>(method: 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<T> {
  const res = await fetchSeguro(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'include',
  });
  const text = await res.text();
  let parsed: unknown = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* keep null */ }
  if (!res.ok) {
    const msg = parsed && typeof parsed === 'object' && parsed && 'message' in parsed
      ? String((parsed as { message?: string }).message)
      : text || `${res.status}`;
    throw new Error(msg);
  }
  return (parsed as T);
}

/* ====================== ETAPAS ====================== */
export function useObraEtapas(obraId: string, enabled = true) {
  return useQuery({
    queryKey: ['obras', obraId, 'etapas'],
    queryFn: () => getJSON<{ rows: ObraEtapaApi[] }>(`/api/obras/${obraId}/etapas`).then((d) => d.rows),
    enabled: enabled && Boolean(obraId),
    staleTime: 30_000,
    refetchOnWindowFocus: atualizarAoVoltar,
  });
}

export function useCreateEtapa(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { nome: string; descricao?: string | null; ordem?: number; responsavel?: string | null; dataInicio?: string | null; prazo?: string | null } & ServicoEtapaBody) =>
      sendJSON<ObraEtapaApi>('POST', `/api/obras/${obraId}/etapas`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['obras', obraId, 'etapas'] });
      qc.invalidateQueries({ queryKey: ['empreiteiro', 'minhas-obras', obraId] });
      qc.invalidateQueries({ queryKey: ['contratante', 'minhas-obras', obraId] });
      qc.invalidateQueries({ queryKey: ['admin', 'obras', obraId] });
    },
  });
}

export function useUpdateEtapa(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ etapaId, ...body }: { etapaId: string; nome?: string; progresso?: number; status?: EtapaStatus; descricao?: string | null; responsavel?: string | null; dataInicio?: string | null; prazo?: string | null; ordem?: number } & ServicoEtapaBody) =>
      sendJSON<ObraEtapaApi>('PATCH', `/api/obras/${obraId}/etapas/${etapaId}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['obras', obraId, 'etapas'] });
      qc.invalidateQueries({ queryKey: ['empreiteiro', 'minhas-obras', obraId] });
      qc.invalidateQueries({ queryKey: ['contratante', 'minhas-obras', obraId] });
      qc.invalidateQueries({ queryKey: ['admin', 'obras', obraId] });
    },
  });
}

export function useDeleteEtapa(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (etapaId: string) => sendJSON<{ ok: true }>('DELETE', `/api/obras/${obraId}/etapas/${etapaId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['obras', obraId, 'etapas'] });
      qc.invalidateQueries({ queryKey: ['empreiteiro', 'minhas-obras', obraId] });
      qc.invalidateQueries({ queryKey: ['contratante', 'minhas-obras', obraId] });
      qc.invalidateQueries({ queryKey: ['admin', 'obras', obraId] });
    },
  });
}

/* ====================== DIÁRIO ====================== */
export function useObraDiario(obraId: string, enabled = true) {
  return useQuery({
    queryKey: ['obras', obraId, 'diario'],
    queryFn: () => getJSON<{ rows: ObraDiarioApi[] }>(`/api/obras/${obraId}/diario`).then((d) => d.rows),
    enabled: enabled && Boolean(obraId),
    staleTime: 30_000,
    refetchOnWindowFocus: atualizarAoVoltar,
  });
}

export function useCreateDiario(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { texto: string; fotoFileIds?: string[] }) =>
      sendJSON<ObraDiarioApi>('POST', `/api/obras/${obraId}/diario`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras', obraId, 'diario'] }),
  });
}

export function useUpdateDiario(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, texto }: { id: string; texto: string }) =>
      sendJSON<ObraDiarioApi>('PATCH', `/api/obras/${obraId}/diario/${id}`, { texto }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras', obraId, 'diario'] }),
  });
}

export function useDeleteDiario(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) => sendJSON<{ ok: true }>('DELETE', `/api/obras/${obraId}/diario/${entryId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras', obraId, 'diario'] }),
  });
}

/* ====================== OCORRÊNCIAS ====================== */
export function useObraOcorrencias(obraId: string, enabled = true) {
  return useQuery({
    queryKey: ['obras', obraId, 'ocorrencias'],
    queryFn: () => getJSON<{ rows: ObraOcorrenciaApi[] }>(`/api/obras/${obraId}/ocorrencias`).then((d) => d.rows),
    enabled: enabled && Boolean(obraId),
    staleTime: 30_000,
    refetchOnWindowFocus: atualizarAoVoltar,
  });
}

export function useCreateOcorrencia(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { titulo: string; descricao: string; gravidade?: OcorrenciaGravidade; fotoFileId?: string | null }) =>
      sendJSON<ObraOcorrenciaApi>('POST', `/api/obras/${obraId}/ocorrencias`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras', obraId, 'ocorrencias'] }),
  });
}

/** Ocorrências alimentam o KPI "Problemas abertos" do detalhe da obra. */
function invalidarOcorrencias(qc: ReturnType<typeof useQueryClient>, obraId: string) {
  qc.invalidateQueries({ queryKey: ['obras', obraId, 'ocorrencias'] });
  qc.invalidateQueries({ queryKey: ['empreiteiro', 'minhas-obras', obraId] });
}

export function useResolverOcorrencia(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (arg: string | { id: string; observacaoResolucao?: string | null }) => {
      const { id, observacaoResolucao } = typeof arg === 'string' ? { id: arg, observacaoResolucao: undefined } : arg;
      return sendJSON<ObraOcorrenciaApi>(
        'POST',
        `/api/obras/${obraId}/ocorrencias/${id}/resolver`,
        observacaoResolucao !== undefined ? { observacaoResolucao } : undefined,
      );
    },
    onSuccess: () => invalidarOcorrencias(qc, obraId),
  });
}

export function useUpdateOcorrencia(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: {
      id: string;
      titulo?: string;
      descricao?: string;
      gravidade?: OcorrenciaGravidade;
      fotoFileId?: string | null;
      observacaoResolucao?: string | null;
    }) => sendJSON<ObraOcorrenciaApi>('PATCH', `/api/obras/${obraId}/ocorrencias/${id}`, body),
    onSuccess: () => invalidarOcorrencias(qc, obraId),
  });
}

export function useDeleteOcorrencia(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => sendJSON<{ ok: true }>('DELETE', `/api/obras/${obraId}/ocorrencias/${id}`),
    onSuccess: () => invalidarOcorrencias(qc, obraId),
  });
}

export function useReabrirOcorrencia(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      sendJSON<ObraOcorrenciaApi>('POST', `/api/obras/${obraId}/ocorrencias/${id}/reabrir`),
    onSuccess: () => invalidarOcorrencias(qc, obraId),
  });
}

/* ====================== FOTOS ====================== */
export function useObraFotos(obraId: string, enabled = true) {
  return useQuery({
    queryKey: ['obras', obraId, 'fotos'],
    queryFn: () => getJSON<{ rows: ObraFotoApi[] }>(`/api/obras/${obraId}/fotos`).then((d) => d.rows),
    enabled: enabled && Boolean(obraId),
    staleTime: 30_000,
    refetchOnWindowFocus: atualizarAoVoltar,
  });
}

export function useCreateFoto(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { fileId: string; fase?: ObraFotoFase; tag?: string | null; enviadaAoContratante?: boolean }) =>
      sendJSON<ObraFotoApi>('POST', `/api/obras/${obraId}/fotos`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras', obraId, 'fotos'] }),
  });
}

/** Liga/desliga o envio da foto ao cliente (link público e visão do contratante). */
export function useFotoVisibilidade(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ fotoId, enviadaAoContratante }: { fotoId: string; enviadaAoContratante: boolean }) =>
      sendJSON<{ id: string; enviadaAoContratante: boolean }>(
        'PATCH',
        `/api/obras/${obraId}/fotos/${fotoId}`,
        { enviadaAoContratante },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras', obraId, 'fotos'] }),
  });
}

export function useDeleteFoto(obraId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fotoId: string) => sendJSON<{ ok: true }>('DELETE', `/api/obras/${obraId}/fotos/${fotoId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras', obraId, 'fotos'] }),
  });
}
