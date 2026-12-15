'use client';

import { abrirArquivoAssinado } from '@features/xgestao/app-instalado/abrir-arquivo';
import { useState } from 'react';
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
import { Button } from '@shared/components/ui/button';
import { cn } from '@shared/lib/utils';
import type { MinhaObraDetalhe, ObraDocumento } from '../types';
import { EnviarDocumentoModal } from './EnviarDocumentoModal';
import { DocumentoPreviewModal } from './DocumentoPreviewModal';
import { StorageBar } from './StorageBar';
import { useExcluirAnexo } from '../hooks/use-obra-anexos';
import { useToast } from '@shared/hooks/use-toast';
import type { ComponentType } from 'react';
import { IconAutorenew, IconMoreVert, IconDownload, IconDelete, IconUploadFile, IconWarning, IconAdd, IconFolderOpen, IconDescription, IconEngineering, IconAnalytics, IconFactCheck, IconDomain, IconTaskAlt, IconOpenInNew, IconVisibility, IconLink } from '@shared/components/icons';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

// ─── Config ───────────────────────────────────────────────────────────────────

const CATEGORIA_CONFIG: Record<
  ObraDocumento['categoria'],
  { label: string; Icon: ComponentType<{ className?: string }>; iconeBg: string }
> = {
  contrato:  { label: 'Contratos',         Icon: IconDescription,  iconeBg: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' },
  art_rrt:   { label: 'ART / RRT',         Icon: IconEngineering,  iconeBg: 'bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' },
  planta:    { label: 'Plantas e Projetos', Icon: IconAnalytics,   iconeBg: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' },
  relatorio: { label: 'Relatórios',        Icon: IconTaskAlt,      iconeBg: 'bg-success/20 text-success dark:bg-success/10' },
  alvara:    { label: 'Alvarás',           Icon: IconDomain,       iconeBg: 'bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400' },
  laudo:     { label: 'Laudos Técnicos',   Icon: IconFactCheck,    iconeBg: 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400' },
  foto:      { label: 'Fotos',             Icon: IconFolderOpen,   iconeBg: 'bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400' },
  outros:    { label: 'Outros',            Icon: IconDescription,  iconeBg: 'bg-gray-100 text-gray-600 dark:bg-muted dark:text-muted-foreground' },
};

const CATEGORIAS_ORDEM: ObraDocumento['categoria'][] = [
  'contrato', 'art_rrt', 'planta', 'relatorio', 'alvara', 'laudo', 'foto', 'outros',
];

const STATUS_BADGE: Record<NonNullable<ObraDocumento['status']>, { label: string; classes: string }> = {
  assinado: { label: 'Assinado', classes: 'text-success bg-success/10 dark:bg-success/20' },
  valido:   { label: 'Válido',   classes: 'text-success bg-success/10 dark:bg-success/20' },
  vencendo: { label: 'Vencendo', classes: 'text-amber-600 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400' },
  novo:     { label: 'Novo',     classes: 'text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400' },
};

// ─── URL assinada ────────────────────────────────────────────────────────────

/**
 * E2E-08 — a URL que vem no detalhe da obra é assinada por 15 min
 * (`createSignedReadUrl`, padrão de `shared/lib/storage/r2.ts`). Com a aba
 * aberta mais que isso, "Abrir" e "Baixar" davam erro do bucket. Assina de
 * novo no clique, como o comprovante do `FinanceiroTab`. Se a assinatura falhar
 * (marketplace, arquivo de outro dono), cai na URL que já veio no detalhe.
 */
export async function assinarDocumento(doc: ObraDocumento): Promise<string | null> {
  if (doc.isLink || !doc.fileId) return doc.url ?? null;
  try {
    const response = await fetchSeguro(`/api/uploads/sign?id=${encodeURIComponent(doc.fileId)}`, {
      credentials: 'include',
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok && typeof body?.url === 'string') return body.url as string;
  } catch {
    // segue para a URL do detalhe
  }
  return doc.url ?? null;
}

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * XG10 — 'editar' e 'renovar' saíram: mexiam em `status`/`venceEmDias`, campos
 * que a tabela `obra_anexos` não tem. A UI prometia uma gestão de validade que
 * não existia no banco; o que persiste é enviar, abrir e excluir.
 */
type ModalType = 'enviar' | 'abrir' | 'excluir' | null;

interface ModalState {
  type: ModalType;
  doc: ObraDocumento | null;
  categoriaParaEnvio?: ObraDocumento['categoria'];
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface DocumentosSectionProps {
  obra: MinhaObraDetalhe;
  readOnly?: boolean;
}

// ─── Sub-component: DocumentoRow ──────────────────────────────────────────────

interface DocumentoRowProps {
  doc: ObraDocumento;
  obraFinalizada: boolean;
  onAcao: (type: ModalType, doc: ObraDocumento) => void;
  onBaixar: (doc: ObraDocumento) => void;
}

function DocumentoRow({ doc, obraFinalizada, onAcao, onBaixar }: DocumentoRowProps) {
  const cfg = CATEGORIA_CONFIG[doc.categoria];
  const isVencendo = doc.status === 'vencendo';

  return (
    <div
      className={cn(
        'flex items-center gap-3 p-3 rounded-xl border transition-colors group',
        isVencendo
          ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800 border-l-4 border-l-amber-500'
          : 'bg-gray-50 dark:bg-muted border-gray-100 dark:border-border hover:bg-gray-100 dark:hover:bg-muted'
      )}
    >
      {/* Icon */}
      <div className={cn('p-2 rounded-lg flex-shrink-0', cfg.iconeBg)}>
        <cfg.Icon className="text-[20px]" />
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-gray-900 dark:text-foreground truncate in-data-[app=xgestao]:max-sm:line-clamp-3 in-data-[app=xgestao]:max-sm:whitespace-normal">{doc.nome}</p>
        {doc.observacoes && (
          <p className="text-xs text-gray-500 truncate dark:text-muted-foreground">{doc.observacoes}</p>
        )}
        <p className={cn('text-xs mt-0.5', isVencendo ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-gray-400 dark:text-muted-foreground')}>
          {doc.tamanho ? `${doc.tamanho} · ` : ''}{doc.data}
          {doc.venceEmDias && ` · vence em ${doc.venceEmDias} dias`}
        </p>
      </div>

      {/* Status badge + actions */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {doc.status && !isVencendo && (
          <span className={cn('text-[10px] font-bold px-2 py-1 rounded-full', STATUS_BADGE[doc.status].classes)}>
            {STATUS_BADGE[doc.status].label}
          </span>
        )}

        {doc.isLink && (
          <span
            className="text-[10px] font-bold px-2 py-1 rounded-full bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 flex items-center gap-1 in-data-[app=xgestao]:max-sm:hidden"
            title="Link externo"
          >
            <IconLink className="text-[12px]" />
            Link
          </span>
        )}

        {/* XG10 — abrir o documento. O botão era `window.open('#')`: um stub
            que nunca abriu nada, enquanto a URL assinada já vinha do servidor
            e era descartada. Link externo vai direto para a origem. */}
        {doc.isLink ? (
          <a
            href={doc.url ?? '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 rounded-lg text-gray-400 hover:text-primary hover:bg-gray-200 dark:hover:bg-white/10 transition-all dark:text-muted-foreground"
            aria-label={`Abrir ${doc.nome} em nova aba`}
            data-testid={`abrir-link-${doc.id}`}
          >
            <IconOpenInNew className="text-[18px]" />
          </a>
        ) : (
          <button
            type="button"
            onClick={() => onAcao('abrir', doc)}
            className="p-1.5 rounded-lg text-gray-400 hover:text-primary hover:bg-gray-200 dark:hover:bg-white/10 transition-all dark:text-muted-foreground"
            aria-label={`Abrir ${doc.nome}`}
            data-testid={`abrir-doc-${doc.id}`}
          >
            <IconVisibility className="text-[18px]" />
          </button>
        )}

        {/* ⋮ menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-slate-300 hover:bg-gray-200 dark:hover:bg-white/10 transition-all cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100 dark:text-muted-foreground"
              aria-label="Ações do documento"
            >
              <IconMoreVert className="text-[18px]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {doc.url && !doc.isLink && (
              <DropdownMenuItem onClick={() => onBaixar(doc)} className="gap-2 cursor-pointer">
                <IconDownload className="text-[16px]" />
                Baixar
              </DropdownMenuItem>
            )}

            {!obraFinalizada && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onAcao('excluir', doc)}
                  className="gap-2 cursor-pointer text-red-600 focus:text-red-600 dark:text-red-300 dark:focus:text-red-300"
                >
                  <IconDelete className="text-[16px]" />
                  Excluir
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function DocumentosSection({ obra, readOnly = false }: DocumentosSectionProps) {
  // XG10 — a lista vem do servidor. Antes era `useState(obra.documentos)`, e
  // enviar/excluir mexiam só no estado do React: sumia no refresh.
  const documentos = obra.documentos;
  const [modalState, setModalState] = useState<ModalState>({ type: null, doc: null });
  const [preview, setPreview] = useState<ObraDocumento | null>(null);
  const { toast } = useToast();
  const excluirAnexo = useExcluirAnexo(obra.id);

  const obraFinalizada = obra.status === 'finalizada' || readOnly;

  // ── Handlers ──────────────────────────────────────────────────────────────

  const abrirModal = (type: ModalType, doc: ObraDocumento | null, categoria?: ObraDocumento['categoria']) => {
    if (type === 'abrir') {
      // E2E-08 — o preview abre já com uma URL recém-assinada.
      if (doc && doc.fileId) {
        void assinarDocumento(doc).then((url) => setPreview({ ...doc, url: url ?? undefined }));
      } else {
        setPreview(doc);
      }
      return;
    }
    setModalState({ type, doc, categoriaParaEnvio: categoria });
  };

  const fecharModal = () => setModalState({ type: null, doc: null });

  // E2E-08 — "Baixar" assina no clique; a URL do detalhe pode ter expirado.
  const baixar = async (doc: ObraDocumento) => {
    const abriu = await abrirArquivoAssinado(() => assinarDocumento(doc));
    if (!abriu) {
      toast({
        title: 'Não foi possível baixar o documento',
        description: 'Tente novamente em instantes.',
        variant: 'destructive',
      });
    }
  };

  const handleExcluir = async () => {
    if (!modalState.doc) return;
    const alvo = modalState.doc;
    fecharModal();
    try {
      await excluirAnexo.mutateAsync(alvo.id);
      toast({ title: 'Documento excluído' });
    } catch (error) {
      toast({
        title: 'Não foi possível excluir',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  // ── Grouped data ──────────────────────────────────────────────────────────

  const docsVencendo = documentos.filter((d) => d.status === 'vencendo');
  const gruposPorCategoria = CATEGORIAS_ORDEM.map((cat) => ({
    categoria: cat,
    docs: documentos.filter((d) => d.categoria === cat),
  })).filter((g) => g.docs.length > 0);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      className="bg-white dark:bg-card p-6 rounded-2xl border border-gray-100 dark:border-border shadow-sm"
      data-tour="aba-documentos"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 mb-6">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-foreground">Documentos da Obra</h3>
          <p className="text-sm text-gray-500 mt-0.5 dark:text-muted-foreground">
            {documentos.length} documento{documentos.length !== 1 ? 's' : ''} · {gruposPorCategoria.length} categori{gruposPorCategoria.length !== 1 ? 'as' : 'a'}
          </p>
        </div>
        {!obraFinalizada && (
          <Button
            size="sm"
            onClick={() => abrirModal('enviar', null)}
            className="gap-2 w-fit"
          >
            <IconUploadFile className="text-sm" />
            Enviar Documento
          </Button>
        )}
      </div>

      {/* XG10 — consumo do armazenamento da obra (200 MB). */}
      <StorageBar obraId={obra.id} />

      {/* Alerta de vencimento */}
      {docsVencendo.length > 0 && (
        <div className="mb-5 flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-xl">
          <IconWarning className="text-amber-500 text-xl flex-shrink-0 mt-0.5 dark:text-amber-400" />
          <div>
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              {docsVencendo.length} documento{docsVencendo.length !== 1 ? 's' : ''} com validade próxima do vencimento
            </p>
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
              {docsVencendo.map((d) => d.nome).join(' · ')}
            </p>
          </div>
        </div>
      )}

      {/* Empty state */}
      {documentos.length === 0 && (
        <div className="text-center py-16">
          <IconFolderOpen className="text-gray-300 dark:text-gray-600 text-6xl mb-3 block in-data-[app=xgestao]:mx-auto" />
          <p className="text-base font-semibold text-gray-500 dark:text-muted-foreground">
            Nenhum documento cadastrado
          </p>
          <p className="text-sm text-gray-400 mt-1 mb-6 dark:text-muted-foreground">
            Adicione contratos, projetos, ARTs e outros arquivos da obra.
          </p>
          {!obraFinalizada && (
            <Button size="sm" onClick={() => abrirModal('enviar', null)} className="gap-2">
              <IconUploadFile className="text-sm" />
              Enviar Documento
            </Button>
          )}
        </div>
      )}

      {/* Categorias */}
      {gruposPorCategoria.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {gruposPorCategoria.map(({ categoria, docs }) => {
            const cfg = CATEGORIA_CONFIG[categoria];
            return (
              <div key={categoria}>
                {/* Category header */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className={cn('p-1 rounded', cfg.iconeBg)}>
                      <cfg.Icon className="text-[16px]" />
                    </span>
                    <h4 className="text-sm font-bold text-gray-700 dark:text-slate-300">
                      {cfg.label}
                    </h4>
                    <span className="text-[10px] font-bold bg-gray-100 dark:bg-muted text-gray-500 px-1.5 py-0.5 rounded-full dark:text-muted-foreground">
                      {docs.length}
                    </span>
                  </div>
                  {!obraFinalizada && (
                    <button
                      type="button"
                      onClick={() => abrirModal('enviar', null, categoria)}
                      className="text-xs text-primary hover:text-primary/80 font-semibold flex items-center gap-0.5 cursor-pointer transition-colors"
                    >
                      <IconAdd className="text-sm" />
                      Adicionar
                    </button>
                  )}
                </div>

                {/* Documents */}
                <div className="flex flex-col gap-2">
                  {docs.map((doc) => (
                    <DocumentoRow
                      key={doc.id}
                      doc={doc}
                      obraFinalizada={obraFinalizada}
                      onAcao={(type, d) => abrirModal(type, d)}
                      onBaixar={(d) => void baixar(d)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}

      <EnviarDocumentoModal
        open={modalState.type === 'enviar'}
        onOpenChange={(v) => { if (!v) fecharModal(); }}
        categoriaInicial={modalState.categoriaParaEnvio}
        obraId={obra.id}
      />

      <DocumentoPreviewModal
        doc={preview}
        onOpenChange={(v) => { if (!v) setPreview(null); }}
        onAssinar={assinarDocumento}
      />

      {/* Excluir AlertDialog */}
      <AlertDialog
        open={modalState.type === 'excluir'}
        onOpenChange={(v) => { if (!v) fecharModal(); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir documento</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir{' '}
              <strong className="text-gray-900 dark:text-foreground">{modalState.doc?.nome}</strong>?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={fecharModal}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleExcluir}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
