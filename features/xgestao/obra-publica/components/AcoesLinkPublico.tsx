'use client';

import { useState } from 'react';
import { RiDeleteBinLine, RiPauseCircleLine, RiPlayCircleLine } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/components/ui/tooltip';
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
import { cn } from '@shared/lib/utils';
import { useRevogarObraShare, useSituacaoObraShare, type ObraShare } from '../hooks/use-obra-share';

/**
 * XG59 (01/01/2027) — as ações de um link público, iguais no modal
 * "Compartilhar" e no card de detalhes da obra:
 * - Desativar: o link para de abrir, fica na lista e volta com "Reativar"
 *   (mesmo endereço, se couber no plano);
 * - Excluir: o link sai da lista e deixa de abrir para sempre (a linha fica
 *   guardada como histórico, igual ao antigo "Revogar").
 */
export function AcoesLinkPublico({
  obraId,
  share,
  tamanho = 'sm',
  onExcluido,
}: {
  obraId: string;
  share: ObraShare;
  tamanho?: 'sm' | 'xs';
  onExcluido?: () => void;
}) {
  const { toast } = useToast();
  const situacao = useSituacaoObraShare(obraId);
  const excluir = useRevogarObraShare(obraId);
  const [confirmando, setConfirmando] = useState(false);
  const desativado = share.desativado === true;
  const ocupado = situacao.isPending || excluir.isPending;
  const classeBotao = tamanho === 'xs' ? 'h-8 px-2.5 text-xs' : '';

  const alternar = async () => {
    try {
      await situacao.mutateAsync({ linkId: share.id, acao: desativado ? 'reativar' : 'desativar' });
      toast({
        title: desativado ? `Link "${share.nome}" reativado` : `Link "${share.nome}" desativado`,
        description: desativado
          ? 'O mesmo endereço volta a abrir a obra.'
          : 'Quem abrir vê que a obra não está disponível. Reative quando quiser.',
      });
    } catch (error) {
      toast({
        title: desativado ? 'Não foi possível reativar' : 'Não foi possível desativar',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const confirmarExclusao = async () => {
    setConfirmando(false);
    try {
      await excluir.mutateAsync(share.id);
      onExcluido?.();
      toast({ title: `Link "${share.nome}" excluído`, description: 'Quem tiver este endereço não consegue mais abrir a obra.' });
    } catch {
      toast({ title: 'Não foi possível excluir o link', description: 'Tente novamente.', variant: 'destructive' });
    }
  };

  return (
    <>
      <div className="flex shrink-0 items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={alternar}
              disabled={ocupado}
              className={cn(classeBotao, desativado
                ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/30'
                : 'text-amber-700 hover:bg-amber-50 hover:text-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/30')}
              data-testid={`link-publico-${desativado ? 'reativar' : 'desativar'}-${share.id}`}
            >
              {desativado ? <RiPlayCircleLine /> : <RiPauseCircleLine />}
              {desativado ? 'Reativar' : 'Desativar'}
            </Button>
          </TooltipTrigger>
          <TooltipContent className="max-w-60 text-center">
            {desativado
              ? 'Volta a abrir com o mesmo endereço, se o seu plano tiver vaga de link.'
              : 'Pausa o link sem apagar. O endereço continua o mesmo e você reativa quando quiser.'}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmando(true)}
              disabled={ocupado}
              className={cn(classeBotao, 'border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/30')}
              aria-label={`Excluir o link de ${share.nome}`}
              data-testid={`link-publico-excluir-${share.id}`}
            >
              <RiDeleteBinLine />
              {tamanho === 'sm' && 'Excluir'}
            </Button>
          </TooltipTrigger>
          <TooltipContent className="max-w-60 text-center">
            Desliga este link para sempre e tira da lista. Quem tiver o endereço não consegue mais abrir.
          </TooltipContent>
        </Tooltip>
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o link de {share.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              O link para de funcionar na hora e sai da lista. Os outros links da obra continuam valendo.
              Se quiser só pausar, use Desativar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmarExclusao}
              className="bg-red-600 text-white hover:bg-red-700"
              data-testid="link-publico-excluir-confirmar"
            >
              Excluir link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
