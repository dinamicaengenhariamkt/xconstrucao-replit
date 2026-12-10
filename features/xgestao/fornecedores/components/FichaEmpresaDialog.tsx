'use client';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { formatarDocumento, tipoDocumento } from '../documento';

export interface FichaEmpresaDados {
  nome: string;
  empresa?: string | null;
  documento?: string | null;
  servico?: string | null;
  telefone?: string | null;
  email?: string | null;
  registro?: string | null;
  observacao?: string | null;
  doCadastro?: boolean;
}

/**
 * Ficha da empresa do prestador (ajustes 09/12/2026, item 5): abre ao tocar no
 * nome da empresa no cartão do membro da equipe.
 */
export function FichaEmpresaDialog({
  dados,
  onClose,
}: {
  dados: FichaEmpresaDados | null;
  onClose: () => void;
}) {
  const tipo = tipoDocumento(dados?.documento);
  const linhas: Array<[string, string | null | undefined]> = dados
    ? [
        ['Empresa', dados.empresa],
        [tipo === 'cpf' ? 'CPF' : 'CNPJ', dados.documento ? formatarDocumento(dados.documento) : null],
        ['Responsável', dados.nome],
        ['Serviço', dados.servico],
        ['Telefone', dados.telefone],
        ['E-mail', dados.email],
        ['Registro profissional', dados.registro],
        ['Observação', dados.observacao],
      ]
    : [];
  return (
    <Dialog open={Boolean(dados)} onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="xgestao-ficha-empresa">
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">{dados?.empresa || dados?.nome}</DialogTitle>
          <DialogDescription>
            {dados?.doCadastro ? 'Dados do cadastro de fornecedores da empresa.' : 'Dados informados na equipe desta obra.'}
          </DialogDescription>
        </DialogHeader>
        <dl className="divide-y rounded-lg border text-sm">
          {linhas.filter(([, valor]) => Boolean(valor)).map(([rotulo, valor]) => (
            <div key={rotulo} className="grid grid-cols-[8.5rem_1fr] gap-3 px-3 py-2.5">
              <dt className="text-muted-foreground">{rotulo}</dt>
              <dd className="min-w-0 whitespace-pre-line font-medium [overflow-wrap:anywhere]">{valor}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
