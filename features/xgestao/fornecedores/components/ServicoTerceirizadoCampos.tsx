'use client';

import { RiAttachment2, RiCloseLine } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { FileUploader } from '@features/shared/components/FileUploader';
import type { FornecedorApi } from '../schema';

/**
 * Serviço terceirizado da etapa (ajustes 09/12/2026, item 4).
 *
 * `fornecedor` é `''` (ninguém), `membro:<obra_equipe.id>` ou
 * `catalogo:<xgestao_fornecedores.id>`. Quem vem do cadastro entra na equipe da
 * obra ao salvar a etapa (o card cuida disso), porque a etapa aponta sempre
 * para alguém da equipe desta obra.
 */
export interface ServicoTerceirizadoValor {
  fornecedor: string;
  valor: string;
  arquivo: { fileId: string; nome: string } | null;
  link: string;
}

export const SERVICO_VAZIO: ServicoTerceirizadoValor = { fornecedor: '', valor: '', arquivo: null, link: '' };

export interface MembroOpcao {
  id: string;
  nome: string;
  papel?: string;
  empresa?: string | null;
  fornecedorCatalogoId?: string | null;
}

export function ServicoTerceirizadoCampos({
  obraId,
  valor,
  onChange,
  equipe,
  catalogo,
  mostrarValores,
  podeAdicionarNaEquipe,
}: {
  obraId: string;
  valor: ServicoTerceirizadoValor;
  onChange: (v: ServicoTerceirizadoValor) => void;
  equipe: MembroOpcao[];
  catalogo: FornecedorApi[];
  mostrarValores: boolean;
  podeAdicionarNaEquipe: boolean;
}) {
  // Quem do cadastro já está na equipe desta obra aparece só uma vez (como membro).
  const jaNaObra = new Set(equipe.map((m) => m.fornecedorCatalogoId).filter(Boolean));
  const doCadastro = podeAdicionarNaEquipe ? catalogo.filter((f) => !jaNaObra.has(f.id)) : [];
  const set = (parcial: Partial<ServicoTerceirizadoValor>) => onChange({ ...valor, ...parcial });
  const semFornecedor = !valor.fornecedor;

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border p-3" data-testid="etapa-servico-terceirizado">
      <legend className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        Serviço terceirizado <span className="font-normal normal-case tracking-normal">(opcional)</span>
      </legend>
      <div className="space-y-1.5">
        <Label htmlFor="etapa-fornecedor">Fornecedor</Label>
        <select
          id="etapa-fornecedor"
          value={valor.fornecedor}
          onChange={(e) => set({ fornecedor: e.target.value })}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="select-etapa-fornecedor"
        >
          <option value="">Ninguém (equipe própria)</option>
          {equipe.length > 0 && (
            <optgroup label="Equipe desta obra">
              {equipe.map((m) => (
                <option key={m.id} value={`membro:${m.id}`}>
                  {m.nome}{m.empresa ? ` (${m.empresa})` : m.papel && m.papel !== '—' ? ` · ${m.papel}` : ''}
                </option>
              ))}
            </optgroup>
          )}
          {doCadastro.length > 0 && (
            <optgroup label="Do cadastro de fornecedores">
              {doCadastro.map((f) => (
                <option key={f.id} value={`catalogo:${f.id}`}>
                  {f.nome}{f.servico ? ` · ${f.servico}` : ''}{f.empresa ? ` (${f.empresa})` : ''}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {valor.fornecedor.startsWith('catalogo:') && (
          <p className="text-xs text-muted-foreground">Ao salvar, entra também na equipe desta obra.</p>
        )}
        {equipe.length === 0 && doCadastro.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Adicione o prestador na aba Equipe (ou no cadastro de Fornecedores) para escolher aqui.
          </p>
        )}
      </div>

      {mostrarValores && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="etapa-proposta-valor">Valor da proposta</Label>
            <Input
              id="etapa-proposta-valor"
              inputMode="decimal"
              placeholder="Ex: 8.500,00"
              value={valor.valor}
              onChange={(e) => set({ valor: e.target.value })}
              disabled={semFornecedor}
              data-testid="input-etapa-proposta-valor"
            />
            <p className="text-xs text-muted-foreground">
              Entra como previsto no financeiro da obra. Se o prestador já tem valor de contrato na equipe, vale o contrato.
            </p>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Proposta (PDF, foto ou link)</Label>
            {valor.arquivo ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border p-2.5">
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <RiAttachment2 className="shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{valor.arquivo.nome}</span>
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => set({ arquivo: null })} data-testid="remover-proposta-etapa">
                  <RiCloseLine /> Remover
                </Button>
              </div>
            ) : semFornecedor ? (
              <p className="text-xs text-muted-foreground">Escolha o fornecedor para anexar a proposta.</p>
            ) : (
              <>
                <FileUploader
                  kind="obra_anexo"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  label="Anexar proposta"
                  helper="PDF ou imagem, até 50 MB."
                  buttonVariant="outline"
                  testId="upload-proposta-etapa"
                  obraId={obraId}
                  onUploaded={(file) => set({ arquivo: { fileId: file.id, nome: file.originalName }, link: '' })}
                />
                <Input
                  placeholder="…ou cole um link (Drive, WhatsApp, e-mail)"
                  value={valor.link}
                  onChange={(e) => set({ link: e.target.value })}
                  data-testid="input-etapa-proposta-link"
                />
              </>
            )}
          </div>
        </>
      )}
    </fieldset>
  );
}
