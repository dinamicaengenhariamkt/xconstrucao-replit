'use client';

import { useMemo, useState } from 'react';
import { RiAddLine, RiBriefcase4Line, RiMailLine, RiPhoneLine, RiRefreshLine, RiSearchLine, RiStore2Line } from 'react-icons/ri';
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
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent } from '@shared/components/ui/card';
import { Input } from '@shared/components/ui/input';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useToast } from '@shared/hooks/use-toast';
import { CLASSE_SUBTITULO_PAGINA, CLASSE_TITULO_PAGINA } from '@features/xgestao/components/painel/CabecalhoPagina';
import { formatarDocumento } from '../documento';
import { cn } from '@shared/lib/utils';
import { AnimatePresence, BotaoAcao, CARTAO_HOVER, ItemLista, TrocaSuave } from '@features/xgestao/components/acabamento';
import { useAtivoFornecedor, useExcluirFornecedor, useFornecedores } from '../hooks';
import type { FornecedorApi } from '../schema';
import { FornecedorFormDialog } from './FornecedorFormDialog';

/** Sem acento e minúsculo, para "eletrica" achar "Elétrica". */
function normalizar(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Página "Fornecedores" do xgestão (ajustes 09/12/2026): o cadastro da empresa
 * que alimenta a equipe das obras e o serviço terceirizado das etapas.
 */
export function XGestaoFornecedoresView() {
  const { data, isLoading, error, refetch, isFetching } = useFornecedores();
  const excluir = useExcluirFornecedor();
  const { toast } = useToast();
  const [busca, setBusca] = useState('');
  const [formAberto, setFormAberto] = useState(false);
  const [editando, setEditando] = useState<FornecedorApi | null>(null);
  const [excluindo, setExcluindo] = useState<FornecedorApi | null>(null);
  // XG58 — filtro por situação (desativado continua no cadastro, só sai das listas de escolha).
  const [situacao, setSituacao] = useState<'todos' | 'ativos' | 'desativados'>('todos');
  const ativo = useAtivoFornecedor();

  const podeGerenciar = data?.podeGerenciar ?? false;
  const passa = (f: FornecedorApi, s: typeof situacao) =>
    s === 'todos' || (s === 'ativos' ? f.ativo !== false : f.ativo === false);
  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    const rows = (data?.rows ?? []).filter((f) => passa(f, situacao));
    if (!termo) return rows;
    return rows.filter((f) =>
      [f.nome, f.empresa, f.servico, f.documento].some((v) => normalizar(v).includes(termo)));
  }, [data, busca, situacao]);

  // XG60 — desativar quem está em obra pede confirmação com a lista das obras.
  const [desativando, setDesativando] = useState<FornecedorApi | null>(null);
  const pedirMudanca = (f: FornecedorApi) => {
    if (f.ativo !== false && (f.obras?.length ?? 0) > 0) setDesativando(f);
    else void mudarSituacao(f);
  };

  async function mudarSituacao(f: FornecedorApi) {
    const reativar = f.ativo === false;
    try {
      await ativo.mutateAsync({ id: f.id, ativo: reativar });
      toast({
        title: reativar ? `${f.nome} reativado` : `${f.nome} desativado`,
        description: reativar
          ? 'Voltou a aparecer para escolher nas obras e nas etapas.'
          : 'Continua no cadastro e nas obras em que já está, mas sai da lista de escolha. Veja em Desativados.',
      });
    } catch (e) {
      toast({ title: 'Não foi possível atualizar', description: e instanceof Error ? e.message : '', variant: 'destructive' });
    }
  }

  const abrirNovo = () => { setEditando(null); setFormAberto(true); };
  const abrirEdicao = (f: FornecedorApi) => { setEditando(f); setFormAberto(true); };

  async function confirmarExclusao() {
    if (!excluindo) return;
    try {
      await excluir.mutateAsync(excluindo.id);
      toast({ title: 'Fornecedor excluído do cadastro' });
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: e instanceof Error ? e.message : '', variant: 'destructive' });
    } finally {
      setExcluindo(null);
    }
  }

  return (
    <div className="min-h-full space-y-6 p-5 sm:p-6 md:p-10" data-testid="xgestao-fornecedores-page">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary"><RiStore2Line className="size-4" /> Empresa</p>
          <h1 className={CLASSE_TITULO_PAGINA}>Fornecedores</h1>
          <p className={CLASSE_SUBTITULO_PAGINA}>Prestadores e empresas que trabalham nas suas obras. Cadastre uma vez e escolha da lista em qualquer obra.</p>
        </div>
        {podeGerenciar && (
          <Button onClick={abrirNovo} data-testid="xgestao-fornecedor-novo"><RiAddLine /> Novo fornecedor</Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-label="Carregando fornecedores" aria-busy="true">
          {[0, 1, 2].map((item) => <Skeleton key={item} className="h-24 rounded-xl" />)}
        </div>
      ) : error ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-8">
            <p role="alert" className="text-sm text-destructive">{error instanceof Error ? error.message : 'Não foi possível carregar os fornecedores.'}</p>
            <Button variant="outline" onClick={() => void refetch()}><RiRefreshLine /> Tentar novamente</Button>
          </CardContent>
        </Card>
      ) : (data?.rows.length ?? 0) === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center px-6 py-14 text-center">
            <span className="mb-4 rounded-full bg-primary/10 p-4 text-primary"><RiStore2Line className="size-7" /></span>
            <h2 className="text-lg font-semibold">Nenhum fornecedor cadastrado</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Eletricista, encanador, a loja de material: cadastre aqui e, nas obras, é só escolher da lista.
              Quem você adiciona na equipe de uma obra também pode vir para cá.
            </p>
            {podeGerenciar && <Button className="mt-5" onClick={abrirNovo}><RiAddLine /> Cadastrar primeiro fornecedor</Button>}
          </CardContent>
        </Card>
      ) : (
        <section aria-labelledby="fornecedores-lista" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="fornecedores-lista" className="text-sm font-semibold text-muted-foreground">
              {data?.rows.length} {data?.rows.length === 1 ? 'fornecedor' : 'fornecedores'}
            </h2>
            <div className="relative w-full sm:w-72">
              <RiSearchLine className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, empresa ou serviço"
                aria-label="Buscar fornecedor"
                className="pl-9"
                data-testid="xgestao-fornecedor-busca"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar fornecedores" data-testid="xgestao-fornecedor-filtro">
            {([['todos', 'Todos'], ['ativos', 'Ativos'], ['desativados', 'Desativados']] as const).map(([id, rotulo]) => {
              const marcado = situacao === id;
              const total = (data?.rows ?? []).filter((f) => passa(f, id)).length;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={marcado}
                  onClick={() => setSituacao(id)}
                  data-testid={`xgestao-fornecedor-filtro-${id}`}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${marcado ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'}`}
                >
                  {rotulo} <span className={marcado ? 'opacity-80' : 'text-muted-foreground'}>{total}</span>
                </button>
              );
            })}
          </div>
          {filtrados.length === 0 && (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              {busca.trim() ? <>Nenhum fornecedor encontrado para &quot;{busca}&quot;.</> : 'Nenhum fornecedor nesta situação.'}
            </p>
          )}
          <TrocaSuave chave={situacao}>
          <div className="grid gap-3 lg:grid-cols-2">
            <AnimatePresence initial={false}>
            {filtrados.map((f) => (
              <ItemLista key={f.id} id={f.id}>
              <Card data-testid={`xgestao-fornecedor-${f.id}`} className={cn('h-full', CARTAO_HOVER, f.ativo === false && 'opacity-80')}>
                <CardContent className="flex h-full flex-col gap-3 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-semibold">{f.nome}</h3>
                        {f.servico && <Badge variant="outline">{f.servico}</Badge>}
                        {f.ativo === false && (
                          <Badge variant="outline" className="border-gray-200 bg-gray-100 text-gray-600 dark:border-border dark:bg-muted dark:text-slate-300" data-testid={`xgestao-fornecedor-desativado-${f.id}`}>Desativado</Badge>
                        )}
                      </div>
                      {(f.empresa || f.documento) && (
                        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                          <RiBriefcase4Line className="size-4 shrink-0" aria-hidden />
                          <span className="truncate">
                            {f.empresa}
                            {f.empresa && f.documento ? ' · ' : ''}
                            {f.documento ? formatarDocumento(f.documento) : ''}
                          </span>
                        </p>
                      )}
                    </div>
                    {podeGerenciar && (
                      <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                        <BotaoAcao tipo="editar" onClick={() => abrirEdicao(f)} dica="Dados, contato e PIX" testId={`xgestao-fornecedor-editar-${f.id}`} />
                        <BotaoAcao
                          tipo={f.ativo === false ? 'reativar' : 'desativar'}
                          onClick={() => pedirMudanca(f)}
                          disabled={ativo.isPending}
                          dica={f.ativo === false ? 'Volta a aparecer para escolher nas obras e etapas' : 'Sai da lista de escolha, sem apagar nada'}
                          testId={`xgestao-fornecedor-situacao-${f.id}`}
                        />
                        <BotaoAcao tipo="excluir" onClick={() => setExcluindo(f)} dica="Apaga do cadastro" testId={`xgestao-fornecedor-excluir-${f.id}`} />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {f.telefone && <span className="flex items-center gap-1"><RiPhoneLine aria-hidden /> {f.telefone}</span>}
                    {f.email && <span className="flex min-w-0 items-center gap-1 break-all"><RiMailLine aria-hidden /> {f.email}</span>}
                    {f.pixChave && <span className="break-all">PIX: {f.pixChave}</span>}
                    {f.registro && <span>{f.registro}</span>}
                  </div>
                  {f.observacao && <p className="whitespace-pre-line text-xs text-muted-foreground [overflow-wrap:anywhere]">{f.observacao}</p>}
                  {(f.obras?.length ?? 0) > 0 && (
                    <p className="mt-auto flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground" data-testid={`xgestao-fornecedor-obras-${f.id}`}>
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                        {f.obras!.length === 1 ? 'Em 1 obra' : `Em ${f.obras!.length} obras`}
                      </span>
                      <span className="truncate">{f.obras!.slice(0, 2).map((o) => o.nome).join(', ')}{f.obras!.length > 2 ? '…' : ''}</span>
                    </p>
                  )}
                </CardContent>
              </Card>
              </ItemLista>
            ))}
            </AnimatePresence>
          </div>
          </TrocaSuave>
          {isFetching && <p className="text-xs text-muted-foreground">Atualizando…</p>}
        </section>
      )}

      <FornecedorFormDialog
        open={formAberto}
        fornecedor={editando}
        onOpenChange={setFormAberto}
        onSalvo={(f) => toast({ title: editando ? 'Fornecedor atualizado' : 'Fornecedor cadastrado', description: f.nome })}
      />

      <AlertDialog open={Boolean(excluindo)} onOpenChange={(aberto) => { if (!aberto) setExcluindo(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {excluindo?.nome} do cadastro?</AlertDialogTitle>
            <AlertDialogDescription>
              Quem já está na equipe de alguma obra continua lá, com os dados que tem. Só deixa de aparecer na lista para escolher.
              {(excluindo?.obras?.length ?? 0) > 0
                ? `Está em ${listaObras(excluindo!.obras!)}. Nas obras ele continua como contato, só deixa de ter ficha no cadastro. `
                : ''}
              Se ele ainda pode voltar a trabalhar com você, prefira Desativar: some da lista de escolha e dá para reativar depois.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={() => void confirmarExclusao()} data-testid="xgestao-fornecedor-confirmar-exclusao">Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={desativando !== null} onOpenChange={(open) => { if (!open) setDesativando(null); }}>
        <AlertDialogContent data-testid="xgestao-fornecedor-desativar-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Desativar {desativando?.nome}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>Ele está em {desativando?.obras?.length === 1 ? '1 obra' : `${desativando?.obras?.length ?? 0} obras`}:</p>
                <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-muted/50 p-3">
                  {desativando?.obras?.map((o) => <li key={o.id} className="truncate font-medium text-foreground">{o.nome}</li>)}
                </ul>
                <p>Nessas obras ele continua como está, com o histórico. Só sai da lista para escolher em obras e etapas novas. Dá para reativar quando quiser.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-amber-600 text-white hover:bg-amber-700"
              onClick={() => { const f = desativando; setDesativando(null); if (f) void mudarSituacao(f); }}
              data-testid="xgestao-fornecedor-desativar-confirmar"
            >
              Desativar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** "Obra A", "Obra A e Obra B" ou "Obra A, Obra B e mais 3 obras". */
function listaObras(obras: Array<{ nome: string }>): string {
  if (obras.length === 1) return obras[0].nome;
  if (obras.length === 2) return `${obras[0].nome} e ${obras[1].nome}`;
  return `${obras[0].nome}, ${obras[1].nome} e mais ${obras.length - 2} ${obras.length - 2 === 1 ? 'obra' : 'obras'}`;
}
