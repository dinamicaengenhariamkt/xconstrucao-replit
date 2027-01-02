'use client';

import { useEffect, useState } from 'react';
import { RiLoader4Line, RiSearchLine } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Textarea } from '@shared/components/ui/textarea';
import { cnpjValido, formatarDocumento, normalizarDocumento, somenteDigitos } from '../documento';
import { consultarCnpj, useSalvarFornecedor, type FornecedorPayload } from '../hooks';
import type { FornecedorApi } from '../schema';
import { useEdicaoSegura } from '@features/xgestao/sincronia/use-edicao-segura';

type Form = Required<{ [K in keyof FornecedorPayload]: string }>;

const VAZIO: Form = {
  nome: '', empresa: '', documento: '', telefone: '', email: '',
  servico: '', pixChave: '', registro: '', observacao: '',
};

function doFornecedor(f: FornecedorApi): Form {
  return {
    nome: f.nome,
    empresa: f.empresa ?? '',
    documento: f.documento ? formatarDocumento(f.documento) : '',
    telefone: f.telefone ?? '',
    email: f.email ?? '',
    servico: f.servico ?? '',
    pixChave: f.pixChave ?? '',
    registro: f.registro ?? '',
    observacao: f.observacao ?? '',
  };
}

/**
 * Criar ou editar uma ficha do cadastro de fornecedores (ajustes 09/12/2026).
 *
 * Ao informar um CNPJ válido, "Buscar dados" consulta a Receita (BrasilAPI,
 * pelo nosso servidor) e preenche só o que está vazio: o que a pessoa já
 * digitou não é sobrescrito. Se a consulta falhar, o preenchimento é manual.
 */
export function FornecedorFormDialog({
  open,
  fornecedor,
  onOpenChange,
  onSalvo,
}: {
  open: boolean;
  fornecedor: FornecedorApi | null;
  onOpenChange: (open: boolean) => void;
  onSalvo?: (fornecedor: FornecedorApi) => void;
}) {
  const [form, setForm] = useState<Form>(VAZIO);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [buscando, setBuscando] = useState(false);
  const salvar = useSalvarFornecedor();
  const edicao = useEdicaoSegura<FornecedorPayload>();

  useEffect(() => {
    if (!open) return;
    setForm(fornecedor ? doFornecedor(fornecedor) : VAZIO);
    if (fornecedor) edicao.abrir(fornecedor);
    setErro('');
    setAviso('');
  }, [open, fornecedor, edicao]);

  const campo = (k: keyof Form) => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((atual) => ({ ...atual, [k]: e.target.value })),
  });

  const podeBuscarCnpj = cnpjValido(form.documento);

  async function buscarCnpj() {
    setAviso('');
    setBuscando(true);
    try {
      const dados = await consultarCnpj(somenteDigitos(form.documento));
      setForm((atual) => ({
        ...atual,
        documento: formatarDocumento(dados.cnpj),
        empresa: atual.empresa || dados.razaoSocial || '',
        nome: atual.nome || dados.nomeFantasia || dados.razaoSocial || '',
        telefone: atual.telefone || dados.telefone || '',
        email: atual.email || dados.email || '',
        observacao: atual.observacao || (dados.endereco ? `Endereço: ${dados.endereco}` : ''),
      }));
      setAviso(dados.situacao && dados.situacao.toUpperCase() !== 'ATIVA'
        ? `Atenção: situação na Receita é "${dados.situacao}".`
        : 'Dados preenchidos pela Receita. Confira antes de salvar.');
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Consulta do CNPJ indisponível agora. Preencha à mão.');
    } finally {
      setBuscando(false);
    }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (form.nome.trim().length < 2) {
      setErro('Informe o nome do fornecedor.');
      return;
    }
    try {
      normalizarDocumento(form.documento);
    } catch (falha) {
      setErro((falha as Error).message);
      return;
    }
    const dados: FornecedorPayload = {
      nome: form.nome.trim(),
      empresa: form.empresa.trim() || null,
      documento: form.documento.trim() || null,
      telefone: form.telefone.trim() || null,
      email: form.email.trim() || null,
      servico: form.servico.trim() || null,
      pixChave: form.pixChave.trim() || null,
      registro: form.registro.trim() || null,
      observacao: form.observacao.trim() || null,
    };
    try {
      const enviar = fornecedor ? edicao.montar(dados) : dados;
      if (enviar) onSalvo?.(await salvar.mutateAsync({ id: fornecedor?.id, dados: enviar }));
      onOpenChange(false);
    } catch (falha) {
      edicao.falhou(falha);
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar o fornecedor.');
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg lg:max-w-3xl" data-testid="xgestao-fornecedor-form">
        <DialogHeader>
          <DialogTitle>{fornecedor ? 'Editar fornecedor' : 'Novo fornecedor'}</DialogTitle>
          <DialogDescription>
            Cadastre uma vez e escolha da lista em qualquer obra, na equipe ou no serviço de uma etapa.
          </DialogDescription>
        </DialogHeader>
        <form id="form-fornecedor" onSubmit={enviar} className="min-w-0 space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:gap-y-4 lg:space-y-0">
          <div className="space-y-1.5">
            <Label htmlFor="fornecedor-documento">CNPJ ou CPF <span className="font-normal text-muted-foreground">(opcional)</span></Label>
            <div className="flex gap-2">
              <Input
                id="fornecedor-documento"
                inputMode="numeric"
                placeholder="00.000.000/0000-00"
                data-testid="xgestao-fornecedor-documento"
                {...campo('documento')}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => void buscarCnpj()}
                disabled={!podeBuscarCnpj || buscando}
                data-testid="xgestao-fornecedor-buscar-cnpj"
              >
                {buscando ? <RiLoader4Line className="animate-spin" /> : <RiSearchLine />} Buscar dados
              </Button>
            </div>
            <p className="text-xs text-muted-foreground" aria-live="polite" data-testid="xgestao-fornecedor-aviso">
              {aviso || 'Com o CNPJ, buscamos a razão social e o contato na Receita.'}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:contents">
            <div className="space-y-1.5">
              <Label htmlFor="fornecedor-nome">Nome</Label>
              <Input id="fornecedor-nome" placeholder="Ex: Jefferson" data-testid="xgestao-fornecedor-nome" {...campo('nome')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fornecedor-servico">Serviço <span className="font-normal text-muted-foreground">(opcional)</span></Label>
              <Input id="fornecedor-servico" placeholder="Ex: Elétrica" data-testid="xgestao-fornecedor-servico" {...campo('servico')} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fornecedor-empresa">Empresa <span className="font-normal text-muted-foreground">(opcional)</span></Label>
            <Input id="fornecedor-empresa" placeholder="Razão social ou nome fantasia" data-testid="xgestao-fornecedor-empresa" {...campo('empresa')} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:contents">
            <div className="space-y-1.5">
              <Label htmlFor="fornecedor-telefone">Telefone <span className="font-normal text-muted-foreground">(opcional)</span></Label>
              <Input id="fornecedor-telefone" inputMode="tel" placeholder="(11) 99999-9999" data-testid="xgestao-fornecedor-telefone" {...campo('telefone')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fornecedor-email">E-mail <span className="font-normal text-muted-foreground">(opcional)</span></Label>
              <Input id="fornecedor-email" type="email" placeholder="contato@empresa.com" data-testid="xgestao-fornecedor-email" {...campo('email')} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:contents">
            <div className="space-y-1.5">
              <Label htmlFor="fornecedor-pix">Chave PIX <span className="font-normal text-muted-foreground">(opcional)</span></Label>
              <Input id="fornecedor-pix" placeholder="CNPJ, e-mail, telefone ou aleatória" data-testid="xgestao-fornecedor-pix" {...campo('pixChave')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fornecedor-registro">Registro profissional <span className="font-normal text-muted-foreground">(opcional)</span></Label>
              <Input id="fornecedor-registro" placeholder="Ex: CREA-SP 123456-D" data-testid="xgestao-fornecedor-registro" {...campo('registro')} />
            </div>
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="fornecedor-observacao">Observação <span className="font-normal text-muted-foreground">(opcional)</span></Label>
            <Textarea id="fornecedor-observacao" rows={3} data-testid="xgestao-fornecedor-observacao" {...campo('observacao')} />
          </div>
          {erro && <p role="alert" className="text-sm text-destructive lg:col-span-2" data-testid="xgestao-fornecedor-erro">{erro}</p>}
        </form>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button type="submit" form="form-fornecedor" disabled={salvar.isPending} data-testid="xgestao-fornecedor-salvar">
            {salvar.isPending && <RiLoader4Line className="animate-spin" />}
            {fornecedor ? 'Salvar alterações' : 'Cadastrar fornecedor'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
