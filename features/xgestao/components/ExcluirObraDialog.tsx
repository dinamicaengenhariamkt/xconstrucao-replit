'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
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
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Textarea } from '@shared/components/ui/textarea';
import { cn } from '@shared/lib/utils';
import {
  erroMotivoExclusao,
  MOTIVO_EXCLUSAO_TEXTO_MAX,
  MOTIVOS_EXCLUSAO_OBRA,
  ROTULO_MOTIVO_EXCLUSAO_OBRA,
  type MotivoExclusaoObra,
} from '@features/xgestao/lib/motivo-exclusao-obra';
import { useToast } from '@shared/hooks/use-toast';
import { apiRequest } from '@shared/lib/queryClient';

/**
 * XG10 — exclusão da obra.
 *
 * A exclusão é definitiva e cascateia: tarefas, etapas, fotos, diário,
 * documentos e lançamentos vão junto. Por isso exige digitar o nome da obra —
 * um clique acidental em "confirmar" não pode apagar meses de registro.
 */
interface ExcluirObraDialogProps {
  obraId: string;
  obraNome: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Para onde voltar depois de excluir (a obra deixa de existir). */
  redirectTo: string;
}

export function ExcluirObraDialog({
  obraId,
  obraNome,
  open,
  onOpenChange,
  redirectTo,
}: ExcluirObraDialogProps) {
  const router = useRouter();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [confirmacao, setConfirmacao] = useState('');
  const [excluindo, setExcluindo] = useState(false);
  // XG59 — motivo obrigatório (em "Outro", o texto também): o admin vê.
  const [motivo, setMotivo] = useState<MotivoExclusaoObra | null>(null);
  const [motivoTexto, setMotivoTexto] = useState('');
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setConfirmacao('');
      setMotivo(null);
      setMotivoTexto('');
      setErroMotivo(null);
    }
  }, [open]);

  // Comparação tolerante a espaços e caixa: o objetivo é provar intenção,
  // não testar a digitação do usuário.
  const confere = confirmacao.trim().toLowerCase() === obraNome.trim().toLowerCase();

  const excluir = async () => {
    if (!confere || excluindo) return;
    const erro = erroMotivoExclusao(motivo, motivoTexto);
    if (erro) {
      setErroMotivo(erro);
      return;
    }
    setExcluindo(true);
    try {
      await apiRequest('DELETE', `/api/obras/${obraId}`, { motivo, motivoTexto: motivoTexto.trim() || null });
      qc.invalidateQueries({ queryKey: ['empreiteiro', 'minhas-obras'] });
      toast({ title: 'Obra excluída', description: obraNome });
      onOpenChange(false);
      router.push(redirectTo);
    } catch (error) {
      toast({
        title: 'Não foi possível excluir',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
      setExcluindo(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir obra</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>
                Isto apaga <strong>{obraNome}</strong> e tudo que está dentro dela:
                etapas, fotos, diário, documentos e lançamentos financeiros.{' '}
                <strong>Não há como desfazer.</strong>
              </p>
              <fieldset className="space-y-2" data-testid="excluir-obra-motivos">
                <legend className="mb-1.5 text-sm font-medium text-foreground">Por que você está excluindo?</legend>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {MOTIVOS_EXCLUSAO_OBRA.map((m) => (
                    <label
                      key={m}
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm text-foreground transition-colors',
                        motivo === m ? 'border-red-400 bg-red-50 dark:border-red-800 dark:bg-red-950/30' : 'border-border hover:bg-muted',
                      )}
                    >
                      <input
                        type="radio"
                        name="motivo-exclusao-obra"
                        value={m}
                        checked={motivo === m}
                        onChange={() => {
                          setMotivo(m);
                          setErroMotivo(null);
                        }}
                        className="accent-red-600"
                        data-testid={`excluir-obra-motivo-${m}`}
                      />
                      {ROTULO_MOTIVO_EXCLUSAO_OBRA[m]}
                    </label>
                  ))}
                </div>
                {motivo && (
                  <div className="space-y-1">
                    <Label htmlFor="excluir-obra-motivo-texto" className="text-foreground">
                      {motivo === 'outro' ? 'Conte o motivo' : 'Quer detalhar? (opcional)'}
                    </Label>
                    <Textarea
                      id="excluir-obra-motivo-texto"
                      value={motivoTexto}
                      onChange={(e) => {
                        setMotivoTexto(e.target.value);
                        setErroMotivo(null);
                      }}
                      maxLength={MOTIVO_EXCLUSAO_TEXTO_MAX}
                      rows={2}
                      data-testid="excluir-obra-motivo-texto"
                    />
                  </div>
                )}
                {erroMotivo && (
                  <p className="text-xs font-medium text-red-600" role="alert" data-testid="excluir-obra-motivo-erro">{erroMotivo}</p>
                )}
              </fieldset>
              <div className="space-y-1.5">
                <Label htmlFor="confirmar-nome-obra" className="text-foreground">
                  Digite o nome da obra para confirmar
                </Label>
                <Input
                  id="confirmar-nome-obra"
                  value={confirmacao}
                  onChange={(e) => setConfirmacao(e.target.value)}
                  placeholder={obraNome}
                  autoComplete="off"
                  data-testid="input-confirmar-exclusao"
                />
              </div>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={excluindo}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              // O AlertDialog fecha no clique por padrão; aqui o fechamento
              // acontece só quando a exclusão dá certo.
              e.preventDefault();
              void excluir();
            }}
            disabled={!confere || excluindo}
            className="bg-red-600 hover:bg-red-700 disabled:opacity-50"
            data-testid="button-confirmar-exclusao"
          >
            {excluindo ? 'Excluindo…' : 'Excluir obra'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
