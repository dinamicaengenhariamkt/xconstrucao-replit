'use client';

import { useState, useCallback, useRef } from 'react';
import { cn } from '@shared/lib/utils';
import {
  useCreateChecklist,
  useUpdateChecklist,
  useDeleteChecklist,
  useToggleChecklistItem,
} from '../hooks/use-obra-operacao';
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
import { ChecklistFormModal } from './ChecklistFormModal';
import { AssinarChecklistModal } from './AssinarChecklistModal';
import { VerRegistroModal } from './VerRegistroModal';
import type { MinhaObraChecklist, MinhaObraDetalhe } from '../types';
import {
  IconWarning,
  IconMoreVert,
  IconVisibility,
  IconEdit,
  IconContentCopy,
  IconDelete,
  IconDraw,
  IconCheckCircle,
  IconAdd,
  IconFactCheck,
  IconAutorenew,
  IconUndo,
} from '@shared/components/icons';
import { rotuloRecorrencia } from '../lib/checklist-periodo';
import { formatarMomentoChecklist, preposicaoMomento } from '../lib/checklist-momento';
import {
  CHECKLIST_CONFIG,
  TIPO_ICON,
  STATUS_BADGE,
  calcularStatus,
  calcularProgresso,
  horaAtual,
  dataHoraAtual,
  type ChecklistModalType as ModalType,
  type ChecklistModalState as ModalState,
} from './checklists/checklists-helpers';
import { useEdicaoSegura } from '@features/xgestao/sincronia/use-edicao-segura';

// ─── ChecklistCard ────────────────────────────────────────────────────────────

interface ChecklistCardProps {
  readOnly?: boolean;
  checklist: MinhaObraChecklist;
  obraFinalizada: boolean;
  /** Itens com PATCH em voo — feedback visual do toggle otimista. */
  itensEmVoo: ReadonlySet<string>;
  onToggleItem: (checklistId: string, itemId: string, concluida: boolean) => void;
  onFinalizar: (c: MinhaObraChecklist) => void;
  onAssinar: (c: MinhaObraChecklist) => void;
  onVerRegistro: (c: MinhaObraChecklist) => void;
  onEditar: (c: MinhaObraChecklist) => void;
  onDuplicar: (c: MinhaObraChecklist) => void;
  onReabrir: (c: MinhaObraChecklist) => void;
  onExcluir: (c: MinhaObraChecklist) => void;
}

function ChecklistCard({
  readOnly = false,
  checklist,
  obraFinalizada,
  itensEmVoo,
  onToggleItem,
  onFinalizar,
  onAssinar,
  onVerRegistro,
  onEditar,
  onDuplicar,
  onReabrir,
  onExcluir,
}: ChecklistCardProps) {
  const [avisoAssinar, setAvisoAssinar] = useState(false);
  const config = CHECKLIST_CONFIG[checklist.tipo];
  const badge = STATUS_BADGE[checklist.status];
  const isCompleto = checklist.status === 'completo';
  // XG21 — o servidor já projeta o período corrente, então um checklist
  // recorrente nunca chega aqui "completo de ontem".
  const eRecorrente = (checklist.recorrencia ?? 'nenhuma') !== 'nenhuma';
  /*
   * Um recorrente "completo" está completo NO PERÍODO — não foi assinado nem
   * finalizado, o status dele é derivado das marcações de hoje. Travar os
   * checkboxes dele impediria desmarcar o item que o usuário acabou de marcar
   * por engano, e a única saída seria esperar virar o dia. O travamento só faz
   * sentido para o não-recorrente, cujo `completo` é estado gravado — e que
   * agora tem "Reabrir checklist" como saída.
   */
  const isReadOnly = obraFinalizada || (isCompleto && !eRecorrente);
  const concluidos = checklist.itens.filter((i) => i.concluida).length;
  const total = checklist.itens.length;
  const todosMarcados = concluidos === total && total > 0;
  const pendentesCount = total - concluidos;
  const seloRecorrencia = rotuloRecorrencia(
    checklist.recorrencia ?? 'nenhuma',
    checklist.recorrenciaDiaSemana,
  );
  const rotuloPeriodo = checklist.recorrencia === 'semanal' ? 'esta semana' : 'hoje';

  const handleAssinar = () => {
    if (!todosMarcados) {
      setAvisoAssinar(true);
      setTimeout(() => setAvisoAssinar(false), 3000);
      return;
    }
    onAssinar(checklist);
  };

  const handleAcaoPrincipal = () => {
    if (checklist.tipo === 'diario') {
      if (isCompleto) {
        onVerRegistro(checklist);
      } else {
        onFinalizar(checklist);
      }
    } else if (checklist.tipo === 'etapa') {
      handleAssinar();
    } else {
      onFinalizar(checklist);
    }
  };

  return (
    <div className={cn('p-5 in-data-[app=xgestao]:max-sm:p-4 rounded-xl border group relative', config.bgWrapper, config.borderColor)}>
      {/* Aviso inline: itens pendentes ao tentar assinar */}
      {avisoAssinar && (
        <div className="absolute top-3 left-3 right-3 z-10 bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 rounded-lg px-3 py-2 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 font-medium shadow-sm">
          <IconWarning className="text-sm" />
          Conclua {pendentesCount === 1 ? 'o item pendente' : `os ${pendentesCount} itens pendentes`} antes de assinar
        </div>
      )}

      {/* Header do card */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3 in-data-[app=xgestao]:max-sm:min-w-0">
          <div className={cn('p-2 rounded-lg flex-shrink-0', config.iconBg)}>
            {(() => { const TipoIcon = TIPO_ICON[checklist.tipo]; return <TipoIcon className="" />; })()}
          </div>
          <div>
            <h4 className="text-sm font-bold text-gray-900 dark:text-foreground">{checklist.nome}</h4>
            <p className="text-xs text-gray-500 dark:text-muted-foreground">{checklist.descricao}</p>
            {/*
              XG21 — o selo avisa que o card zera sozinho. Sem ele, ver os
              tiques sumirem de um dia para o outro parece perda de dado.
            */}
            {seloRecorrencia && (
              <span
                className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-gray-500 dark:text-muted-foreground"
                data-testid={`checklist-recorrencia-${checklist.id}`}
              >
                <IconAutorenew className="text-xs" />
                {seloRecorrencia}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0 ml-2">
          {checklist.tipo === 'etapa' && !isCompleto ? (
            <span className={cn('text-[10px] font-bold px-2 py-1 rounded', badge.classes)}>
              {calcularProgresso(checklist.itens)}%
            </span>
          ) : (
            <span className={cn('text-[10px] font-bold px-2 py-1 rounded', badge.classes)}>
              {badge.label}
            </span>
          )}

          {/* Menu ⋮ */}
          {!readOnly && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="p-1 text-gray-400 hover:text-gray-600 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer rounded dark:text-muted-foreground dark:hover:text-slate-300"
                aria-label="Opções do checklist"
              >
                <IconMoreVert className="text-base" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {isCompleto ? (
                <DropdownMenuItem onClick={() => onVerRegistro(checklist)} className="cursor-pointer">
                  <IconVisibility className="text-sm mr-2 text-gray-500 dark:text-muted-foreground" />
                  Ver registro
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onClick={() => onEditar(checklist)}
                  className="cursor-pointer"
                  disabled={obraFinalizada}
                >
                  <IconEdit className="text-sm mr-2 text-gray-500 dark:text-muted-foreground" />
                  Editar checklist
                </DropdownMenuItem>
              )}
              {/*
                Assinar não pode ser um caminho sem volta: assinado com o nome
                errado, a única saída era excluir o checklist inteiro. Reabrir
                destrava o card e apaga a assinatura, mas mantém os tiques — a
                correção é da assinatura, não da inspeção.
              */}
              {isCompleto && (
                <DropdownMenuItem
                  onClick={() => onReabrir(checklist)}
                  className="cursor-pointer"
                  disabled={obraFinalizada}
                  data-testid={`checklist-reabrir-${checklist.id}`}
                >
                  <IconUndo className="text-sm mr-2 text-gray-500 dark:text-muted-foreground" />
                  Reabrir checklist
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => onDuplicar(checklist)} className="cursor-pointer">
                <IconContentCopy className="text-sm mr-2 text-gray-500 dark:text-muted-foreground" />
                Duplicar
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onExcluir(checklist)}
                className="cursor-pointer text-red-600 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-900/20 dark:text-red-300 dark:focus:text-red-300"
                disabled={obraFinalizada}
              >
                <IconDelete className="text-sm mr-2" />
                Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
      </div>

      {/* Barra de progresso (tipo etapa) */}
      {checklist.tipo === 'etapa' && total > 0 && (
        <div className="mb-3 flex items-center gap-2">
          <div className="flex-1 h-1.5 bg-purple-200 dark:bg-purple-800/50 rounded-full overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                isCompleto ? 'bg-success' : 'bg-purple-600'
              )}
              style={{ width: `${calcularProgresso(checklist.itens)}%` }}
            />
          </div>
        </div>
      )}

      {/* Lista de itens */}
      <div className="space-y-1.5 mb-4">
        {checklist.itens.map((item) => (
          <label
            key={item.id}
            className={cn(
              'flex items-center gap-3 p-2 rounded-lg transition-colors',
              item.concluida ? config.itemCheckedBg : config.itemHoverBg,
              isReadOnly ? 'cursor-default' : 'cursor-pointer',
              // Sinal discreto de que o item está sendo salvo. Não usamos
              // `disabled`: o tique já apareceu (otimista) e travar o input
              // tiraria o foco do teclado sem nada a ganhar.
              itensEmVoo.has(item.id) && 'opacity-70'
            )}
            data-testid={`checklist-item-${item.id}`}
          >
            <input
              type="checkbox"
              checked={item.concluida}
              disabled={isReadOnly}
              onChange={() => !isReadOnly && onToggleItem(checklist.id, item.id, !item.concluida)}
              className={cn('w-4 h-4 rounded flex-shrink-0', config.checkboxAccent)}
              data-testid={`checklist-check-${item.id}`}
            />
            <span
              className={cn(
                'text-xs',
                item.concluida
                  ? 'line-through text-gray-400 dark:text-muted-foreground'
                  : 'text-gray-700 dark:text-slate-300'
              )}
            >
              {item.titulo}
            </span>
          </label>
        ))}
      </div>

      {/* Footer */}
      <div className={cn('flex items-center justify-between pt-4 border-t in-data-[app=xgestao]:max-sm:flex-wrap in-data-[app=xgestao]:max-sm:gap-2', config.footerBorder)}>
        {isCompleto && checklist.assinadoPor ? (
          <span className="text-xs text-success font-medium flex items-center gap-1">
            <IconDraw className="text-sm" />
            Assinado por {checklist.assinadoPor}
            {checklist.assinadoEm && <> {preposicaoMomento(checklist.assinadoEm)} {formatarMomentoChecklist(checklist.assinadoEm)}</>}
          </span>
        ) : isCompleto && checklist.completadoEm ? (
          <span className="text-xs text-success font-medium flex items-center gap-1">
            <IconCheckCircle className="text-sm" />
            Concluído {preposicaoMomento(checklist.completadoEm)} {formatarMomentoChecklist(checklist.completadoEm)}
          </span>
        ) : eRecorrente && concluidos === 0 ? (
          /*
            XG21 — a resposta à pergunta que o cliente faz ao abrir o app:
            "se tiver sem ticar, quer dizer que não foi feito no dia".
            Zero itens marcados num checklist que deveria ter sido refeito não
            é "0/5 itens" — é um aviso.
          */
          <span
            className="text-xs font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1"
            data-testid={`checklist-nao-feito-${checklist.id}`}
          >
            <IconWarning className="text-sm" />
            Não foi feito {rotuloPeriodo}
          </span>
        ) : (
          <span className="text-xs text-gray-500 dark:text-muted-foreground">
            {concluidos}/{total} {total === 1 ? 'item' : 'itens'}
            {eRecorrente && ` · ${rotuloPeriodo}`}
          </span>
        )}

        {!readOnly && <button
          onClick={handleAcaoPrincipal}
          disabled={isCompleto && checklist.tipo !== 'diario'}
          className={cn(
            'px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1',
            isCompleto && checklist.tipo === 'diario'
              ? 'bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-slate-300 hover:bg-gray-300 dark:hover:bg-gray-600 cursor-pointer'
              : isCompleto
                ? 'bg-gray-100 dark:bg-muted text-gray-400 cursor-not-allowed dark:text-muted-foreground'
                : config.actionBtn + ' cursor-pointer'
          )}
        >
          {config.ActionBtnIcon && !isCompleto && (
            <config.ActionBtnIcon className="text-sm" />
          )}
          {isCompleto && checklist.tipo === 'diario'
            ? 'Ver registro'
            : isCompleto
              ? 'Concluído'
              : config.actionBtnLabel}
        </button>}
      </div>
    </div>
  );
}

// ─── ChecklistsSection ────────────────────────────────────────────────────────

interface ChecklistsSectionProps {
  obra: MinhaObraDetalhe;
  readOnly?: boolean;
}

export function ChecklistsSection({ obra, readOnly = false }: ChecklistsSectionProps) {
  const checklists = obra.checklists;
  const [modalState, setModalState] = useState<ModalState>({ type: null, checklist: null });

  const createMut = useCreateChecklist(obra.id);
  const updateMut = useUpdateChecklist(obra.id);
  const edicao = useEdicaoSegura<Record<string, unknown>>();
  /** Checklist que a comparação de edição está acompanhando (muda a cada abertura). */
  const edicaoDe = useRef<MinhaObraChecklist | null>(null);
  const deleteMut = useDeleteChecklist(obra.id);
  const toggleMut = useToggleChecklistItem(obra.id);

  const obraFinalizada = obra.status === 'finalizada' || readOnly;

  const openModal = (type: ModalType, checklist?: MinhaObraChecklist) =>
    setModalState({ type, checklist: checklist ?? null });
  const closeModal = () => {
    edicaoDe.current = null;
    setModalState({ type: null, checklist: null });
  };

  // ── Toggle de item ─────────────────────────────────────────────────────────
  /*
   * O tique aparece na hora (mutação otimista em `useToggleChecklistItem`) e o
   * servidor recebe o estado desejado. Serializamos POR ITEM para marcar e
   * desmarcar em sequência chegarem na ordem em que foram tocados — enquanto um toggle
   * daquele item está em voo, o clique seguinte nele é ignorado. Os demais
   * itens seguem livres, e nada fica `disabled`.
   */
  const emVooRef = useRef<Set<string>>(new Set());
  const [itensEmVoo, setItensEmVoo] = useState<ReadonlySet<string>>(new Set());

  const handleToggleItem = useCallback((checklistId: string, itemId: string, concluida: boolean) => {
    if (emVooRef.current.has(itemId)) return;
    emVooRef.current.add(itemId);
    setItensEmVoo(new Set(emVooRef.current));
    toggleMut.mutate(
      { checklistId, itemId, concluida },
      {
        onSettled: () => {
          emVooRef.current.delete(itemId);
          setItensEmVoo(new Set(emVooRef.current));
        },
      },
    );
  }, [toggleMut]);

  // ── Finalizar ──────────────────────────────────────────────────────────────

  const handleFinalizar = (checklist: MinhaObraChecklist) => {
    const pendentes = checklist.itens.filter((i) => !i.concluida).length;
    if (pendentes > 0) {
      openModal('finalizar_confirm', checklist);
    } else {
      confirmarFinalizar(checklist);
    }
  };

  const confirmarFinalizar = (checklist: MinhaObraChecklist) => {
    updateMut.mutate({
      id: checklist.id,
      patch: {
        status: 'completo',
        completadoEm: horaAtual(),
        markAllItens: true,
      },
    });
    closeModal();
  };

  // ── Reabrir ────────────────────────────────────────────────────────────────

  /*
   * Destrava o card e apaga a assinatura, SEM desmarcar os itens.
   *
   * O caso real é "assinei com o nome errado": quem reabre quer corrigir a
   * assinatura, não refazer a inspeção de doze itens no canteiro. As marcações
   * são a evidência de que a inspeção foi feita — apagá-las junto transformaria
   * uma correção de digitação em retrabalho de campo. Quem quiser mesmo zerar
   * desmarca item a item, o que volta a ser possível assim que o card destrava.
   *
   * O status vai derivado dos itens em vez de 'pendente' seco para o badge não
   * divergir do que está na tela: reaberto com tudo ticado é "Em andamento".
   * `calcularStatus` nunca devolve 'completo' — esse estado é exclusivo de
   * Finalizar/Assinar —, então não há risco de reabrir e continuar travado.
   */
  const confirmarReabrir = (checklist: MinhaObraChecklist) => {
    updateMut.mutate({
      id: checklist.id,
      patch: {
        status: calcularStatus(checklist.itens),
        assinadoPor: null,
        assinadoEm: null,
        registroProfissional: null,
        completadoEm: null,
        reabrir: true,
      },
    });
    closeModal();
  };

  // ── Assinar ────────────────────────────────────────────────────────────────

  const handleConfirmarAssinatura = (assinadoPor: string, registroProfissional?: string) => {
    if (!modalState.checklist) return;
    updateMut.mutate({
      id: modalState.checklist.id,
      patch: {
        status: 'completo',
        assinadoPor,
        assinadoEm: dataHoraAtual(),
        registroProfissional,
        completadoEm: horaAtual(),
        markAllItens: true,
      },
    });
  };

  // ── Salvar (criar / editar) ────────────────────────────────────────────────

  const handleSalvarChecklist = (checklist: MinhaObraChecklist) => {
    const existing = checklists.find((c) => c.id === checklist.id);
    // Obra própria: devolve a promessa, e o formulário só fecha se salvou.
    const enviarEdicao = obra.isObraPropria ? updateMut.mutateAsync : updateMut.mutate;
    const enviarNovo = obra.isObraPropria ? createMut.mutateAsync : createMut.mutate;
    if (existing) {
      const corpo = (c: MinhaObraChecklist) => ({
        nome: c.nome,
        descricao: c.descricao,
        tipo: c.tipo,
        recorrencia: c.recorrencia ?? 'nenhuma',
        recorrenciaDiaSemana: c.recorrenciaDiaSemana ?? null,
        itens: c.itens.map((i) => ({ titulo: i.titulo, concluida: i.concluida })),
      });
      if (!obra.isObraPropria) return enviarEdicao({ id: checklist.id, patch: corpo(checklist) });
      if (edicaoDe.current !== modalState.checklist) {
        edicaoDe.current = modalState.checklist;
        edicao.abrir(corpo(modalState.checklist ?? existing));
      }
      const patch = edicao.montar(corpo(checklist));
      if (!patch) return undefined;
      return updateMut.mutateAsync({ id: checklist.id, patch }).catch((erro: unknown) => {
        edicao.falhou(erro);
        throw erro;
      });
    } else {
      return enviarNovo({
        nome: checklist.nome,
        descricao: checklist.descricao,
        tipo: checklist.tipo,
        recorrencia: checklist.recorrencia ?? 'nenhuma',
        recorrenciaDiaSemana: checklist.recorrenciaDiaSemana ?? null,
        itens: checklist.itens.map((i) => ({ titulo: i.titulo })),
      });
    }
  };

  // ── Duplicar ───────────────────────────────────────────────────────────────

  const handleDuplicar = (checklist: MinhaObraChecklist) => {
    createMut.mutate({
      nome: `${checklist.nome} (cópia)`,
      descricao: checklist.descricao,
      tipo: checklist.tipo,
      // A cópia herda o ciclo: duplicar um checklist diário para outra frente
      // de serviço sem a recorrência recriaria justamente o trabalho manual
      // que a XG21 veio eliminar.
      recorrencia: checklist.recorrencia ?? 'nenhuma',
      recorrenciaDiaSemana: checklist.recorrenciaDiaSemana ?? null,
      itens: checklist.itens.map((i) => ({ titulo: i.titulo })),
    });
  };

  // ── Excluir ────────────────────────────────────────────────────────────────

  const handleExcluir = () => {
    if (!modalState.checklist) return;
    deleteMut.mutate(modalState.checklist.id);
    closeModal();
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  const checklistAtualFinalizar = modalState.checklist;
  const pendentesConfirm = checklistAtualFinalizar
    ? checklistAtualFinalizar.itens.filter((i) => !i.concluida).length
    : 0;

  return (
    <>
      <div
        className="bg-white dark:bg-card p-8 in-data-[app=xgestao]:max-sm:p-4 rounded-2xl border border-gray-100 dark:border-border shadow-sm"
        data-tour="aba-checklists"
      >
        {/* Header */}
        <div className="flex justify-between items-center mb-6 in-data-[app=xgestao]:max-sm:flex-wrap in-data-[app=xgestao]:max-sm:gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-foreground">Checklists</h3>
            <p className="text-sm text-gray-500 dark:text-muted-foreground">Segurança, conformidade e controle de qualidade</p>
          </div>
          {!readOnly && <button
            onClick={() => !obraFinalizada && openModal('novo')}
            disabled={obraFinalizada}
            title={obraFinalizada ? 'Obra finalizada — não é possível adicionar checklists' : undefined}
            className={cn(
              'px-4 py-2 text-xs font-bold rounded-lg transition-colors flex items-center gap-2',
              obraFinalizada
                ? 'bg-gray-100 dark:bg-muted text-gray-400 cursor-not-allowed dark:text-muted-foreground'
                : 'bg-primary/10 text-primary hover:bg-primary/20 cursor-pointer'
            )}
          >
            <IconAdd className="text-sm" />
            Novo Checklist
          </button>}
        </div>

        {/* Empty state */}
        {checklists.length === 0 ? (
          <div className="py-16 flex flex-col items-center gap-4 text-center">
            <IconFactCheck className="text-5xl text-gray-200 dark:text-gray-700" />
            <div>
              <p className="text-sm font-semibold text-gray-700 dark:text-slate-300">
                Nenhum checklist cadastrado
              </p>
              <p className="text-xs text-gray-400 mt-1 max-w-xs dark:text-muted-foreground">
                Adicione checklists para controlar segurança e conformidade da obra.
              </p>
            </div>
            {!obraFinalizada && (
              <button
                onClick={() => openModal('novo')}
                className="px-4 py-2 bg-primary text-white dark:text-primary-foreground text-xs font-bold rounded-lg hover:bg-primary/90 transition-colors flex items-center gap-2 cursor-pointer"
              >
                <IconAdd className="text-sm" />
                Novo Checklist
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {checklists.map((checklist) => (
              <ChecklistCard
                key={checklist.id}
                readOnly={readOnly}
                checklist={checklist}
                obraFinalizada={obraFinalizada}
                itensEmVoo={itensEmVoo}
                onToggleItem={handleToggleItem}
                onFinalizar={handleFinalizar}
                onAssinar={(c) => openModal('assinar', c)}
                onVerRegistro={(c) => openModal('registro', c)}
                onEditar={(c) => openModal('editar', c)}
                onDuplicar={handleDuplicar}
                onReabrir={(c) => openModal('reabrir_confirm', c)}
                onExcluir={(c) => openModal('excluir', c)}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Modais ──────────────────────────────────────────────────────────── */}

      <ChecklistFormModal
        open={modalState.type === 'novo' || modalState.type === 'editar'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
        checklistParaEditar={modalState.type === 'editar' ? modalState.checklist : null}
        onSalvar={handleSalvarChecklist}
      />

      <AssinarChecklistModal
        open={modalState.type === 'assinar'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
        checklist={modalState.checklist}
        equipe={obra.equipe}
        onConfirmar={handleConfirmarAssinatura}
      />

      <VerRegistroModal
        open={modalState.type === 'registro'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
        checklist={modalState.checklist}
      />

      {/* AlertDialog: Finalizar com itens pendentes */}
      <AlertDialog
        open={modalState.type === 'finalizar_confirm'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Finalizar com itens pendentes?</AlertDialogTitle>
            <AlertDialogDescription>
              Ainda {pendentesConfirm === 1 ? 'há' : 'existem'}{' '}
              <strong className="text-gray-900 dark:text-foreground">
                {pendentesConfirm} {pendentesConfirm === 1 ? 'item pendente' : 'itens pendentes'}
              </strong>{' '}
              em{' '}
              <strong className="text-gray-900 dark:text-foreground">
                {checklistAtualFinalizar?.nome}
              </strong>
              . Ao finalizar, todos serão marcados como concluídos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={closeModal}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                checklistAtualFinalizar && confirmarFinalizar(checklistAtualFinalizar)
              }
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Finalizar mesmo assim
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AlertDialog: Reabrir checklist — a assinatura some, então avisamos */}
      <AlertDialog
        open={modalState.type === 'reabrir_confirm'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
      >
        <AlertDialogContent data-testid="dialog-reabrir-checklist">
          <AlertDialogHeader>
            <AlertDialogTitle>Reabrir checklist?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong className="text-gray-900 dark:text-foreground">
                {modalState.checklist?.nome}
              </strong>{' '}
              volta a ficar editável. Os itens já marcados são mantidos.
              {modalState.checklist?.assinadoPor && (
                <span className="block mt-2 text-amber-600 font-medium dark:text-amber-300">
                  A assinatura de {modalState.checklist.assinadoPor} será apagada.
                  Será preciso assinar de novo para concluir.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={closeModal}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                modalState.checklist && confirmarReabrir(modalState.checklist)
              }
              data-testid="confirmar-reabrir-checklist"
            >
              Reabrir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AlertDialog: Excluir checklist */}
      <AlertDialog
        open={modalState.type === 'excluir'}
        onOpenChange={(open) => { if (!open) closeModal(); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir checklist?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong className="text-gray-900 dark:text-foreground">
                {modalState.checklist?.nome}
              </strong>{' '}
              será removido permanentemente.
              {modalState.checklist?.status === 'completo' && (
                <span className="block mt-1 text-amber-600 font-medium dark:text-amber-300">
                  Atenção: este checklist já foi finalizado.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={closeModal}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleExcluir}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
