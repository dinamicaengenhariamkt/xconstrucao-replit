'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RiShieldUserLine, RiUserAddLine, RiUserUnfollowLine } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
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
import { Label } from '@shared/components/ui/label';
import { useToast } from '@shared/hooks/use-toast';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';
import { useXGestaoPerfilOperacional } from '@features/xgestao/hooks/use-perfil-operacional';

/**
 * XG58 (30/12/2026) — a equipe da empresa (pessoas com login) dentro da obra.
 * O cliente: "na própria obra seria interessante também se eu conseguir
 * selecionar essa pessoa lá, podendo passar permissão se ela quer visualizar
 * ou editar". Fornecedores seguem na lista de cima (contatos da obra).
 * Só o dono vê e mexe: as mesmas regras da tela Equipe.
 */
type Acesso = {
  membroId: string;
  nome: string;
  email: string;
  papel: 'gestor' | 'colaborador';
  status: string;
  acesso: 'todas' | 'visualizar' | 'editar' | null;
};

const ROTULO: Record<string, string> = { visualizar: 'Vê', editar: 'Edita', todas: 'Gestor · todas as obras' };

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetchSeguro(url, { ...init, headers: { 'Content-Type': 'application/json' }, cache: 'no-store' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body?.message === 'string' ? body.message : 'Não foi possível concluir.');
  return body as T;
}

export function useAcessosEquipeObra(obraId: string, habilitado: boolean) {
  return useQuery({
    queryKey: ['xgestao', 'obra-acessos', obraId],
    queryFn: () => pedir<{ rows: Acesso[] }>(`/api/xgestao/obras/${encodeURIComponent(obraId)}/acessos`),
    enabled: habilitado,
  });
}

export function AcessosEquipeObra({
  obraId,
  readOnly = false,
  abrirDarAcesso,
  onAbrirDarAcesso,
}: {
  obraId: string;
  readOnly?: boolean;
  /** Abre a janela "Dar acesso" de fora (ex.: pelo Adicionar membro). */
  abrirDarAcesso?: boolean;
  onAbrirDarAcesso?: (aberto: boolean) => void;
}) {
  const perfil = useXGestaoPerfilOperacional();
  const dono = perfil.data?.papel === 'dono';
  const qc = useQueryClient();
  const { toast } = useToast();
  const acessos = useAcessosEquipeObra(obraId, dono);
  const [darAcessoLocal, setDarAcessoLocal] = useState(false);
  const darAcesso = abrirDarAcesso ?? darAcessoLocal;
  const setDarAcesso = (v: boolean) => { setDarAcessoLocal(v); onAbrirDarAcesso?.(v); };
  const [escolhido, setEscolhido] = useState('');
  const [permissao, setPermissao] = useState<'visualizar' | 'editar'>('visualizar');
  const [tirar, setTirar] = useState<Acesso | null>(null);

  const mudar = useMutation({
    mutationFn: (v: { membroId: string; permissao: 'visualizar' | 'editar' | null }) =>
      pedir(`/api/xgestao/obras/${encodeURIComponent(obraId)}/acessos`, { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['xgestao', 'obra-acessos', obraId] }),
  });

  if (!dono) return null;
  const rows = acessos.data?.rows ?? [];
  const comAcesso = rows.filter((r) => r.acesso !== null);
  const semAcesso = rows.filter((r) => r.acesso === null && r.papel === 'colaborador');

  async function aplicar(p: Acesso | undefined, nova: 'visualizar' | 'editar' | null, mensagem: string) {
    if (!p) return;
    try {
      await mudar.mutateAsync({ membroId: p.membroId, permissao: nova });
      toast({ title: mensagem, description: nova ? `${p.nome} agora ${nova === 'editar' ? 'vê e edita' : 'vê'} esta obra.` : `${p.nome} não vê mais esta obra.` });
    } catch (e) {
      toast({ title: 'Não foi possível alterar o acesso', description: e instanceof Error ? e.message : '', variant: 'destructive' });
    }
  }

  return (
    <div className="mt-8 border-t border-gray-100 pt-6 dark:border-border" data-testid="xgestao-obra-acessos">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-foreground">
            <RiShieldUserLine className="size-4 text-primary" /> Equipe da empresa nesta obra
          </h4>
          <p className="text-xs text-gray-500 dark:text-muted-foreground">Pessoas com login no xgestão. Gerencie todos em <Link href="/xgestao/equipe" className="font-semibold text-primary hover:underline">Equipe</Link>.</p>
        </div>
        {!readOnly && (
          <Button type="button" size="sm" variant="outline" onClick={() => setDarAcesso(true)} data-testid="xgestao-obra-dar-acesso">
            <RiUserAddLine /> Dar acesso a alguém da equipe
          </Button>
        )}
      </div>
      {acessos.isLoading ? (
        <p className="text-xs text-muted-foreground">Carregando…</p>
      ) : comAcesso.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">Ninguém da equipe acessa esta obra ainda (além de você).</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {comAcesso.map((p) => (
            <li key={p.membroId} className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 p-3 dark:border-border" data-testid={`xgestao-obra-acesso-${p.membroId}`}>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{p.nome}</p>
                <p className="truncate text-xs text-muted-foreground">{p.status === 'convidado' ? 'Convite pendente' : p.email}</p>
              </div>
              {p.acesso === 'todas' || readOnly ? (
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{ROTULO[p.acesso ?? '']}</span>
              ) : (
                <div className="flex shrink-0 items-center gap-1">
                  <select
                    aria-label={`Acesso de ${p.nome}`}
                    value={p.acesso ?? 'visualizar'}
                    onChange={(e) => void aplicar(p, e.target.value as 'visualizar' | 'editar', 'Permissão alterada')}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    data-testid={`xgestao-obra-acesso-permissao-${p.membroId}`}
                  >
                    <option value="visualizar">Vê</option>
                    <option value="editar">Edita</option>
                  </select>
                  <Button type="button" variant="ghost" size="icon" className="size-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30" aria-label={`Tirar o acesso de ${p.nome}`} onClick={() => setTirar(p)}>
                    <RiUserUnfollowLine />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={darAcesso} onOpenChange={(v) => { setDarAcesso(v); if (!v) setEscolhido(''); }}>
        <DialogContent className="sm:max-w-md" data-testid="xgestao-obra-dar-acesso-dialog">
          <DialogHeader>
            <DialogTitle>Dar acesso a alguém da equipe</DialogTitle>
            <DialogDescription>Escolha quem da sua equipe vai ver ou editar esta obra.</DialogDescription>
          </DialogHeader>
          {semAcesso.length === 0 ? (
            <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">
              Todo mundo da equipe já acessa esta obra. Para incluir alguém novo, convide em <Link href="/xgestao/equipe" className="font-semibold text-primary hover:underline">Equipe</Link>.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="acesso-pessoa">Pessoa</Label>
                <select id="acesso-pessoa" value={escolhido} onChange={(e) => setEscolhido(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="xgestao-obra-dar-acesso-pessoa">
                  <option value="">Selecione…</option>
                  {semAcesso.map((p) => <option key={p.membroId} value={p.membroId}>{p.nome}{p.status === 'convidado' ? ' (convite pendente)' : ''}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Pode</Label>
                <div className="flex gap-2">
                  {(['visualizar', 'editar'] as const).map((v) => (
                    <button key={v} type="button" aria-pressed={permissao === v} onClick={() => setPermissao(v)} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold ${permissao === v ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}>
                      {v === 'visualizar' ? 'Só ver' : 'Ver e editar'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDarAcesso(false)}>Cancelar</Button>
            {semAcesso.length > 0 && (
              <Button
                type="button"
                disabled={!escolhido || mudar.isPending}
                data-testid="xgestao-obra-dar-acesso-confirmar"
                onClick={async () => {
                  await aplicar(semAcesso.find((p) => p.membroId === escolhido), permissao, 'Acesso liberado');
                  setDarAcesso(false);
                  setEscolhido('');
                }}
              >
                {mudar.isPending ? 'Salvando…' : 'Dar acesso'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={tirar !== null} onOpenChange={(v) => { if (!v) setTirar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tirar o acesso de {tirar?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>A pessoa deixa de ver esta obra. Ela continua na equipe e nas outras obras liberadas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={() => { const p = tirar ?? undefined; setTirar(null); void aplicar(p, null, 'Acesso removido'); }}>
              Tirar acesso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
