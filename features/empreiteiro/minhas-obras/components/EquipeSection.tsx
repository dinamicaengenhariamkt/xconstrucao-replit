'use client';

import { useState, useMemo } from 'react';
import { cn } from '@shared/lib/utils';
import {
  useCreateMembro,
  useUpdateMembro,
  useDeleteMembro,
  isVirtualMembroId,
} from '../hooks/use-obra-operacao';
import { useToast } from '@shared/hooks/use-toast';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';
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
import { formatCurrency } from '@shared/lib/formatters';
import { corMembroLegivel } from '@shared/constants/status';
import { AdicionarMembroModal } from './AdicionarMembroModal';
import { CARTAO_HOVER } from '@features/xgestao/components/acabamento';
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/components/ui/tooltip';
import { PainelEquipeNaObra, SecaoEquipeObraXgestao } from '@features/xgestao/components/AcessosEquipeObra';
import { PermissoesMembroModal } from './PermissoesMembroModal';
import { FichaEmpresaDialog, type FichaEmpresaDados } from '@features/xgestao/fornecedores/components/FichaEmpresaDialog';
import { formatarDocumento } from '@features/xgestao/fornecedores/documento';
import { RiBriefcase4Line } from 'react-icons/ri';
import type { MembroEquipe, MinhaObraDetalhe } from '../types';
import { IconMoreVert, IconEdit, IconKey, IconPersonRemove, IconEngineering, IconCall, IconMail, IconGroup, IconPersonAdd, IconPersonOff, IconPersonCheck, IconPayments, IconAttachMoney, IconDescription } from '@shared/components/icons';

// ─── Types ────────────────────────────────────────────────────────────────────

type ModalType = 'novo' | 'editar' | 'permissoes' | 'remover' | null;

interface ModalState {
  type: ModalType;
  membro: MembroEquipe | null;
}

// ─── Theme map ────────────────────────────────────────────────────────────────

const TIPO_THEME: Record<MembroEquipe['tipo'], { bg: string; border: string; papelColor: string }> = {
  contratante: { bg: 'bg-blue-50/50 dark:bg-blue-900/10', border: 'border-blue-100 dark:border-blue-800', papelColor: 'text-blue-600 dark:text-blue-300' },
  engenheiro:  { bg: 'bg-primary/5 dark:bg-primary/10',   border: 'border-primary/20',                    papelColor: 'text-primary' },
  mestre:      { bg: 'bg-gray-50 dark:bg-muted',    border: 'border-gray-100 dark:border-border', papelColor: 'text-gray-500 dark:text-muted-foreground' },
  equipe:      { bg: 'bg-gray-50 dark:bg-muted',    border: 'border-gray-100 dark:border-border', papelColor: 'text-gray-500 dark:text-muted-foreground' },
  material:    { bg: 'bg-gray-50 dark:bg-muted',    border: 'border-gray-100 dark:border-border', papelColor: 'text-gray-500 dark:text-muted-foreground' },
};

const PERMISSAO_BADGE: Record<NonNullable<MembroEquipe['permissao']>, { label: string; className: string }> = {
  visualizar: { label: 'Visualizar', className: 'bg-gray-100 dark:bg-muted text-gray-600 dark:text-slate-300' },
  editar:     { label: 'Editar',     className: 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400' },
  admin:      { label: 'Admin',      className: 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400' },
};

// ─── MembroCard ───────────────────────────────────────────────────────────────

interface MembroCardProps {
  membro: MembroEquipe;
  obraFinalizada: boolean;
  readOnly?: boolean;
  onEditar: (m: MembroEquipe) => void;
  onPermissoes: (m: MembroEquipe) => void;
  onToggleAtivo: (m: MembroEquipe) => void;
  onRemover: (m: MembroEquipe) => void;
  /** PRD 55 — xgestão: cor do avatar um tom mais escura (iniciais legíveis). */
  corLegivel?: boolean;
  /** Ajustes 09/12 — abre a ficha da empresa do prestador. */
  onVerEmpresa?: (m: MembroEquipe) => void;
  /** XG60 — xgestão: protege o responsável, selo de fornecedor e hover. */
  xgestao?: boolean;
}

/** XG60 — entradas montadas pelo servidor (dono e contratante): não se editam pela obra. */
function ehMembroVirtual(m: MembroEquipe) {
  return m.id.startsWith('empreiteira-') || m.id.startsWith('contratante-');
}

function MembroCard({
  membro,
  obraFinalizada,
  readOnly = false,
  onEditar,
  onPermissoes,
  onToggleAtivo,
  onRemover,
  corLegivel = false,
  onVerEmpresa,
  xgestao = false,
}: MembroCardProps) {
  const theme = TIPO_THEME[membro.tipo];
  const permBadge = membro.permissao ? PERMISSAO_BADGE[membro.permissao] : null;
  const protegido = xgestao && ehMembroVirtual(membro);

  return (
    <div
      className={cn('p-5 rounded-xl border relative', theme.bg, theme.border, xgestao && CARTAO_HOVER)}
      data-testid={xgestao ? `membro-card-${membro.id}` : undefined}
    >
      {protegido && (
        <div className="absolute top-4 right-4">
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="inline-flex cursor-help items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary" data-testid="membro-responsavel">
                Responsável
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-60">
              {membro.id.startsWith('empreiteira-')
                ? 'É o titular do plano. Os dados ficam em Configurações > Minha empresa.'
                : 'É o contratante da obra. Os dados vêm do cadastro dele.'}
            </TooltipContent>
          </Tooltip>
        </div>
      )}
      {/* ⋮ Menu */}
      {!obraFinalizada && !readOnly && !protegido && (
        <div className="absolute top-4 right-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="w-7 h-7 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-muted transition-colors cursor-pointer dark:text-muted-foreground dark:hover:text-slate-300"
                aria-label="Ações"
              >
                <IconMoreVert className="text-base" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => onEditar(membro)}>
                <IconEdit className="text-sm mr-2" />
                Editar
              </DropdownMenuItem>

              {membro.tipo === 'engenheiro' && (
                <DropdownMenuItem onClick={() => onPermissoes(membro)}>
                  <IconKey className="text-sm mr-2" />
                  Permissões
                </DropdownMenuItem>
              )}

              {(membro.tipo === 'mestre' || membro.tipo === 'equipe' || membro.tipo === 'material') && (
                <DropdownMenuItem onClick={() => onToggleAtivo(membro)}>
                  {membro.ativo ? (
                    <IconPersonOff className="text-sm mr-2" />
                  ) : (
                    <IconPersonCheck className="text-sm mr-2" />
                  )}
                  {membro.ativo ? 'Desativar' : 'Ativar'}
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onRemover(membro)}
                className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400"
              >
                <IconPersonRemove className="text-sm mr-2" />
                Remover
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* Avatar + Info */}
      <div className="flex items-center gap-4 mb-3 pr-8">
        <div aria-hidden="true" className={cn('w-12 h-12 rounded-full flex items-center justify-center text-white text-lg font-bold flex-shrink-0', corLegivel ? corMembroLegivel(membro.cor) : membro.cor)}>
          {membro.iniciais}
        </div>
        <div className="flex-1 min-w-0">
          <p className={cn('text-xs font-medium uppercase tracking-wider', theme.papelColor)}>
            {membro.papel}
            {xgestao && membro.fornecedorCatalogoId && (
              <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold normal-case tracking-normal text-violet-700 dark:bg-violet-900/30 dark:text-violet-300" data-testid="membro-selo-fornecedor">
                Fornecedor
              </span>
            )}
          </p>
          <p className="text-sm font-bold text-gray-900 dark:text-foreground truncate">{membro.nome}</p>
        </div>
      </div>

      {/* Status badges */}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {membro.ativo ? (
          <span className="text-[10px] font-bold text-success bg-success/10 px-2 py-0.5 rounded flex items-center gap-1">
            <span className="w-1.5 h-1.5 bg-success rounded-full animate-pulse" />
            Ativo
          </span>
        ) : (
          <span className="text-[10px] font-bold text-gray-400 bg-gray-100 dark:bg-muted px-2 py-0.5 rounded flex items-center gap-1 dark:text-muted-foreground">
            <span className="w-1.5 h-1.5 bg-gray-400 rounded-full" />
            Inativo
          </span>
        )}

        {membro.tipo === 'engenheiro' && permBadge && (
          <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded', permBadge.className)}>
            {permBadge.label}
          </span>
        )}
      </div>

      {/* Contact info */}
      <div className="space-y-1.5 text-xs text-gray-600 dark:text-slate-300">
        {/* Ajustes 09/12 — empresa do prestador; toque abre a ficha. */}
        {(membro.empresa || membro.documento) && (
          <button
            type="button"
            onClick={() => onVerEmpresa?.(membro)}
            className="flex w-full min-w-0 items-center gap-2 text-left font-semibold text-primary hover:underline"
            data-testid="membro-empresa"
          >
            <RiBriefcase4Line className="shrink-0 text-sm" aria-hidden />
            <span className="truncate">
              {membro.empresa || (membro.documento ? formatarDocumento(membro.documento) : '')}
            </span>
          </button>
        )}
        {membro.registro && (
          <div className="flex items-center gap-2">
            <IconEngineering className="text-gray-400 text-sm dark:text-muted-foreground" />
            {membro.registro}
          </div>
        )}
        {membro.telefone && (
          <div className="flex items-center gap-2">
            <IconCall className="text-gray-400 text-sm dark:text-muted-foreground" />
            {membro.telefone}
          </div>
        )}
        {membro.email && (
          <div className="flex items-center gap-2">
            <IconMail className="text-gray-400 text-sm dark:text-muted-foreground" />
            <span className="truncate">{membro.email}</span>
          </div>
        )}
        {membro.membros && (
          <div className="flex items-center gap-2">
            <IconGroup className="text-gray-400 text-sm dark:text-muted-foreground" />
            <span className="truncate">{membro.membros}</span>
          </div>
        )}
        {/* XG22 — acordo com o prestador: PIX, valor e contrato. */}
        {membro.pixChave && (
          <div className="flex items-center gap-2" data-testid="membro-pix">
            <IconPayments className="text-gray-400 text-sm dark:text-muted-foreground" />
            <span className="truncate">{membro.pixChave}</span>
          </div>
        )}
        {membro.valorContrato != null && (
          <div className="flex items-center gap-2" data-testid="membro-valor-contrato">
            <IconAttachMoney className="text-gray-400 text-sm dark:text-muted-foreground" />
            <span className="font-semibold text-gray-700 dark:text-slate-300">
              {formatCurrency(membro.valorContrato)}
            </span>
          </div>
        )}
        {membro.contratoUrl && (
          <div className="flex items-center gap-2">
            <IconDescription className="text-gray-400 text-sm dark:text-muted-foreground" />
            <a
              href={membro.contratoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-primary hover:underline"
              data-testid="membro-contrato-link"
            >
              {membro.contratoNome ?? 'Ver contrato'}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── EquipeSection ────────────────────────────────────────────────────────────

interface EquipeSectionProps {
  obra: MinhaObraDetalhe;
  readOnly?: boolean;
}

/**
 * XG14 — a prop `xgestaoReadOnly` saiu. Ela guardava um aviso de "Gestão de
 * equipe em breve" que nenhum chamador conseguia acionar (default `false`, e
 * ninguém a passava), e que contradizia a XG10: a equipe é editável em obra
 * própria desde então.
 */
export function EquipeSection({ obra, readOnly = false }: EquipeSectionProps) {
  const membros = obra.equipe;
  const [modal, setModal] = useState<ModalState>({ type: null, membro: null });
  const [fichaEmpresa, setFichaEmpresa] = useState<FichaEmpresaDados | null>(null);
  const verEmpresa = (m: MembroEquipe) => setFichaEmpresa({
    nome: m.nome,
    empresa: m.empresa,
    documento: m.documento,
    servico: m.servico ?? (m.papel && m.papel !== '—' ? m.papel : null),
    telefone: m.telefone,
    email: m.email,
    registro: m.registro,
    observacao: m.observacaoFornecedor,
    doCadastro: Boolean(m.fornecedorCatalogoId),
  });

  const createMut = useCreateMembro(obra.id);
  const updateMut = useUpdateMembro(obra.id);
  const deleteMut = useDeleteMembro(obra.id);
  const { toast } = useToast();

  const obraFinalizada = obra.status === 'finalizada';
  // EMP-06 — mesma regra de `canAccessObraContrato` no servidor.
  const permissoes = obra.permissoesXgestao;
  const mostrarContrato = !permissoes || (
    (permissoes.areasPermitidas == null || permissoes.areasPermitidas.includes('financeiro')) &&
    permissoes.categoriasFinanceiroPermitidas == null
  );

  // ─── Stats ──────────────────────────────────────────────────────────────────

  const stats = useMemo(() => ({
    total: membros.length,
    ativos: membros.filter((m) => m.ativo === true).length,
    engenheiros: membros.filter((m) => m.tipo === 'engenheiro').length,
  }), [membros]);

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const openModal = (type: ModalType, membro: MembroEquipe | null = null) => {
    // Membros virtuais (contratante derivado / empreiteira responsável) não
    // existem no DB — bloqueia ações de edição/remoção com aviso amigável.
    if (membro && isVirtualMembroId(membro.id) && type !== null) {
      toast({
        variant: 'info',
        title: 'Membro não editável',
        description: 'Esse contato vem do cadastro da obra e não pode ser alterado aqui.',
      });
      return;
    }
    setModal({ type, membro });
  };
  const closeModal = () => setModal({ type: null, membro: null });

  const handleSalvar = (data: Omit<MembroEquipe, 'id' | 'ativo' | 'permissao'>) => {
    if (obra.isObraPropria) {
      if (modal.type === 'novo') return createMut.mutateAsync({ ...data, ativo: true });
      if (modal.type === 'editar' && modal.membro) return updateMut.mutateAsync({ id: modal.membro.id, patch: data });
      return;
    }
    if (modal.type === 'novo') {
      createMut.mutate({ ...data, ativo: true });
    } else if (modal.type === 'editar' && modal.membro) {
      updateMut.mutate({ id: modal.membro.id, patch: data });
    }
  };

  const handlePermissoes = (permissao: NonNullable<MembroEquipe['permissao']>) => {
    if (!modal.membro) return;
    updateMut.mutate({ id: modal.membro.id, patch: { permissao } });
  };

  const handleToggleAtivo = (membro: MembroEquipe) => {
    if (isVirtualMembroId(membro.id)) return;
    updateMut.mutate({ id: membro.id, patch: { ativo: !membro.ativo } });
  };

  const handleRemover = () => {
    if (!modal.membro) return;
    deleteMut.mutate(modal.membro.id);
    closeModal();
  };

  // XG59 — contatos e fornecedores da obra (a mesma grade nas duas versões da seção).
  const gradeContatos = (
    <>
        {/* Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {membros.map((membro) => (
            <MembroCard
              key={membro.id}
              membro={membro}
              obraFinalizada={obraFinalizada}
              readOnly={readOnly}
              onEditar={(m) => openModal('editar', m)}
              onPermissoes={(m) => openModal('permissoes', m)}
              onToggleAtivo={handleToggleAtivo}
              onRemover={(m) => openModal('remover', m)}
              corLegivel={Boolean(obra.isObraPropria)}
              xgestao={Boolean(obra.isObraPropria)}
              onVerEmpresa={verEmpresa}
            />
          ))}

          {/* Add member dashed card */}
          {!obraFinalizada && !readOnly && (
            <button
              type="button"
              onClick={() => openModal('novo')}
              className="p-5 border-2 border-dashed border-gray-200 dark:border-border rounded-xl hover:border-primary/40 hover:bg-primary/5 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer min-h-[120px]"
            >
              <div className="w-12 h-12 bg-gray-100 dark:bg-muted rounded-full flex items-center justify-center">
                <IconPersonAdd className="text-gray-400 text-2xl dark:text-muted-foreground" />
              </div>
              <span className="text-sm font-semibold text-gray-500 dark:text-muted-foreground">Adicionar Membro</span>
            </button>
          )}
        </div>

        {/* Empty state */}
        {membros.length === 0 && (
          <div className="text-center py-16">
            <IconGroup className="text-4xl text-gray-300 dark:text-gray-700" />
            <p className="text-sm font-medium text-gray-400 mt-2 dark:text-muted-foreground">Nenhum membro na equipe</p>
            {!obraFinalizada && !readOnly && (
              <button
                type="button"
                onClick={() => openModal('novo')}
                className="mt-4 px-4 py-2 bg-primary text-white dark:text-primary-foreground text-xs font-bold rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
              >
                Adicionar primeiro membro
              </button>
            )}
          </div>
        )}
    </>
  );

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      {obra.isObraPropria ? (
        <SecaoEquipeObraXgestao
          obraId={obra.id}
          readOnly={readOnly || obraFinalizada}
          podeAdicionar={!readOnly && !obraFinalizada}
          onAdicionar={() => openModal('novo')}
          totalContatos={stats.total}
          ativosContatos={stats.ativos}
          contatos={gradeContatos}
        />
      ) : (
        <div
          className="bg-white dark:bg-card p-8 in-data-[app=xgestao]:max-sm:p-5 rounded-2xl border border-gray-100 dark:border-border shadow-sm"
          data-tour="equipe-obra"
        >
          {/* Header */}
          <div className="flex justify-between items-start mb-6 gap-4 in-data-[app=xgestao]:max-sm:flex-wrap">
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-foreground">Equipe e Colaboradores</h3>
              <p className="text-sm text-gray-500 dark:text-muted-foreground">
                {obra.isObraPropria ? 'Contatos e fornecedores da obra. A equipe da empresa com login fica logo abaixo.' : 'Membros envolvidos no projeto'}
              </p>

              {/* Stats chips */}
              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <span className="text-xs font-semibold bg-gray-100 dark:bg-muted text-gray-600 dark:text-slate-300 px-2.5 py-1 rounded-full">
                  Total: {stats.total}
                </span>
                <span className="text-xs font-semibold bg-success/10 text-success px-2.5 py-1 rounded-full">
                  Ativos: {stats.ativos}
                </span>
                <span className="text-xs font-semibold bg-primary/10 text-primary px-2.5 py-1 rounded-full">
                  Engenheiros: {stats.engenheiros}
                </span>
              </div>
            </div>

            {!readOnly && <button
              type="button"
              disabled={obraFinalizada}
              onClick={() => openModal('novo')}
              className="px-4 py-2 bg-primary text-white dark:text-primary-foreground text-xs font-bold rounded-lg hover:bg-primary/90 transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
            >
              <IconPersonAdd className="text-sm" />
              Adicionar Membro
            </button>}
          </div>

          {gradeContatos}
        </div>
      )}

      {/* ─── Modals ─────────────────────────────────────────────────────────── */}

      <AdicionarMembroModal
        moedaXgestao={obra.isObraPropria}
        open={modal.type === 'novo' || modal.type === 'editar'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
        membro={modal.type === 'editar' ? modal.membro : null}
        obraId={obra.id}
        mostrarContrato={mostrarContrato}
        cadastroFornecedores={obra.isObraPropria}
        painelEquipe={obra.isObraPropria ? <PainelEquipeNaObra obraId={obra.id} readOnly={readOnly || obraFinalizada} /> : undefined}
        onSalvar={handleSalvar}
      />

      <FichaEmpresaDialog dados={fichaEmpresa} onClose={() => setFichaEmpresa(null)} />

      <PermissoesMembroModal
        open={modal.type === 'permissoes'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
        membro={modal.membro}
        onSalvar={handlePermissoes}
      />

      <AlertDialog open={modal.type === 'remover'} onOpenChange={(open) => { if (!open) closeModal(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover membro da equipe?</AlertDialogTitle>
            <AlertDialogDescription>
              {modal.membro
                ? `"${modal.membro.nome}" será removido da equipe desta obra. Esta ação não pode ser desfeita.`
                : 'Esta ação não pode ser desfeita.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={closeModal}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRemover}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
