'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RiCloseLine, RiGroupLine, RiShieldUserLine, RiUserAddLine, RiUserUnfollowLine } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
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
import { fetchSeguro } from '@features/xgestao/sincronia/envio';
import { useXGestaoPerfilOperacional } from '@features/xgestao/hooks/use-perfil-operacional';

/**
 * XG58/XG59 — a equipe da empresa (pessoas com login) dentro da obra.
 *
 * XG59 (01/01/2027): tudo se resolve aqui, sem mandar para a tela Equipe: quem
 * já está na obra (trocar Vê/Edita ou tirar) e quem está disponível (incluir
 * já escolhendo Vê ou Edita). O mesmo painel aparece na seção da obra e na aba
 * "Equipe da empresa" do "Adicionar membro". Só o dono mexe.
 */
type Permissao = 'visualizar' | 'editar';
type Acesso = {
  membroId: string;
  nome: string;
  email: string;
  papel: 'gestor' | 'colaborador';
  status: string;
  acesso: 'todas' | Permissao | null;
};

const CORES = ['bg-sky-500', 'bg-emerald-500', 'bg-violet-500', 'bg-amber-500', 'bg-rose-500', 'bg-teal-500'];
function corDe(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length];
}
function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase() || '?';
}

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetchSeguro(url, { ...init, headers: { 'Content-Type': 'application/json' }, cache: 'no-store' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body?.message === 'string' ? body.message : 'Não foi possível concluir.');
  return body as T;
}

const chave = (obraId: string) => ['xgestao', 'obra-acessos', obraId] as const;

export function useAcessosEquipeObra(obraId: string, habilitado: boolean) {
  return useQuery({
    queryKey: chave(obraId),
    queryFn: () => pedir<{ rows: Acesso[] }>(`/api/xgestao/obras/${encodeURIComponent(obraId)}/acessos`),
    enabled: habilitado,
    placeholderData: (anterior) => anterior,
  });
}

/** Dono da empresa? Só ele gerencia o acesso da equipe. */
export function useEhDonoXgestao() {
  const perfil = useXGestaoPerfilOperacional();
  return perfil.data?.papel === 'dono';
}

function Avatar({ p }: { p: Acesso }) {
  return (
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white', corDe(p.membroId))} aria-hidden>
      {iniciais(p.nome)}
    </span>
  );
}

function Segmentado({ valor, onChange, disabled, rotulo }: { valor: Permissao | null; onChange: (v: Permissao) => void; disabled?: boolean; rotulo: string }) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5" role="group" aria-label={rotulo}>
      {(['visualizar', 'editar'] as const).map((v) => (
        <button
          key={v}
          type="button"
          disabled={disabled}
          aria-pressed={valor === v}
          onClick={() => onChange(v)}
          className={cn(
            'cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
            valor === v ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {v === 'visualizar' ? 'Vê' : 'Edita'}
        </button>
      ))}
    </div>
  );
}

export function PainelEquipeNaObra({ obraId, readOnly = false }: { obraId: string; readOnly?: boolean }) {
  const dono = useEhDonoXgestao();
  const qc = useQueryClient();
  const { toast } = useToast();
  const acessos = useAcessosEquipeObra(obraId, dono);
  const [tirar, setTirar] = useState<Acesso | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);

  const mudar = useMutation({
    mutationFn: (v: { membroId: string; permissao: Permissao | null }) =>
      pedir(`/api/xgestao/obras/${encodeURIComponent(obraId)}/acessos`, { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: (_r, v) => {
      qc.setQueryData<{ rows: Acesso[] }>(chave(obraId), (atual) =>
        atual ? { rows: atual.rows.map((r) => (r.membroId === v.membroId ? { ...r, acesso: v.permissao } : r)) } : atual);
      void qc.invalidateQueries({ queryKey: chave(obraId) });
    },
  });

  if (!dono) return null;
  const rows = acessos.data?.rows ?? [];
  const naObra = rows.filter((r) => r.acesso !== null);
  const disponiveis = rows.filter((r) => r.acesso === null && r.papel === 'colaborador');

  async function aplicar(p: Acesso, nova: Permissao | null, titulo: string) {
    setSalvando(p.membroId);
    try {
      await mudar.mutateAsync({ membroId: p.membroId, permissao: nova });
      toast({ title: titulo, description: nova ? `${p.nome} agora ${nova === 'editar' ? 'vê e edita' : 'vê'} esta obra.` : `${p.nome} não vê mais esta obra.` });
    } catch (e) {
      toast({ title: 'Não foi possível alterar o acesso', description: e instanceof Error ? e.message : '', variant: 'destructive' });
    } finally {
      setSalvando(null);
    }
  }

  if (acessos.isLoading) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Carregando a equipe">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-6 text-center" data-testid="xgestao-obra-acessos-vazio">
        <RiGroupLine className="mx-auto size-8 text-primary/60" aria-hidden />
        <p className="mt-2 text-sm font-semibold">Sua empresa ainda não tem equipe com login</p>
        <p className="mt-1 text-xs text-muted-foreground">Convide gestores e colaboradores para eles acompanharem as obras pelo xgestão.</p>
        <Button asChild size="sm" className="mt-3"><Link href="/xgestao/equipe">Convidar pessoa</Link></Button>
      </div>
    );
  }

  const linha = (p: Acesso, conteudo: ReactNode) => (
    <motion.li
      key={p.membroId}
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12 }}
      transition={{ duration: 0.18 }}
      className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3"
      data-testid={`xgestao-obra-acesso-${p.membroId}`}
    >
      <Avatar p={p} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{p.nome}</p>
        <p className="truncate text-xs text-muted-foreground">
          {p.papel === 'gestor' ? 'Gestor' : 'Colaborador'} · {p.status === 'convidado' ? 'convite pendente' : p.email}
        </p>
      </div>
      {conteudo}
    </motion.li>
  );

  return (
    <div className="space-y-5" data-testid="xgestao-obra-acessos">
      <section>
        <h5 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <span className="size-2 rounded-full bg-emerald-500" aria-hidden /> Nesta obra ({naObra.length})
        </h5>
        {naObra.length === 0 ? (
          <p className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">Ninguém da equipe acessa esta obra ainda (além de você).</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            <AnimatePresence initial={false}>
              {naObra.map((p) => linha(p, p.acesso === 'todas' ? (
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">Todas as obras</span>
              ) : readOnly ? (
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  {p.acesso === 'editar' ? 'Edita' : 'Vê'}
                </span>
              ) : (
                <div className="flex items-center gap-1" data-testid={`xgestao-obra-acesso-permissao-${p.membroId}`}>
                  <Segmentado
                    rotulo={`Acesso de ${p.nome}`}
                    valor={p.acesso as Permissao}
                    disabled={salvando === p.membroId}
                    onChange={(v) => { if (v !== p.acesso) void aplicar(p, v, 'Permissão alterada'); }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30"
                    aria-label={`Tirar o acesso de ${p.nome}`}
                    onClick={() => setTirar(p)}
                  >
                    <RiUserUnfollowLine />
                  </Button>
                </div>
              )))}
            </AnimatePresence>
          </ul>
        )}
      </section>

      {!readOnly && (
        <section>
          <h5 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            <span className="size-2 rounded-full bg-gray-400" aria-hidden /> Disponíveis ({disponiveis.length})
          </h5>
          {disponiveis.length === 0 ? (
            <p className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
              Todo mundo da equipe já acessa esta obra. Para incluir alguém novo,{' '}
              <Link href="/xgestao/equipe" className="font-semibold text-primary hover:underline">convide em Equipe</Link>.
            </p>
          ) : (
            <ul className="grid gap-2 md:grid-cols-2">
              <AnimatePresence initial={false}>
                {disponiveis.map((p) => linha(p, (
                  <div className="flex items-center gap-1.5" data-testid={`xgestao-obra-incluir-${p.membroId}`}>
                    <Button type="button" size="sm" variant="outline" className="h-8 px-2.5 text-xs" disabled={salvando === p.membroId} onClick={() => void aplicar(p, 'visualizar', 'Acesso liberado')}>
                      Só ver
                    </Button>
                    <Button type="button" size="sm" className="h-8 px-2.5 text-xs" disabled={salvando === p.membroId} onClick={() => void aplicar(p, 'editar', 'Acesso liberado')}>
                      <RiUserAddLine /> Ver e editar
                    </Button>
                  </div>
                )))}
              </AnimatePresence>
            </ul>
          )}
        </section>
      )}

      <AlertDialog open={tirar !== null} onOpenChange={(v) => { if (!v) setTirar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tirar o acesso de {tirar?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>A pessoa deixa de ver esta obra. Ela continua na equipe e nas outras obras liberadas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={() => { const p = tirar; setTirar(null); if (p) void aplicar(p, null, 'Acesso removido'); }}>
              Tirar acesso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * XG59 — seção "Equipe e colaboradores" da obra própria do xgestão: uma seção
 * só, com abas. Contatos e fornecedores (sem login) de um lado; a equipe da
 * empresa (com login) do outro, gerenciada ali mesmo pelo dono.
 */
export function SecaoEquipeObraXgestao({
  obraId,
  readOnly,
  podeAdicionar,
  onAdicionar,
  contatos,
  totalContatos,
  ativosContatos,
}: {
  obraId: string;
  readOnly: boolean;
  podeAdicionar: boolean;
  onAdicionar: () => void;
  contatos: ReactNode;
  totalContatos: number;
  ativosContatos: number;
}) {
  const dono = useEhDonoXgestao();
  const acessos = useAcessosEquipeObra(obraId, dono);
  const naObra = (acessos.data?.rows ?? []).filter((r) => r.acesso !== null).length;
  const [aba, setAba] = useState<'contatos' | 'equipe'>('contatos');
  const abas = [
    { id: 'contatos' as const, rotulo: 'Contatos e fornecedores', qtd: totalContatos },
    ...(dono ? [{ id: 'equipe' as const, rotulo: 'Equipe da empresa', qtd: naObra }] : []),
  ];

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-border dark:bg-card sm:p-8" data-tour="equipe-obra">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden>
            <RiShieldUserLine className="size-5" />
          </span>
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-foreground">Equipe e colaboradores</h3>
            <p className="text-sm text-gray-500 dark:text-muted-foreground">Quem trabalha nesta obra: contatos, fornecedores e a equipe da empresa.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600 dark:bg-muted dark:text-slate-300">
                {totalContatos} {totalContatos === 1 ? 'contato' : 'contatos'}
              </span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                {ativosContatos} {ativosContatos === 1 ? 'ativo' : 'ativos'}
              </span>
              {dono && (
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                  {naObra} da equipe com acesso
                </span>
              )}
            </div>
          </div>
        </div>
        {podeAdicionar && (
          <Button type="button" size="sm" onClick={onAdicionar} data-testid="xgestao-equipe-obra-adicionar">
            <RiUserAddLine /> Adicionar
          </Button>
        )}
      </div>

      {abas.length > 1 && (
        <div className="relative mb-5 flex gap-1 border-b border-border" role="tablist" aria-label="Equipe da obra">
          {abas.map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={aba === a.id}
              onClick={() => setAba(a.id)}
              className={cn(
                'relative cursor-pointer px-3 pb-2.5 pt-1 text-sm font-semibold transition-colors',
                aba === a.id ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
              data-testid={`xgestao-equipe-obra-aba-${a.id}`}
            >
              {a.rotulo}
              <span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-[11px]', aba === a.id ? 'bg-primary/10' : 'bg-muted')}>{a.qtd}</span>
              {aba === a.id && (
                <motion.span layoutId={`aba-equipe-${obraId}`} className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" transition={{ duration: 0.2 }} />
              )}
            </button>
          ))}
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={aba}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
        >
          {aba === 'equipe' && dono ? <PainelEquipeNaObra obraId={obraId} readOnly={readOnly} /> : contatos}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Botão de limpar usado no "Adicionar membro" (fornecedor escolhido). */
export function BotaoLimpar({ onClick, rotulo }: { onClick: () => void; rotulo: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={rotulo}
      title={rotulo}
      className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-input text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      data-testid="membro-limpar-cadastro"
    >
      <RiCloseLine className="size-4" />
    </button>
  );
}
