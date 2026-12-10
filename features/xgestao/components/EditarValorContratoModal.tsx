'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { useToast } from '@shared/hooks/use-toast';
import { patchObra, useInvalidarObra, type ObraEditavel } from '../hooks/use-editar-obra';
import { dinheiroDecimal } from '../lib/dinheiro';
import { useEdicaoSegura } from '@features/xgestao/sincronia/use-edicao-segura';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

export function EditarValorContratoModal({ obraId, open, onOpenChange }: {
  obraId: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const [valor, setValor] = useState('');
  const edicao = useEdicaoSegura<{ valorTotal: string }>();
  const [pronto, setPronto] = useState(false);
  const { toast } = useToast();
  const invalidar = useInvalidarObra(obraId);
  const consulta = useQuery({
    queryKey: ['xgestao', 'obra-editavel', obraId],
    queryFn: async (): Promise<ObraEditavel> => {
      const response = await fetchSeguro(`/api/obras/${obraId}`, { credentials: 'include' });
      if (!response.ok) throw new Error('Não foi possível carregar o contrato.');
      return response.json();
    },
    enabled: open,
  });
  // Preenche uma vez por abertura: uma recarga em segundo plano não apaga o que foi digitado.
  useEffect(() => {
    if (!open) {
      setPronto(false);
    } else if (!pronto && consulta.data && !consulta.isFetching) {
      setValor(consulta.data.valorTotal ?? '0');
      edicao.abrir({ valorTotal: consulta.data.valorTotal ?? '0' });
      setPronto(true);
    }
  }, [open, pronto, consulta.data, consulta.isFetching, edicao]);
  const salvar = useMutation({
    mutationFn: async () => {
      const alteracoes = edicao.montar({ valorTotal: dinheiroDecimal(valor) });
      return alteracoes ? patchObra(obraId, alteracoes) : null;
    },
    onSuccess: async () => {
      await invalidar();
      toast({ title: 'Valor do contrato atualizado' });
      onOpenChange(false);
    },
    onError: (error: Error) => {
      edicao.falhou(error);
      toast({ title: 'Não foi possível salvar', description: error.message, variant: 'destructive' });
    },
  });
  return (
    <Dialog open={open} onOpenChange={(next) => !salvar.isPending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar valores do contrato</DialogTitle>
          <DialogDescription>
            Atualize o valor contratado. Aditivos são registrados separadamente; total e saldo são calculados.
          </DialogDescription>
        </DialogHeader>
        {consulta.isError ? <p role="alert">Não foi possível carregar o contrato. Feche e tente novamente.</p> : (
          <form id="editar-valor-contrato" onSubmit={(event) => {
            event.preventDefault();
            if (!salvar.isPending && pronto) salvar.mutate();
          }}>
            <label htmlFor="contrato-valor" className="text-sm font-semibold">Valor contratado (R$)</label>
            <Input id="contrato-valor" inputMode="decimal" value={valor} required
              placeholder="Ex.: 500.000,50" disabled={!pronto || salvar.isPending}
              onChange={(event) => setValor(event.target.value)} />
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={salvar.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="submit" form="editar-valor-contrato" disabled={!pronto || salvar.isPending}>
            {salvar.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
