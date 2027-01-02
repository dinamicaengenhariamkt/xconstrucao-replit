'use client';
import { dinheiroDecimal } from '@features/xgestao/lib/dinheiro';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@shared/components/ui/dialog';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from '@shared/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { BotaoLimpar } from '@features/xgestao/components/AcessosEquipeObra';
import { cn } from '@shared/lib/utils';
import { IconAttachFile, IconPerson, IconPersonAdd } from '@shared/components/icons';
import { FileUploader } from '@features/shared/components/FileUploader';
import { Checkbox } from '@shared/components/ui/checkbox';
import { cnpjValido, formatarDocumento, normalizarDocumento, somenteDigitos } from '@features/xgestao/fornecedores/documento';
import { CHAVE_FORNECEDORES, consultarCnpj, useFornecedores } from '@features/xgestao/fornecedores/hooks';
import { useQueryClient } from '@tanstack/react-query';
import type { MembroEquipe } from '../types';
import { useEdicaoSegura } from '@features/xgestao/sincronia/use-edicao-segura';

// ─── Constants ────────────────────────────────────────────────────────────────

const TIPO_OPTIONS: { value: MembroEquipe['tipo']; label: string }[] = [
  { value: 'contratante', label: 'Contratante' },
  { value: 'engenheiro', label: 'Engenheiro' },
  { value: 'mestre', label: 'Mestre de Obras' },
  { value: 'equipe', label: 'Equipe' },
  { value: 'material', label: 'Material' },
];

const COR_OPTIONS: { value: string; label: string; bg: string }[] = [
  { value: 'bg-blue-500', label: 'Azul', bg: 'bg-blue-500' },
  { value: 'bg-primary', label: 'Principal', bg: 'bg-primary' },
  { value: 'bg-amber-500', label: 'Âmbar', bg: 'bg-amber-500' },
  { value: 'bg-purple-500', label: 'Roxo', bg: 'bg-purple-500' },
  { value: 'bg-emerald-500', label: 'Verde', bg: 'bg-emerald-500' },
  { value: 'bg-red-500', label: 'Vermelho', bg: 'bg-red-500' },
  { value: 'bg-gray-500', label: 'Cinza', bg: 'bg-gray-500' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function gerarIniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const schema = z.object({
  nome: z.string().min(1, 'Nome obrigatório').max(80, 'Máximo 80 caracteres'),
  papel: z.string().min(1, 'Papel obrigatório').max(80, 'Máximo 80 caracteres'),
  tipo: z.enum(['contratante', 'engenheiro', 'mestre', 'equipe', 'material']),
  cor: z.string().min(1, 'Selecione uma cor'),
  telefone: z.string().max(20, 'Máximo 20 caracteres').optional(),
  email: z.string().email('E-mail inválido').optional().or(z.literal('')),
  registro: z.string().max(50, 'Máximo 50 caracteres').optional(),
  membros: z.string().max(200, 'Máximo 200 caracteres').optional(),
  // XG22 — chave PIX sem máscara nem regex: pode ser CPF, CNPJ, e-mail,
  // telefone ou aleatória, e recusar formato aqui trava cadastro legítimo.
  pixChave: z.string().max(140, 'Máximo 140 caracteres').optional(),
  // Texto no formulário (aceita vírgula decimal); vira número no submit.
  valorContrato: z.string().optional(),
  // Alternativa ao upload: o contrato que mora no Drive.
  contratoLinkUrl: z
    .string()
    .trim()
    .max(2000, 'Link muito longo')
    .refine((v) => !v || /^https?:\/\//i.test(v), 'O link precisa começar com http:// ou https://')
    .optional()
    .or(z.literal('')),
  // Ajustes 09/12 — empresa do prestador (só no xgestão).
  empresa: z.string().max(160, 'Máximo 160 caracteres').optional(),
  documento: z
    .string()
    .max(24, 'CNPJ ou CPF inválido')
    .optional()
    .refine((v) => {
      try { normalizarDocumento(v); return true; } catch { return false; }
    }, 'CNPJ ou CPF inválido. Confira os números.'),
});

type FormData = z.infer<typeof schema>;

/** Aceita "1.234,56" e "1234.56"; devolve `undefined` quando não há número. */
function parseValor(bruto: string | undefined): number | undefined {
  const limpo = (bruto ?? '').trim();
  if (!limpo) return undefined;
  const normalizado = limpo.replace(/\./g, '').replace(',', '.');
  const n = Number(normalizado);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface AdicionarMembroModalProps {
  moedaXgestao?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  membro?: MembroEquipe | null;
  /** XG22 — o upload do contrato conta contra a quota da obra. */
  obraId: string;
  /**
   * EMP-06 — falso para quem não vê o contrato da obra: a seção "Pagamento e
   * contrato" some e o salvar não envia esses campos (no PATCH, ausente é
   * "não mexer"), para não apagar o que o dono cadastrou.
   */
  mostrarContrato?: boolean;
  /**
   * Ajustes 09/12 — obra do xgestão: campos da empresa do prestador, "Escolher
   * do cadastro" e "Salvar no cadastro de fornecedores".
   */
  cadastroFornecedores?: boolean;
  /** XG59 — xgestão: aba "Equipe da empresa" (pessoas com login), gerenciada no próprio modal. */
  painelEquipe?: React.ReactNode;
  onSalvar: (data: Omit<MembroEquipe, 'id' | 'ativo' | 'permissao'>) => void | Promise<unknown>;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function AdicionarMembroModal({
  moedaXgestao = false,
  open,
  onOpenChange,
  membro,
  obraId,
  mostrarContrato = true,
  cadastroFornecedores = false,
  painelEquipe,
  onSalvar,
}: AdicionarMembroModalProps) {
  const isEdit = !!membro;
  const edicao = useEdicaoSegura<Partial<MembroEquipe>>();

  // Ajustes 09/12 — cadastro de fornecedores da empresa.
  const queryClient = useQueryClient();
  const fornecedoresQuery = useFornecedores(cadastroFornecedores && open);
  // XG58 — desativado fica no cadastro, mas não aparece para escolher.
  const catalogo = (fornecedoresQuery.data?.rows ?? []).filter((f) => f.ativo !== false);
  const podeSalvarNoCadastro = fornecedoresQuery.data?.podeGerenciar ?? false;
  const [catalogoId, setCatalogoId] = useState<string | null>(null);
  // XG59 — abas do xgestão: novo contato/fornecedor ou equipe da empresa.
  const [abaMembro, setAbaMembro] = useState<'contato' | 'equipe'>('contato');
  useEffect(() => { if (open) setAbaMembro('contato'); }, [open]);
  const comAbas = Boolean(painelEquipe) && !isEdit;
  const abaEquipe = comAbas && abaMembro === 'equipe';
  const [salvarNoCadastro, setSalvarNoCadastro] = useState(true);
  const [avisoCnpj, setAvisoCnpj] = useState('');
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);

  // XG22 — o anexo vive fora do react-hook-form: o upload já aconteceu quando o
  // usuário escolheu o arquivo, e o que guardamos é só a referência. Mesmo
  // arranjo do comprovante em `LancamentoFinanceiroModal`.
  const [contrato, setContrato] = useState<{ fileId: string; nome: string } | null>(null);

  const form = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: '',
      papel: '',
      tipo: 'engenheiro',
      cor: 'bg-primary',
      telefone: '',
      email: '',
      registro: '',
      membros: '',
      pixChave: '',
      valorContrato: '',
      contratoLinkUrl: '',
      empresa: '',
      documento: '',
    },
  });
  // XG60 — o botão só liga quando há o que enviar: nome no cadastro novo;
  // na edição, algum campo, o fornecedor escolhido ou o contrato mudou.
  const nomeDigitado = form.watch('nome');
  const contratoOriginal = membro?.contratoFileId ?? null;
  const semAlteracao = isEdit
    ? !form.formState.isDirty && catalogoId === (membro?.fornecedorCatalogoId ?? null) && (contrato?.fileId ?? null) === contratoOriginal
    : !(nomeDigitado ?? '').trim();

  const tipoValue = form.watch('tipo');
  const nomeValue = form.watch('nome');
  const corValue = form.watch('cor');

  useEffect(() => {
    if (open) {
      if (membro) {
        edicao.abrir(membro);
        form.reset({
          nome: membro.nome,
          papel: membro.papel,
          tipo: membro.tipo,
          cor: membro.cor,
          telefone: membro.telefone ?? '',
          email: membro.email ?? '',
          registro: membro.registro ?? '',
          membros: membro.membros ?? '',
          pixChave: membro.pixChave ?? '',
          // Vírgula decimal: é como o valor aparece para quem digita em pt-BR.
          valorContrato:
            membro.valorContrato == null
              ? ''
              : membro.valorContrato.toFixed(2).replace('.', ','),
          contratoLinkUrl: membro.contratoLinkUrl ?? '',
          empresa: membro.empresa ?? '',
          documento: membro.documento ? formatarDocumento(membro.documento) : '',
        });
        setCatalogoId(membro.fornecedorCatalogoId ?? null);
        setSalvarNoCadastro(false);
        setContrato(
          membro.contratoFileId
            ? { fileId: membro.contratoFileId, nome: membro.contratoNome ?? 'Contrato anexado' }
            : null,
        );
      } else {
        form.reset({
          nome: '',
          papel: '',
          tipo: 'engenheiro',
          cor: 'bg-primary',
          telefone: '',
          email: '',
          registro: '',
          membros: '',
          pixChave: '',
          valorContrato: '',
          contratoLinkUrl: '',
          empresa: '',
          documento: '',
        });
        setCatalogoId(null);
        setSalvarNoCadastro(true);
        setContrato(null);
      }
      setAvisoCnpj('');
    }
  }, [open, membro]); // eslint-disable-line react-hooks/exhaustive-deps

  /** XG59 — desfaz a escolha do fornecedor e limpa o que ela preencheu. */
  const limparCadastro = () => {
    setCatalogoId(null);
    const opcoes = { shouldDirty: true } as const;
    for (const campo of ['nome', 'papel', 'telefone', 'email', 'registro', 'empresa', 'documento'] as const) {
      form.setValue(campo, '', opcoes);
    }
  };

  /** Preenche o formulário com a ficha escolhida no cadastro. */
  const escolherDoCadastro = (id: string) => {
    const ficha = catalogo.find((f) => f.id === id);
    if (!ficha) return;
    setCatalogoId(ficha.id);
    const opcoes = { shouldDirty: true, shouldValidate: true } as const;
    form.setValue('nome', ficha.nome, opcoes);
    form.setValue('papel', ficha.servico ?? form.getValues('papel') ?? '', opcoes);
    if (form.getValues('tipo') === 'contratante' || form.getValues('tipo') === 'engenheiro') {
      form.setValue('tipo', 'equipe', opcoes);
    }
    form.setValue('telefone', ficha.telefone ?? '', opcoes);
    form.setValue('email', ficha.email ?? '', opcoes);
    form.setValue('registro', ficha.registro ?? '', opcoes);
    form.setValue('empresa', ficha.empresa ?? '', opcoes);
    form.setValue('documento', ficha.documento ? formatarDocumento(ficha.documento) : '', opcoes);
    if (mostrarContrato && ficha.pixChave) form.setValue('pixChave', ficha.pixChave, opcoes);
  };

  const buscarCnpj = async () => {
    setAvisoCnpj('');
    setBuscandoCnpj(true);
    try {
      const dados = await consultarCnpj(somenteDigitos(form.getValues('documento')));
      const opcoes = { shouldDirty: true } as const;
      form.setValue('documento', formatarDocumento(dados.cnpj), opcoes);
      if (!form.getValues('empresa')) form.setValue('empresa', dados.razaoSocial ?? '', opcoes);
      if (!form.getValues('nome')) form.setValue('nome', dados.nomeFantasia ?? dados.razaoSocial ?? '', opcoes);
      if (!form.getValues('telefone')) form.setValue('telefone', dados.telefone ?? '', opcoes);
      if (!form.getValues('email')) form.setValue('email', dados.email ?? '', opcoes);
      setAvisoCnpj('Dados preenchidos pela Receita. Confira antes de salvar.');
    } catch (e) {
      setAvisoCnpj(e instanceof Error ? e.message : 'Consulta do CNPJ indisponível agora. Preencha à mão.');
    } finally {
      setBuscandoCnpj(false);
    }
  };

  const handleClose = () => {
    form.reset();
    setContrato(null);
    onOpenChange(false);
  };

  const onSubmit = async (data: FormData) => {
    let valorContrato: number | null;
    try {
      valorContrato = moedaXgestao && data.valorContrato?.trim()
        ? Number(dinheiroDecimal(data.valorContrato))
        : parseValor(data.valorContrato) ?? null;
    } catch (erro) {
      form.setError('valorContrato', { message: erro instanceof Error ? erro.message : 'Valor inválido.' });
      return;
    }
    const link = data.contratoLinkUrl?.trim() || undefined;
    // O servidor recusa os dois juntos; avisar aqui evita a ida e volta.
    if (contrato && link) {
      form.setError('contratoLinkUrl', {
        message: 'Você já anexou um arquivo. Remova-o para informar um link.',
      });
      return;
    }
    const contratoPayload = mostrarContrato
      ? {
          // XG22 — `null`, e não `undefined`, quando o campo foi esvaziado: no PATCH
          // `undefined` significa "não mexer", então limpar o PIX ou remover o
          // contrato não teria efeito nenhum.
          pixChave: data.pixChave?.trim() || null,
          valorContrato,
          contratoFileId: contrato?.fileId ?? null,
          contratoLinkUrl: link ?? null,
        }
      : {};
    const empresaPayload = cadastroFornecedores
      ? {
          empresa: data.empresa?.trim() || null,
          documento: data.documento?.trim() || null,
          // Só manda o vínculo quando mudou: no PATCH, ausente é "não mexer".
          ...(catalogoId !== (membro?.fornecedorCatalogoId ?? null) ? { fornecedorCatalogoId: catalogoId } : {}),
          ...(salvarNoCadastro && !catalogoId && podeSalvarNoCadastro ? { salvarNoCadastro: true } : {}),
        }
      : {};
    try {
      // No PATCH, ausente é "não mexer": limpar telefone, e-mail ou registro
      // precisa mandar nulo, senão o valor antigo voltava.
      const vazio = moedaXgestao && membro ? null : undefined;
      const corpo = {
      ...empresaPayload,
      nome: data.nome.trim(),
      iniciais: gerarIniciais(data.nome),
      papel: data.papel.trim(),
      tipo: data.tipo,
      cor: data.cor,
      telefone: data.telefone?.trim() || vazio,
      email: data.email?.trim() || vazio,
      registro: data.registro?.trim() || vazio,
      membros: data.tipo === 'equipe' ? (data.membros?.trim() || undefined) : undefined,
      ...contratoPayload,
      };
      const alteracoes = moedaXgestao && membro ? edicao.montar(corpo as Partial<MembroEquipe>) : corpo;
      if (alteracoes) await onSalvar(alteracoes as Parameters<typeof onSalvar>[0]);
    } catch (erro) {
      if (!moedaXgestao) throw erro;
      edicao.falhou(erro);
      form.setError('root', { message: erro instanceof Error ? erro.message : 'Não foi possível salvar. Revise os dados e tente novamente.' });
      return;
    }
    // A ficha nova (ou o vínculo) aparece na lista sem recarregar a página.
    if ('salvarNoCadastro' in empresaPayload) void queryClient.invalidateQueries({ queryKey: CHAVE_FORNECEDORES });
    handleClose();
  };

  // XG19 — sem nome digitado, o fallback era o texto literal "??", que parecia
  // um dado quebrado. O círculo continua: ele é o preview ao vivo do avatar do
  // membro (segue a cor escolhida abaixo e espelha a lista de equipe); só o
  // conteúdo vira um ícone enquanto não há o que abreviar.
  const previewIniciais = gerarIniciais(nomeValue);
  const previewCor = corValue || 'bg-gray-300';

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className={cn('w-full max-w-md p-0 flex flex-col gap-0 overflow-hidden', painelEquipe && 'lg:max-w-4xl')}>
        {/* Header */}
        <DialogHeader className="p-6 border-b border-gray-100 dark:border-border shrink-0">
          <div className="flex items-center gap-3">
            <div
              className={cn('w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0', previewCor)}
              data-testid="membro-avatar-preview"
            >
              {previewIniciais ||
                (isEdit ? (
                  <IconPerson className="text-lg" aria-hidden />
                ) : (
                  <IconPersonAdd className="text-lg" aria-hidden />
                ))}
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-gray-900 dark:text-foreground">
                {isEdit ? 'Editar membro' : 'Adicionar membro'}
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 mt-0.5 dark:text-muted-foreground">
                {isEdit ? 'Altere os dados do colaborador' : 'Adicione um colaborador à equipe'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {comAbas && (
          <div className="relative flex gap-1 border-b border-gray-100 px-6 dark:border-border" role="tablist" aria-label="Como adicionar">
            {([['contato', 'Novo contato ou fornecedor'], ['equipe', 'Equipe da empresa']] as const).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={abaMembro === id}
                onClick={() => setAbaMembro(id)}
                className={cn(
                  'relative cursor-pointer px-3 py-2.5 text-sm font-semibold transition-colors',
                  abaMembro === id ? 'text-primary' : 'text-gray-500 hover:text-gray-900 dark:text-muted-foreground dark:hover:text-foreground',
                )}
                data-testid={`membro-aba-${id}`}
              >
                {rotulo}
                {abaMembro === id && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto max-h-[70vh]">
          {abaEquipe ? (
            <div data-testid="membro-painel-equipe">
              <p className="mb-4 text-xs text-gray-500 dark:text-muted-foreground">
                Pessoas com login no xgestão. Escolha quem vê ou edita esta obra; a mudança vale na hora.
              </p>
              {painelEquipe}
            </div>
          ) : (
          <Form {...form}>
            <form id="form-membro" onSubmit={form.handleSubmit(onSubmit)} className={cn('flex flex-col gap-4', painelEquipe && 'lg:grid lg:grid-cols-2 lg:gap-x-6 lg:gap-y-4')}>
              {/* XG60 — deixa claro para quem é esta aba. */}
              {cadastroFornecedores && !isEdit && (
                <p className="rounded-lg bg-primary/5 p-3 text-xs leading-relaxed text-gray-600 dark:text-slate-300 lg:col-span-2" data-testid="membro-aba-contato-explica">
                  <span className="font-semibold text-gray-900 dark:text-foreground">Contatos da obra que não entram no sistema:</span>{' '}
                  cliente, arquiteto, prestador, loja de material. Você guarda telefone, e-mail, PIX e contrato; eles não recebem login.
                  {painelEquipe ? ' Para quem usa o xgestão, use a aba Equipe da empresa.' : ''}
                </p>
              )}
              {cadastroFornecedores && isEdit && membro?.fornecedorCatalogoId && (
                <p className="rounded-lg bg-violet-50 p-3 text-xs text-violet-800 dark:bg-violet-950/30 dark:text-violet-200 lg:col-span-2" data-testid="membro-edita-cadastro">
                  Este contato veio do cadastro de fornecedores. Nome, telefone, e-mail, PIX e empresa alterados aqui também atualizam o cadastro.
                </p>
              )}
              {/* Ajustes 09/12 — escolher do cadastro de fornecedores. */}
              {cadastroFornecedores && !isEdit && catalogo.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-dashed border-gray-200 p-3 dark:border-border lg:col-span-2">
                  <FormLabel>Escolher dos fornecedores cadastrados</FormLabel>
                  <div className="flex items-center gap-2">
                  <Select key={catalogoId ?? 'vazio'} value={catalogoId ?? undefined} onValueChange={escolherDoCadastro}>
                    <SelectTrigger data-testid="membro-escolher-cadastro" aria-label="Escolher do cadastro de fornecedores">
                      <SelectValue placeholder="Selecione um fornecedor cadastrado" />
                    </SelectTrigger>
                    <SelectContent>
                      {catalogo.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.nome}{f.servico ? ` · ${f.servico}` : ''}{f.empresa ? ` (${f.empresa})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {catalogoId && <BotaoLimpar rotulo="Limpar fornecedor escolhido" onClick={limparCadastro} />}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-muted-foreground">
                    {catalogoId ? (
                      <>
                        Dados preenchidos pelo cadastro.{' '}
                        <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setCatalogoId(null)}>
                          Não vincular
                        </button>
                      </>
                    ) : 'Ou preencha abaixo para alguém novo.'}
                  </p>
                </div>
              )}

              {/* Nome */}
              <FormField
                control={form.control}
                name="nome"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nome</FormLabel>
                    <FormControl>
                      <Input placeholder="Ex: Carlos A. Silva" {...field} autoFocus />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Papel + Tipo */}
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="papel"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Função / Papel</FormLabel>
                      <FormControl>
                        <Input placeholder="Ex: Engenheiro Resp." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="tipo"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tipo</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {TIPO_OPTIONS.filter((t) => t.value !== 'material' || cadastroFornecedores).map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Cor do avatar */}
              <FormField
                control={form.control}
                name="cor"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cor do avatar</FormLabel>
                    <FormControl>
                      {/* XG58 — respiro entre o rótulo e as cores (o anel da cor escolhida encostava). Só no xgestão. */}
                      <div className="flex gap-2 flex-wrap [html:has([data-app=xgestao])_&]:px-1 [html:has([data-app=xgestao])_&]:pt-2">
                        {COR_OPTIONS.map((c) => (
                          <button
                            key={c.value}
                            type="button"
                            title={c.label}
                            onClick={() => field.onChange(c.value)}
                            className={cn(
                              'w-8 h-8 rounded-full transition-all',
                              c.bg,
                              field.value === c.value
                                ? 'ring-2 ring-offset-2 ring-gray-900 dark:ring-border scale-110'
                                : 'opacity-70 hover:opacity-100',
                            )}
                          />
                        ))}
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Telefone + Email */}
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="telefone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Telefone{' '}
                        <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="(11) 99999-9999" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        E-mail{' '}
                        <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="nome@email.com" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Registro profissional */}
              <FormField
                control={form.control}
                name="registro"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Registro profissional{' '}
                      <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="Ex: CREA-SP 123456-D" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Ajustes 09/12 — empresa do prestador. */}
              {cadastroFornecedores && (
                <>
                  <FormField
                    control={form.control}
                    name="empresa"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Empresa{' '}
                          <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                        </FormLabel>
                        <FormControl>
                          <Input placeholder="Razão social ou nome fantasia" data-testid="input-empresa-membro" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="documento"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          CNPJ ou CPF{' '}
                          <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                        </FormLabel>
                        <div className="flex gap-2">
                          <FormControl>
                            <Input inputMode="numeric" placeholder="00.000.000/0000-00" data-testid="input-documento-membro" {...field} />
                          </FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void buscarCnpj()}
                            disabled={!cnpjValido(field.value ?? '') || buscandoCnpj}
                            data-testid="buscar-cnpj-membro"
                          >
                            {buscandoCnpj ? 'Buscando…' : 'Buscar dados'}
                          </Button>
                        </div>
                        {avisoCnpj && <p className="text-xs text-gray-500 dark:text-muted-foreground" aria-live="polite">{avisoCnpj}</p>}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              )}

              {/* Membros — apenas para tipo equipe */}
              {tipoValue === 'equipe' && (
                <FormField
                  control={form.control}
                  name="membros"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Membros da equipe{' '}
                        <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="Ex: Pedro, Marco, Ana" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              {/*
                XG22 — pagamento e contrato. Separado por um divisor porque é
                outro assunto: os campos acima descrevem quem é a pessoa, estes
                descrevem o acordo com ela.
              */}
              {mostrarContrato && (<>
              <div className="pt-2 mt-2 border-t border-gray-100 dark:border-border">
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-muted-foreground">
                  Pagamento e contrato
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="pixChave"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Chave PIX <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="CPF, e-mail, telefone ou aleatória"
                          data-testid="input-pix-membro"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="valorContrato"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Valor do contrato{' '}
                        <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          inputMode="decimal"
                          placeholder="Ex: 12.000,00"
                          data-testid="input-valor-contrato-membro"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Contrato assinado: arquivo OU link, nunca os dois. */}
              <div className="space-y-2">
                <FormLabel>
                  Contrato assinado <span className="text-gray-400 font-normal dark:text-muted-foreground">(opcional)</span>
                </FormLabel>
                {contrato ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 p-3 dark:border-border">
                    <span className="flex min-w-0 items-center gap-2 text-sm">
                      <IconAttachFile className="shrink-0 text-gray-500 dark:text-muted-foreground" aria-hidden />
                      <span className="truncate">{contrato.nome}</span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setContrato(null)}
                      data-testid="remover-contrato-membro"
                    >
                      Remover
                    </Button>
                  </div>
                ) : (
                  <>
                    <FileUploader
                      kind="obra_anexo"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      label="Anexar contrato"
                      helper="PDF ou imagem, até 50 MB."
                      buttonVariant="outline"
                      testId="upload-contrato-membro"
                      obraId={obraId}
                      onUploaded={(file) =>
                        setContrato({ fileId: file.id, nome: file.originalName })
                      }
                    />
                    <FormField
                      control={form.control}
                      name="contratoLinkUrl"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input
                              placeholder="…ou cole um link (Drive, Dropbox)"
                              data-testid="input-contrato-link-membro"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                )}
              </div>
              </>)}

              {/* Ajustes 09/12 — guardar no cadastro para usar em outras obras. */}
              {cadastroFornecedores && podeSalvarNoCadastro && !catalogoId && (
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 p-3 text-sm transition-colors hover:border-primary/40 hover:bg-primary/5 dark:border-border lg:col-span-2">
                  <Checkbox
                    checked={salvarNoCadastro}
                    onCheckedChange={(v) => setSalvarNoCadastro(v === true)}
                    data-testid="membro-salvar-cadastro"
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium text-gray-900 dark:text-foreground">Salvar no cadastro de fornecedores</span>
                    <span className="block text-xs text-gray-500 dark:text-muted-foreground">
                      Marcado, fica disponível para escolher em outras obras e nas etapas. Desmarcado, vale só para esta obra.
                    </span>
                  </span>
                </label>
              )}
            </form>
          </Form>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="p-6 pt-0 flex flex-row justify-end gap-2">
          {abaEquipe ? (
            <Button type="button" onClick={handleClose} data-testid="membro-equipe-concluir">Concluir</Button>
          ) : (<>
          <Button type="button" variant="outline" onClick={handleClose}>
            Cancelar
          </Button>
          {form.formState.errors.root?.message && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
          <Button
            type="submit"
            form="form-membro"
            disabled={(moedaXgestao && form.formState.isSubmitting) || (cadastroFornecedores && semAlteracao)}
            title={cadastroFornecedores && semAlteracao ? (isEdit ? 'Altere algum campo para salvar' : 'Preencha o nome para adicionar') : undefined}
            data-testid="membro-enviar"
          >
            {isEdit ? 'Salvar alterações' : 'Adicionar membro'}
          </Button>
          </>)}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
