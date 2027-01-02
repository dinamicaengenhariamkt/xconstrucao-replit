'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RiAddLine, RiMailSendLine, RiRefreshLine, RiShieldUserLine, RiTeamLine, RiWhatsappLine, RiFileCopyLine, RiCheckLine } from 'react-icons/ri';
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@shared/components/ui/card';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { useToast } from '@shared/hooks/use-toast';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Skeleton } from '@shared/components/ui/skeleton';
import type { AreaXgestao, CategoriaFinanceiroRestrita } from '@features/xgestao/equipe/permissions';
import { equipeLotada, type UsoEquipe } from '@features/xgestao/equipe/vagas';
import { cn } from '@shared/lib/utils';
import { AnimatePresence, BotaoAcao, CARTAO_HOVER, ItemLista, TrocaSuave } from '@features/xgestao/components/acabamento';
import { CLASSE_SUBTITULO_PAGINA, CLASSE_TITULO_PAGINA } from '@features/xgestao/components/painel/CabecalhoPagina';
import {
  formatarTelefoneBR,
  linkWhatsApp,
  mensagemConviteWhatsApp,
  normalizarTelefoneBR,
} from '@features/xgestao/equipe/whatsapp';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

type Papel = 'gestor' | 'colaborador';
type Permissao = 'visualizar' | 'editar';
type Obra = { id: string; nome: string };
type MembroObra = { obraId: string; permissao: Permissao };
type Membro = {
  id: string;
  nome: string;
  email: string;
  telefone?: string | null;
  papel: string;
  status: string;
  obras: MembroObra[];
  areasPermitidas?: AreaXgestao[] | null;
  categoriasFinanceiroPermitidas?: CategoriaFinanceiroRestrita[] | null;
};
type EquipeData = { rows: Membro[]; obras: Obra[]; usoEquipe: UsoEquipe };
type FormState = {
  nome: string;
  email: string;
  telefone: string;
  papel: Papel;
  obras: MembroObra[];
  areasPermitidas: AreaXgestao[] | null;
  categoriasFinanceiroPermitidas: CategoriaFinanceiroRestrita[] | null;
};

const AREAS: Array<{ id: AreaXgestao; label: string; description: string }> = [
  { id: 'financeiro', label: 'Financeiro', description: 'Acompanhamento financeiro da obra' },
  { id: 'cronograma', label: 'Cronograma', description: 'Etapas, prazos e andamento' },
  { id: 'diario', label: 'Diário e fotos', description: 'Registros e imagens da obra' },
  { id: 'ocorrencias', label: 'Ocorrências', description: 'Acompanhamento de ocorrências' },
  { id: 'links', label: 'Links públicos', description: 'Gerenciamento de links de compartilhamento' },
  { id: 'equipe', label: 'Equipe', description: 'Acesso à área da equipe' },
];
const ALL_AREA_IDS = AREAS.map(({ id }) => id);
const ENCARREGADO_AREAS: AreaXgestao[] = ['cronograma', 'diario', 'ocorrencias', 'links', 'equipe'];

const ROLE_LABEL: Record<string, string> = { gestor: 'Gestor', colaborador: 'Colaborador' };
const STATUS_LABEL: Record<string, string> = {
  pendente: 'Convite pendente',
  convidado: 'Convite pendente',
  pending: 'Convite pendente',
  ativo: 'Ativo',
  ativa: 'Ativo',
  active: 'Ativo',
  revogado: 'Desativado',
  revogada: 'Desativado',
  revoked: 'Desativado',
  // XG48 — acima do limite depois de descer de plano. Volta ao subir de plano.
  pausado: 'Pausado pelo plano',
};
const STATUS_STYLE: Record<string, string> = {
  pendente: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  convidado: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  pending: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  ativo: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  ativa: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  active: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  revogado: 'border-gray-200 bg-gray-100 text-gray-600 dark:border-border dark:bg-muted dark:text-slate-300',
  revogada: 'border-gray-200 bg-gray-100 text-gray-600 dark:border-border dark:bg-muted dark:text-slate-300',
  revoked: 'border-gray-200 bg-gray-100 text-gray-600 dark:border-border dark:bg-muted dark:text-slate-300',
  pausado: 'border-gray-200 bg-gray-100 text-gray-600 dark:border-border dark:bg-muted dark:text-slate-300',
};

/** Convite com o link em mãos, para o dono mandar pelo WhatsApp. */
type ConvitePronto = {
  nome: string;
  email: string;
  telefone: string | null;
  url: string;
  convidadoPor: string | null;
  /** `email`: acabou de sair por e-mail também. `whatsapp`: só o link novo. */
  canal: 'email' | 'whatsapp';
};

const blankForm = (): FormState => ({
  nome: '',
  email: '',
  telefone: '',
  papel: 'colaborador',
  obras: [],
  areasPermitidas: null,
  categoriasFinanceiroPermitidas: null,
});

function getAccessPreset(form: FormState): string {
  if (form.areasPermitidas === null && form.categoriasFinanceiroPermitidas === null) return 'completo';
  if (
    form.areasPermitidas?.length === 1 &&
    form.areasPermitidas[0] === 'financeiro' &&
    form.categoriasFinanceiroPermitidas === null
  ) return 'financeiro';
  if (
    form.areasPermitidas?.length === 1 &&
    form.areasPermitidas[0] === 'financeiro' &&
    form.categoriasFinanceiroPermitidas?.length === 1 &&
    form.categoriasFinanceiroPermitidas[0] === 'mao_de_obra'
  ) return 'mao_de_obra';
  if (
    form.areasPermitidas?.length === ENCARREGADO_AREAS.length &&
    ENCARREGADO_AREAS.every((area) => form.areasPermitidas?.includes(area)) &&
    !form.areasPermitidas.includes('financeiro')
  ) return 'encarregado';
  return 'personalizado';
}

function applyAccessPreset(form: FormState, preset: string): FormState {
  if (preset === 'completo') return { ...form, areasPermitidas: null, categoriasFinanceiroPermitidas: null };
  if (preset === 'financeiro') {
    return { ...form, areasPermitidas: ['financeiro'], categoriasFinanceiroPermitidas: null };
  }
  if (preset === 'mao_de_obra') {
    return { ...form, areasPermitidas: ['financeiro'], categoriasFinanceiroPermitidas: ['mao_de_obra'] };
  }
  if (preset === 'encarregado') {
    return { ...form, areasPermitidas: [...ENCARREGADO_AREAS], categoriasFinanceiroPermitidas: [] };
  }
  return {
    ...form,
    areasPermitidas: form.areasPermitidas === null ? [...ALL_AREA_IDS] : form.areasPermitidas,
    categoriasFinanceiroPermitidas: form.categoriasFinanceiroPermitidas,
  };
}

async function apiRequest(path: string, init?: RequestInit) {
  const response = await fetchSeguro(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    cache: 'no-store',
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body?.message === 'string'
      ? body.message
      : response.status === 403
        ? 'Somente o responsável pela empresa pode gerenciar os membros.'
        : 'Não foi possível concluir esta ação. Tente novamente.';
    // XG58 — leva junto o código (ex.: MEMBRO_EXISTENTE) para a tela oferecer a saída certa.
    throw Object.assign(new Error(message), { dados: body ?? {} });
  }
  return body;
}

/** XG58 — filtro da lista da equipe. */
type FiltroEquipe = 'todos' | 'ativos' | 'pendentes' | 'desativados';
const FILTROS: Array<{ id: FiltroEquipe; rotulo: string }> = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'ativos', rotulo: 'Ativos' },
  { id: 'pendentes', rotulo: 'Convite pendente' },
  { id: 'desativados', rotulo: 'Desativados' },
];
function passaNoFiltro(status: string, filtro: FiltroEquipe) {
  if (filtro === 'todos') return true;
  if (filtro === 'pendentes') return isPending(status);
  if (filtro === 'desativados') return isRevoked(status);
  return !isPending(status) && !isRevoked(status);
}

function isPending(status: string) {
  return ['pendente', 'convidado', 'pending'].includes(status.toLowerCase());
}

function isRevoked(status: string) {
  return ['revogado', 'revogada', 'revoked'].includes(status.toLowerCase());
}

/**
 * XG59 — cartão de vagas da equipe: barra de uso e quem ocupa. Desativados
 * não ocupam vaga (a regra de `contarVagasEquipe`).
 */
function VagasEquipeCard({ uso, desativados }: { uso: UsoEquipe; desativados: number }) {
  const limite = uso.limite;
  const lotada = equipeLotada(uso);
  const pct = limite && limite > 0 ? Math.min(100, Math.round((uso.utilizadas / limite) * 100)) : 0;
  const livres = limite !== null ? Math.max(0, limite - uso.utilizadas) : null;
  return (
    <div
      className="overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/5 via-card to-card p-4 shadow-xs sm:p-5"
      data-testid="xgestao-equipe-vagas"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Vagas do plano</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-foreground">
            {uso.utilizadas}
            {limite !== null && <span className="text-base font-semibold text-muted-foreground"> de {limite}</span>}
            <span className="ml-1.5 text-sm font-semibold text-muted-foreground">{uso.utilizadas === 1 ? 'vaga em uso' : 'vagas em uso'}</span>
          </p>
        </div>
        {livres !== null && (
          <span
            className={cn(
              'rounded-full px-3 py-1 text-xs font-bold',
              lotada
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
            )}
          >
            {lotada ? 'Equipe completa' : `${livres} ${livres === 1 ? 'vaga livre' : 'vagas livres'}`}
          </span>
        )}
      </div>
      {limite !== null && limite > 0 && (
        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={uso.utilizadas}
          aria-valuemin={0}
          aria-valuemax={limite}
          aria-label="Vagas em uso"
        >
          <div
            className={cn('h-full rounded-full transition-[width] duration-500 ease-out', lotada ? 'bg-amber-500' : 'bg-primary')}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-primary/10 px-2.5 py-1 font-semibold text-primary">Você (titular)</span>
        <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
          {uso.membrosAtivos} {uso.membrosAtivos === 1 ? 'ativo' : 'ativos'}
        </span>
        <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
          {uso.convitesPendentes} {uso.convitesPendentes === 1 ? 'convite pendente' : 'convites pendentes'}
        </span>
        {desativados > 0 && (
          <span className="rounded-full bg-muted px-2.5 py-1 font-semibold text-muted-foreground">
            {desativados} {desativados === 1 ? 'desativado' : 'desativados'} (não ocupa{desativados === 1 ? '' : 'm'} vaga)
          </span>
        )}
      </div>
      {limite !== null && limite > 0 && (
        <p className="mt-3 text-xs text-muted-foreground" data-testid="xgestao-equipe-vagas-plano">
          Seu plano tem {limite} {limite === 1 ? 'vaga' : 'vagas'}: você + {limite - 1} {limite - 1 === 1 ? 'pessoa' : 'pessoas'}.
          {' '}Convite pendente ocupa vaga; desativados e prestadores sem login não ocupam.
        </p>
      )}
      {lotada && (
        <p className="mt-2 text-xs font-medium text-amber-800 dark:text-amber-300">
          Limite atingido. Desative um acesso ou convite, ou escolha um plano com mais vagas em Configurações.
        </p>
      )}
    </div>
  );
}

function WorkAccessEditor({
  obras,
  value,
  onChange,
}: {
  obras: Obra[];
  value: MembroObra[];
  onChange: (next: MembroObra[]) => void;
}) {
  const selectedIds = new Set(value.map((obra) => obra.obraId));
  const allSelected = obras.length === 0 || obras.every((obra) => selectedIds.has(obra.id));

  function toggleAll(checked: boolean) {
    onChange(checked ? obras.map((obra) => ({
      obraId: obra.id,
      permissao: value.find((item) => item.obraId === obra.id)?.permissao ?? 'visualizar',
    })) : []);
  }

  function toggleWork(obra: Obra, checked: boolean) {
    const existing = value.find((item) => item.obraId === obra.id);
    onChange(checked
      ? [...value.filter((item) => item.obraId !== obra.id), { obraId: obra.id, permissao: existing?.permissao ?? 'visualizar' }]
      : value.filter((item) => item.obraId !== obra.id));
  }

  function setPermission(obraId: string, permissao: Permissao) {
    onChange(value.map((item) => item.obraId === obraId ? { ...item, permissao } : item));
  }

  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-semibold">Acesso às obras</legend>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm">
        <Checkbox checked={allSelected} onCheckedChange={(checked) => toggleAll(checked === true)} aria-label="Selecionar todas as obras" />
        <span><span className="block font-medium">Todas as obras disponíveis</span><span className="text-xs text-muted-foreground">Seleciona todas as obras listadas abaixo.</span></span>
      </label>
      {obras.length > 0 && (
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
          {obras.map((obra) => {
            const item = value.find((entry) => entry.obraId === obra.id);
            return (
              <div key={obra.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-muted/50">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
                  <Checkbox checked={Boolean(item)} onCheckedChange={(checked) => toggleWork(obra, checked === true)} />
                  <span className="truncate">{obra.nome}</span>
                </label>
                {item && (
                  <select
                    aria-label={`Permissão para ${obra.nome}`}
                    value={item.permissao}
                    onChange={(event) => setPermission(obra.id, event.target.value as Permissao)}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="visualizar">Visualizar</option>
                    <option value="editar">Editar</option>
                  </select>
                )}
              </div>
            );
          })}
        </div>
      )}
      {obras.length === 0 && <p className="text-xs text-muted-foreground">Ainda não há obras disponíveis. O convite poderá ser criado sem uma obra vinculada.</p>}
    </fieldset>
  );
}

function AreaAccessEditor({
  value,
  onChange,
}: {
  value: FormState;
  onChange: (next: FormState) => void;
}) {
  const preset = getAccessPreset(value);
  const hasArea = (area: AreaXgestao) => value.areasPermitidas === null || value.areasPermitidas.includes(area);
  const hasFinanceCategory = (category: CategoriaFinanceiroRestrita) =>
    value.categoriasFinanceiroPermitidas === null || value.categoriasFinanceiroPermitidas.includes(category);

  function toggleArea(area: AreaXgestao, checked: boolean) {
    const current = value.areasPermitidas ?? [...ALL_AREA_IDS];
    onChange({
      ...value,
      areasPermitidas: checked
        ? [...new Set([...current, area])]
        : current.filter((item) => item !== area),
    });
  }

  function toggleFinanceCategory(checked: boolean) {
    const current = value.categoriasFinanceiroPermitidas ?? ['mao_de_obra'];
    onChange({
      ...value,
      categoriasFinanceiroPermitidas: checked
        ? [...new Set([...current, 'mao_de_obra' as const])]
        : current.filter((category) => category !== 'mao_de_obra'),
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="member-access-preset">Modelo de acesso</Label>
        <select
          id="member-access-preset"
          value={preset}
          onChange={(event) => onChange(applyAccessPreset(value, event.target.value))}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="completo">Acesso completo</option>
          <option value="financeiro">Financeiro</option>
          <option value="mao_de_obra">Mão de obra</option>
          <option value="encarregado">Encarregado de obra</option>
          <option value="personalizado">Personalizado</option>
        </select>
        <p className="text-xs text-muted-foreground">
          Acesso completo mantém o padrão irrestrito. As permissões por obra abaixo continuam independentes.
        </p>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">Áreas disponíveis</legend>
        <div className="space-y-1 rounded-lg border p-2">
          {AREAS.map((area) => (
            <label key={area.id} className="flex cursor-pointer items-start gap-3 rounded-md p-2 hover:bg-muted/50">
              <Checkbox
                checked={hasArea(area.id)}
                onCheckedChange={(checked) => toggleArea(area.id, checked === true)}
                aria-label={area.label}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{area.label}</span>
                <span className="block text-xs text-muted-foreground">{area.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {hasArea('financeiro') && (
        <fieldset className="space-y-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-semibold">Categorias do financeiro</legend>
          <label className="flex cursor-pointer items-start gap-3">
            <Checkbox
              checked={hasFinanceCategory('mao_de_obra')}
              onCheckedChange={(checked) => toggleFinanceCategory(checked === true)}
              aria-label="Mão de obra"
            />
            <span>
              <span className="block text-sm font-medium">Mão de obra</span>
              <span className="block text-xs text-muted-foreground">Permite visualizar os lançamentos de mão de obra.</span>
            </span>
          </label>
        </fieldset>
      )}
    </div>
  );
}

export function XGestaoEquipeView() {
  const [data, setData] = useState<EquipeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Membro | null>(null);
  const [form, setForm] = useState<FormState>(blankForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [convitePronto, setConvitePronto] = useState<ConvitePronto | null>(null);
  const { toast } = useToast();
  const [filtro, setFiltro] = useState<FiltroEquipe>('todos');
  const [desativar, setDesativar] = useState<Membro | null>(null);
  // XG60 — reativar com a equipe cheia: escolher quem sai antes.
  const [semVaga, setSemVaga] = useState<Membro | null>(null);
  /** Convite recusado porque a pessoa já está na equipe desativada: oferece reativar. */
  const [jaNaEquipe, setJaNaEquipe] = useState<{ membroId: string; status: string } | null>(null);

  const load = useCallback(async (): Promise<UsoEquipe | null> => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await apiRequest('/api/xgestao/membros') as {
        rows: Membro[];
        obras: Array<Obra | { obraId: string; nome: string }>;
        usoEquipe: UsoEquipe;
      };
      setData({
        rows: result.rows,
        usoEquipe: result.usoEquipe,
        obras: result.obras.map((obra) => ({
          id: 'id' in obra ? obra.id : obra.obraId,
          nome: obra.nome,
        })),
      });
      return result.usoEquipe;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar a equipe.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const activeCount = useMemo(
    () => data?.rows.filter((member) => !isPending(member.status) && !isRevoked(member.status)).length ?? 0,
    [data],
  );

  function openInvite() {
    if (!data || equipeLotada(data.usoEquipe)) return;
    setEditing(null);
    setForm(blankForm());
    setFormError('');
    setJaNaEquipe(null);
    setFormOpen(true);
  }

  function openEdit(member: Membro) {
    setEditing(member);
    setForm({
      nome: member.nome,
      email: member.email,
      telefone: member.telefone ?? '',
      papel: member.papel === 'gestor' ? 'gestor' : 'colaborador',
      obras: member.obras.map((obra) => ({ ...obra })),
      areasPermitidas: member.areasPermitidas ?? null,
      categoriasFinanceiroPermitidas: member.categoriasFinanceiroPermitidas ?? null,
    });
    setFormError('');
    setJaNaEquipe(null);
    setFormOpen(true);
  }

  async function saveMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!editing && (!form.nome.trim() || !form.email.trim())) {
      setFormError('Informe o nome e o e-mail da pessoa.');
      return;
    }
    if (editing && form.nome.trim().length < 2) {
      setFormError('Informe o nome da pessoa.');
      return;
    }
    if (form.telefone.trim() && !normalizarTelefoneBR(form.telefone)) {
      setFormError('Celular inválido. Use DDD e número, ex.: (11) 98765-4321.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await apiRequest(`/api/xgestao/membros/${encodeURIComponent(editing.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nome: form.nome.trim(),
            telefone: form.telefone.trim() || null,
            // E-mail só vai com convite pendente (depois é o login da pessoa).
            ...(isPending(editing.status) ? { email: form.email.trim() } : {}),
            papel: form.papel,
            obras: form.obras,
            areasPermitidas: form.areasPermitidas,
            categoriasFinanceiroPermitidas: form.categoriasFinanceiroPermitidas,
          }),
        });
      } else {
        const result = await apiRequest('/api/xgestao/membros', {
          method: 'POST',
          body: JSON.stringify({
            nome: form.nome.trim(),
            email: form.email.trim(),
            telefone: form.telefone.trim() || null,
            papel: form.papel,
            obras: form.obras,
          }),
        }) as { row?: { nome: string; email: string; telefone: string | null; conviteUrl?: string; convidadoPor?: string | null } };
        if (result.row?.conviteUrl) {
          setConvitePronto({
            nome: result.row.nome,
            email: result.row.email,
            telefone: result.row.telefone,
            url: result.row.conviteUrl,
            convidadoPor: result.row.convidadoPor ?? null,
            canal: 'email',
          });
        }
      }
      setFormOpen(false);
      if (editing) {
        const emailNovo = isPending(editing.status) && form.email.trim().toLowerCase() !== editing.email.toLowerCase();
        toast({
          title: `Alterações de ${form.nome.trim()} salvas`,
          description: emailNovo ? `Um convite novo foi enviado para ${form.email.trim()}.` : 'Dados e permissões atualizados.',
        });
      }
      await load();
    } catch (error) {
      const dados = (error as { dados?: { code?: string; membroId?: string; statusMembro?: string } }).dados;
      if (!editing && dados?.code === 'MEMBRO_EXISTENTE' && dados.membroId) {
        setJaNaEquipe({ membroId: dados.membroId, status: dados.statusMembro ?? '' });
      }
      setFormError(error instanceof Error ? error.message : 'Não foi possível salvar as alterações.');
    } finally {
      setSaving(false);
    }
  }

  function textoVagas(uso: UsoEquipe | null) {
    if (!uso || uso.limite === null) return '';
    const livres = Math.max(0, uso.limite - uso.utilizadas);
    return ` ${livres} ${livres === 1 ? 'vaga livre' : 'vagas livres'} (${uso.utilizadas} de ${uso.limite} em uso).`;
  }

  async function reativar(membroId: string, nome: string) {
    setPendingAction(`${membroId}:reativar`);
    setActionError('');
    try {
      const result = await apiRequest(`/api/xgestao/membros/${encodeURIComponent(membroId)}`, {
        method: 'POST',
        body: JSON.stringify({ acao: 'reativar' }),
      }) as { row?: { status?: string } };
      const uso = await load();
      setFormOpen(false);
      setJaNaEquipe(null);
      toast({
        title: `Acesso de ${nome} reativado`,
        description: (result.row?.status === 'convidado'
          ? 'O convite voltou a valer: use Reenviar convite para mandar o link de novo.'
          : 'A pessoa volta a entrar com as mesmas permissões de antes.') + textoVagas(uso),
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível reativar.');
      setFormError(error instanceof Error ? error.message : 'Não foi possível reativar.');
    } finally {
      setPendingAction(null);
    }
  }

  async function confirmarDesativar(alvo?: Membro) {
    const member = alvo ?? desativar;
    if (!member) return;
    setDesativar(null);
    setPendingAction(`${member.id}:revogar`);
    setActionError('');
    try {
      await apiRequest(`/api/xgestao/membros/${encodeURIComponent(member.id)}`, { method: 'DELETE' });
      const uso = await load();
      toast({ title: `Acesso de ${member.nome} desativado`, description: `1 vaga liberada.${textoVagas(uso)}` });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível desativar o acesso.');
    } finally {
      setPendingAction(null);
    }
  }

  async function runMemberAction(member: Membro, action: 'reenviar' | 'whatsapp') {
    setPendingAction(`${member.id}:${action}`);
    setActionError('');
    try {
      if (action === 'whatsapp') {
        // Link novo sem e-mail; o anterior deixa de valer (um convite pendente por vez).
        const result = await apiRequest(`/api/xgestao/membros/${encodeURIComponent(member.id)}/reenviar`, {
          method: 'POST',
          body: JSON.stringify({ canal: 'whatsapp' }),
        }) as { row?: { conviteUrl?: string; convidadoPor?: string | null; telefone?: string | null } };
        if (result.row?.conviteUrl) {
          setConvitePronto({
            nome: member.nome,
            email: member.email,
            telefone: result.row.telefone ?? member.telefone ?? null,
            url: result.row.conviteUrl,
            convidadoPor: result.row.convidadoPor ?? null,
            canal: 'whatsapp',
          });
        }
      } else {
        await apiRequest(`/api/xgestao/membros/${encodeURIComponent(member.id)}/reenviar`, { method: 'POST', body: '{}' });
        toast({ title: 'Convite reenviado', description: `Um link novo foi para ${member.email}. O anterior deixou de valer.` });
      }
      await load();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível concluir a ação.');
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <div className="min-h-full space-y-6 p-5 sm:p-6 md:p-10" data-testid="xgestao-equipe-page">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary"><RiTeamLine className="size-4" /> Empresa</p>
          <h1 className={CLASSE_TITULO_PAGINA}>Equipe</h1>
          <p className={CLASSE_SUBTITULO_PAGINA}>Convide pessoas para acessar as obras da empresa e gerencie suas permissões.</p>
        </div>
        <Button onClick={openInvite} disabled={loading || Boolean(loadError) || !data || equipeLotada(data.usoEquipe)}><RiAddLine /> Convidar pessoa</Button>
      </div>

      {!loading && !loadError && data && (
        <VagasEquipeCard uso={data.usoEquipe} desativados={data.rows.filter((m) => isRevoked(m.status)).length} />
      )}

      {actionError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{actionError}</p>}

      {loading ? (
        <div className="space-y-3" aria-label="Carregando equipe" aria-busy="true">
          {[0, 1, 2].map((item) => <Skeleton key={item} className="h-24 rounded-xl" />)}
        </div>
      ) : loadError ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-8">
            <p role="alert" className="text-sm text-destructive">{loadError}</p>
            <Button variant="outline" onClick={() => void load()}><RiRefreshLine /> Tentar novamente</Button>
          </CardContent>
        </Card>
      ) : data?.rows.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center px-6 py-14 text-center">
            <span className="mb-4 rounded-full bg-primary/10 p-4 text-primary"><RiShieldUserLine className="size-7" /></span>
            <h2 className="text-lg font-semibold">Sua equipe começa aqui</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">Convide sócios e colaboradores para trabalharem nas obras com acessos definidos por você.</p>
            <Button className="mt-5" onClick={openInvite}><RiAddLine /> Convidar primeira pessoa</Button>
          </CardContent>
        </Card>
      ) : (
        <section aria-labelledby="team-list-title" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="team-list-title" className="text-sm font-semibold text-muted-foreground">
              {data?.rows.length ?? 0} {data?.rows.length === 1 ? 'pessoa na equipe' : 'pessoas na equipe'} · {activeCount} ativos
            </h2>
            <Button variant="outline" size="sm" onClick={() => void load()}><RiRefreshLine /> Atualizar lista</Button>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar equipe" data-testid="xgestao-equipe-filtro">
            {FILTROS.map(({ id, rotulo }) => {
              const total = data?.rows.filter((m) => passaNoFiltro(m.status, id)).length ?? 0;
              const ativo = filtro === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => setFiltro(id)}
                  data-testid={`xgestao-equipe-filtro-${id}`}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${ativo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'}`}
                >
                  {rotulo} <span className={ativo ? 'opacity-80' : 'text-muted-foreground'}>{total}</span>
                </button>
              );
            })}
          </div>
          <TrocaSuave chave={filtro} className="space-y-3">
          {data && data.rows.filter((m) => passaNoFiltro(m.status, filtro)).length === 0 && (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Ninguém nesta situação.</p>
          )}
          <AnimatePresence initial={false}>
          {data?.rows.filter((member) => passaNoFiltro(member.status, filtro)).map((member) => {
            const status = member.status.toLowerCase();
            const busy = pendingAction?.startsWith(`${member.id}:`) ?? false;
            const permittedAreaNames = member.areasPermitidas === null || member.areasPermitidas === undefined
              ? 'Acesso completo'
              : AREAS.filter((area) => member.areasPermitidas?.includes(area.id)).map((area) => area.label).join(', ') || 'Nenhuma área liberada';
            return (
              <ItemLista key={member.id} id={member.id}>
              <Card className={cn(CARTAO_HOVER, isRevoked(member.status) && 'opacity-80')}>
                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate font-semibold">{member.nome}</h3>
                      <Badge variant="outline" className={STATUS_STYLE[status] ?? 'bg-muted text-muted-foreground'}>
                        {STATUS_LABEL[status] ?? member.status}
                      </Badge>
                    </div>
                    <p className="mt-1 break-all text-sm text-muted-foreground">
                      {member.email}
                      {member.telefone ? <span className="whitespace-nowrap"> · {formatarTelefoneBR(member.telefone)}</span> : null}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {ROLE_LABEL[member.papel] ?? member.papel} · {member.papel === 'gestor' ? 'acessa todas as obras' : member.obras.length ? `${member.obras.length} ${member.obras.length === 1 ? 'obra vinculada' : 'obras vinculadas'}` : 'sem obras vinculadas'}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Áreas: {permittedAreaNames}
                      {(member.areasPermitidas == null || member.areasPermitidas.includes('financeiro')) && member.categoriasFinanceiroPermitidas !== null && member.categoriasFinanceiroPermitidas !== undefined
                        ? ` · Financeiro: ${member.categoriasFinanceiroPermitidas.includes('mao_de_obra') ? 'Mão de obra' : 'sem categorias'}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    {!isRevoked(member.status) && (
                      <BotaoAcao tipo="editar" onClick={() => openEdit(member)} disabled={busy || data.usoEquipe.limite === 0} dica="Nome, papel, áreas do sistema e obras" />
                    )}
                    {isPending(member.status) && (
                      <Button variant="outline" size="sm" onClick={() => void runMemberAction(member, 'reenviar')} disabled={busy || data.usoEquipe.limite === 0}>
                        <RiMailSendLine /> {pendingAction === `${member.id}:reenviar` ? 'Reenviando…' : 'Reenviar convite'}
                      </Button>
                    )}
                    {isPending(member.status) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void runMemberAction(member, 'whatsapp')}
                        disabled={busy || data.usoEquipe.limite === 0}
                        data-testid={`xgestao-membro-whatsapp-${member.id}`}
                      >
                        <RiWhatsappLine /> {pendingAction === `${member.id}:whatsapp` ? 'Gerando link…' : 'WhatsApp'}
                      </Button>
                    )}
                    {!isRevoked(member.status) && (
                      <BotaoAcao
                        tipo="desativar"
                        rotulo="Desativar acesso"
                        carregando={pendingAction === `${member.id}:revogar` && 'Desativando…'}
                        onClick={() => setDesativar(member)}
                        disabled={busy || data.usoEquipe.limite === 0}
                        dica="A pessoa deixa de entrar. O histórico fica e a vaga é liberada."
                        testId={`xgestao-membro-desativar-${member.id}`}
                      />
                    )}
                    {isRevoked(member.status) && (
                      <BotaoAcao
                        tipo="reativar"
                        carregando={pendingAction === `${member.id}:reativar` && 'Reativando…'}
                        onClick={() => (equipeLotada(data.usoEquipe) ? setSemVaga(member) : void reativar(member.id, member.nome))}
                        disabled={busy}
                        dica={equipeLotada(data.usoEquipe) ? 'Equipe completa: escolha quem sai para liberar a vaga' : 'Volta a entrar com o mesmo e-mail e ocupa 1 vaga'}
                        testId={`xgestao-membro-reativar-${member.id}`}
                      />
                    )}
                  </div>
                </CardContent>
              </Card>
              </ItemLista>
            );
          })}
          </AnimatePresence>
          </TrocaSuave>
        </section>
      )}

      <Dialog open={formOpen} onOpenChange={(open) => { if (!saving) setFormOpen(open); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl lg:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Editar ${editing.nome}` : 'Convidar pessoa'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Ajuste os dados da pessoa, as áreas do sistema e as obras que ela pode acessar.' : 'A pessoa receberá um convite para acessar a empresa. Depois do convite, você poderá ajustar as permissões por área.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveMember} className="space-y-5">
            {/* XG60 — no computador: dados à esquerda, acessos à direita. */}
            <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-8 lg:space-y-0">
            <div className="space-y-5" data-testid="xgestao-membro-coluna-dados">
            {editing && (
              <div className="grid gap-4 sm:grid-cols-2" data-testid="xgestao-membro-dados">
                <div className="space-y-1.5">
                  <Label htmlFor="member-edit-name">Nome</Label>
                  <Input id="member-edit-name" value={form.nome} onChange={(event) => setForm((current) => ({ ...current, nome: event.target.value }))} autoComplete="name" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="member-edit-email">E-mail</Label>
                  <Input
                    id="member-edit-email"
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                    disabled={!isPending(editing.status)}
                    autoComplete="email"
                  />
                  <p className="text-xs text-muted-foreground">
                    {isPending(editing.status)
                      ? 'Trocar o e-mail envia um convite novo para o endereço certo.'
                      : 'É o login da pessoa: só ela pode trocar, no perfil dela.'}
                  </p>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="member-edit-telefone">Celular com WhatsApp <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                  <Input id="member-edit-telefone" type="tel" inputMode="tel" placeholder="(11) 98765-4321" value={form.telefone} onChange={(event) => setForm((current) => ({ ...current, telefone: event.target.value }))} autoComplete="tel" />
                </div>
              </div>
            )}
            {!editing && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="member-name">Nome</Label>
                  <Input id="member-name" value={form.nome} onChange={(event) => setForm((current) => ({ ...current, nome: event.target.value }))} autoComplete="name" required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="member-email">E-mail</Label>
                  <Input id="member-email" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} autoComplete="email" required />
                  <p className="text-xs text-muted-foreground">É o login da pessoa no sistema.</p>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="member-telefone">
                    Celular com WhatsApp <span className="font-normal text-muted-foreground">(opcional)</span>
                  </Label>
                  <Input
                    id="member-telefone"
                    type="tel"
                    inputMode="tel"
                    placeholder="(11) 98765-4321"
                    value={form.telefone}
                    onChange={(event) => setForm((current) => ({ ...current, telefone: event.target.value }))}
                    autoComplete="tel"
                    data-testid="xgestao-convite-telefone"
                  />
                  <p className="text-xs text-muted-foreground">Depois de enviar, você também pode mandar o convite pelo WhatsApp.</p>
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="member-role">Papel</Label>
              <select
                id="member-role"
                value={form.papel}
                onChange={(event) => setForm((current) => ({ ...current, papel: event.target.value as Papel }))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="gestor">Gestor</option>
                <option value="colaborador">Colaborador</option>
              </select>
              <p className="text-xs text-muted-foreground">
                {form.papel === 'gestor' ? 'Gestor acessa e edita todas as obras da empresa.' : 'Colaborador acessa só as obras que você liberar.'}
              </p>
            </div>
            </div>
            <div className="space-y-5 lg:max-h-[62vh] lg:overflow-y-auto lg:rounded-xl lg:border lg:border-border lg:bg-muted/20 lg:p-4" data-testid="xgestao-membro-coluna-acessos">
            {editing && (
              <AreaAccessEditor
                value={form}
                onChange={(next) => setForm(next)}
              />
            )}
            {/* XG59 — gestor acessa todas as obras da empresa: não há o que escolher. */}
            {data && (form.papel === 'gestor' ? (
              <p className="rounded-lg bg-primary/5 p-3 text-sm text-muted-foreground" data-testid="xgestao-gestor-todas-obras">
                <span className="font-semibold text-foreground">Gestor acessa todas as obras</span>, inclusive as que forem criadas depois. Para liberar só algumas, escolha o papel Colaborador.
              </p>
            ) : (
              <WorkAccessEditor obras={data.obras} value={form.obras} onChange={(obras) => setForm((current) => ({ ...current, obras }))} />
            ))}
            </div>
            </div>
            {formError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-destructive/5 p-2 text-sm text-destructive" data-testid="xgestao-membro-erro">
                <span>{formError}</span>
                {jaNaEquipe && isRevoked(jaNaEquipe.status) && (
                  <Button type="button" size="sm" variant="outline" onClick={() => void reativar(jaNaEquipe.membroId, form.nome.trim() || form.email.trim())} data-testid="xgestao-membro-erro-reativar">
                    <RiRefreshLine /> Reativar
                  </Button>
                )}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Enviar convite'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConviteProntoDialog convite={convitePronto} onClose={() => setConvitePronto(null)} />

      {/* XG60 — reativar com a equipe cheia: libera a vaga ali mesmo. */}
      <Dialog open={semVaga !== null} onOpenChange={(open) => { if (!open) setSemVaga(null); }}>
        <DialogContent className="sm:max-w-lg" data-testid="xgestao-reativar-sem-vaga">
          <DialogHeader>
            <DialogTitle>Equipe completa</DialogTitle>
            <DialogDescription>
              {data ? `As ${data.usoEquipe.limite} vagas do plano estão em uso (você incluído). ` : ''}
              Para reativar {semVaga?.nome}, desative alguém abaixo ou escolha um plano com mais vagas.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-72 space-y-2 overflow-y-auto" aria-label="Pessoas que ocupam vaga">
            <AnimatePresence initial={false}>
              {data?.rows.filter((m) => !isRevoked(m.status)).map((m) => (
                <ItemLista key={m.id} id={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{m.nome}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {ROLE_LABEL[m.papel] ?? m.papel} · {isPending(m.status) ? 'convite pendente' : 'ativo'}
                    </p>
                  </div>
                  <BotaoAcao
                    tipo="desativar"
                    sempreComTexto
                    carregando={pendingAction === `${m.id}:revogar` && 'Desativando…'}
                    disabled={pendingAction !== null}
                    onClick={() => void confirmarDesativar(m)}
                    testId={`xgestao-sem-vaga-desativar-${m.id}`}
                  />
                </ItemLista>
              ))}
            </AnimatePresence>
          </ul>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button type="button" variant="ghost" asChild><a href="/xgestao/configuracoes?tab=plano">Ver planos</a></Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setSemVaga(null)}>Cancelar</Button>
              <Button
                type="button"
                disabled={!data || equipeLotada(data.usoEquipe) || pendingAction !== null}
                onClick={() => { const m = semVaga; setSemVaga(null); if (m) void reativar(m.id, m.nome); }}
                data-testid="xgestao-sem-vaga-reativar"
              >
                {data && equipeLotada(data.usoEquipe) ? 'Libere 1 vaga' : `Reativar ${semVaga?.nome.split(' ')[0] ?? ''}`}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* XG58 — confirmação própria (nada de caixa do navegador). */}
      <AlertDialog open={desativar !== null} onOpenChange={(open) => { if (!open) setDesativar(null); }}>
        <AlertDialogContent data-testid="xgestao-desativar-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Desativar o acesso de {desativar?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              A pessoa deixa de entrar no xgestão e a vaga fica livre. O que ela registrou nas obras continua guardado,
              e você pode reativar quando quiser, com as mesmas permissões.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={() => void confirmarDesativar()} data-testid="xgestao-desativar-confirmar">
              Desativar acesso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ConviteProntoDialog({ convite, onClose }: { convite: ConvitePronto | null; onClose: () => void }) {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => setCopiado(false), [convite]);
  if (!convite) return null;
  const mensagem = mensagemConviteWhatsApp({ nome: convite.nome, convidadoPor: convite.convidadoPor, url: convite.url });
  const whatsapp = linkWhatsApp(convite.telefone, mensagem);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(convite.url);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg" data-testid="xgestao-convite-pronto">
        <DialogHeader>
          <DialogTitle>{convite.canal === 'email' ? 'Convite enviado' : 'Link novo do convite'}</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {convite.canal === 'email'
              ? `Enviamos o convite para ${convite.email}. Para garantir que ${convite.nome.split(' ')[0]} veja, mande também pelo WhatsApp.`
              : `O link anterior deixou de valer. Mande este para ${convite.nome.split(' ')[0]} pelo WhatsApp.`}
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 whitespace-pre-line rounded-xl border bg-muted/40 p-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {mensagem}
        </div>
        <p className="text-xs text-muted-foreground">
          {convite.telefone
            ? `Vai abrir a conversa com ${formatarTelefoneBR(convite.telefone)}.`
            : 'Sem celular informado: o WhatsApp abre para você escolher o contato.'}
          {' '}O link é pessoal e vale para um único acesso.
        </p>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Concluir</Button>
          <Button type="button" variant="outline" onClick={() => void copiar()} data-testid="xgestao-convite-copiar">
            {copiado ? <RiCheckLine /> : <RiFileCopyLine />} {copiado ? 'Link copiado' : 'Copiar link'}
          </Button>
          <Button asChild data-testid="xgestao-convite-whatsapp">
            <a href={whatsapp} target="_blank" rel="noopener noreferrer">
              <RiWhatsappLine /> Enviar pelo WhatsApp
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
