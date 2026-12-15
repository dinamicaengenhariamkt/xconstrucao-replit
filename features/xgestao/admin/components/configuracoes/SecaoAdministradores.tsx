'use client';

// Administradores do xgestão. Baseado no UsuariosTab das Configurações da
// plataforma, mas só com administradores e falando com /api/admin/xgestao/administradores.
// O servidor decide quem pode agir; a tela só esconde o que não vale para quem está vendo.

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RiUserAddLine, RiKeyLine, RiUserUnfollowLine, RiUserFollowLine, RiCheckLine, RiFileCopyLine,
} from 'react-icons/ri';
import { Card, CardContent, CardHeader } from '@shared/components/ui/card';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Badge } from '@shared/components/ui/badge';
import { Skeleton } from '@shared/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@shared/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { apiRequest } from '@shared/lib/queryClient';
import {
  alvoGerenciavelNoXgestao,
  DESCRICAO_PERFIL_ADMINISTRADOR,
  perfilAdministrador,
  ROTULO_PERFIL_ADMINISTRADOR,
  type TipoAdministrador,
} from '@features/xgestao/admin/lib/administradores';
import { SectionTitle } from './blocos';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

type SenhaModo = 'manual' | 'random' | 'link';

interface Administrador {
  id: string;
  name: string;
  email: string;
  role: string;
  adminEscopo: string | null;
  ativo: boolean;
  mustChangePassword: boolean;
}

interface Lista {
  rows: Administrador[];
  podeGerenciar: boolean;
  meuId: string;
}

const CHAVE = ['/api/admin/xgestao/administradores'];

export function SecaoAdministradores() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [resetAlvo, setResetAlvo] = useState<Administrador | null>(null);

  const { data, isLoading, isError } = useQuery<Lista>({
    queryKey: CHAVE,
    queryFn: async () => {
      const r = await fetchSeguro('/api/admin/xgestao/administradores', { credentials: 'include', cache: 'no-store' });
      if (!r.ok) throw new Error('Falha ao carregar administradores');
      return r.json();
    },
  });

  const alternarAtivo = useMutation({
    mutationFn: async ({ id, ativo }: { id: string; ativo: boolean }) =>
      apiRequest('POST', `/api/admin/xgestao/administradores/${id}/ativo`, { ativo }),
    onSuccess: (_r, vars) => {
      qc.invalidateQueries({ queryKey: CHAVE });
      toast({ title: vars.ativo ? 'Administrador reativado' : 'Administrador desativado' });
    },
    onError: (e: unknown) => toast({ title: 'Não foi possível alterar', description: e instanceof Error ? e.message : '', variant: 'destructive' }),
  });

  if (isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (isError || !data) {
    return <p className="text-sm text-muted-foreground">Não foi possível carregar os administradores. Tente de novo em instantes.</p>;
  }

  const { rows, podeGerenciar, meuId } = data;

  return (
    <div className="flex flex-col gap-6" data-testid="xgestao-config-administradores">
      <Card className="rounded-xl border border-card-border dark:border-gray-800">
        <CardHeader className="p-6 pb-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <SectionTitle>Administradores</SectionTitle>
              <p className="-mt-2 text-sm text-muted-foreground">
                {podeGerenciar
                  ? 'Adicione quem ajuda a administrar o xgestão. O admin xgestão só acessa esta área.'
                  : 'Só o superadmin adiciona ou desativa administradores.'}
              </p>
            </div>
            {podeGerenciar && (
              <Button onClick={() => setNovo(true)} data-testid="xgestao-admin-novo">
                <RiUserAddLine className="mr-2" />
                Adicionar administrador
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-6 pt-4">
          <ul className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800">
            {rows.map((a) => {
              const perfil = perfilAdministrador(a);
              const gerenciavel = podeGerenciar && alvoGerenciavelNoXgestao(a);
              const souEu = a.id === meuId;
              return (
                <li key={a.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center" data-testid={`xgestao-admin-${a.id}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{a.name}</p>
                      {souEu && <span className="text-xs text-muted-foreground">(você)</span>}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{a.email}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" title={DESCRICAO_PERFIL_ADMINISTRADOR[perfil]} data-testid={`xgestao-admin-perfil-${a.id}`}>
                        {ROTULO_PERFIL_ADMINISTRADOR[perfil]}
                      </Badge>
                      <Badge variant={a.ativo ? 'default' : 'destructive'}>{a.ativo ? 'Ativo' : 'Inativo'}</Badge>
                      {a.mustChangePassword && (
                        <Badge variant="outline" className="border-amber-200 text-amber-700 dark:border-amber-900/40 dark:text-amber-300">Trocar senha</Badge>
                      )}
                    </div>
                  </div>
                  {gerenciavel && (
                    <div className="flex gap-2 sm:justify-end">
                      <Button size="sm" variant="outline" onClick={() => setResetAlvo(a)} data-testid={`xgestao-admin-senha-${a.id}`}>
                        <RiKeyLine className="mr-1.5" />
                        Nova senha
                      </Button>
                      {!souEu && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => alternarAtivo.mutate({ id: a.id, ativo: !a.ativo })}
                          disabled={alternarAtivo.isPending}
                          data-testid={`xgestao-admin-ativo-${a.id}`}
                        >
                          {a.ativo ? <RiUserUnfollowLine className="mr-1.5" /> : <RiUserFollowLine className="mr-1.5" />}
                          {a.ativo ? 'Desativar' : 'Reativar'}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Dialog open={novo} onOpenChange={setNovo}>
        {novo && <NovoAdministradorDialog onClose={() => setNovo(false)} />}
      </Dialog>
      <Dialog open={!!resetAlvo} onOpenChange={(o) => !o && setResetAlvo(null)}>
        {resetAlvo && <NovaSenhaDialog alvo={resetAlvo} onClose={() => setResetAlvo(null)} />}
      </Dialog>
    </div>
  );
}

function SeletorSenha({ modo, onModo, manual, onManual }: { modo: SenhaModo; onModo: (m: SenhaModo) => void; manual: string; onManual: (v: string) => void }) {
  return (
    <>
      <div>
        <Label>Como definir a senha</Label>
        <Select value={modo} onValueChange={(v) => onModo(v as SenhaModo)}>
          <SelectTrigger data-testid="xgestao-admin-senha-modo"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="random">Gerar senha temporária (recomendado)</SelectItem>
            <SelectItem value="manual">Definir senha manualmente</SelectItem>
            <SelectItem value="link">Enviar link por e-mail</SelectItem>
          </SelectContent>
        </Select>
        <p className="mt-1 text-xs text-muted-foreground">A pessoa troca a senha no primeiro acesso.</p>
      </div>
      {modo === 'manual' && (
        <div>
          <Label>Senha temporária</Label>
          <Input value={manual} onChange={(e) => onManual(e.target.value)} placeholder="Mínimo 8 caracteres" data-testid="xgestao-admin-senha-manual" />
        </div>
      )}
    </>
  );
}

function NovoAdministradorDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [tipo, setTipo] = useState<TipoAdministrador>('admin');
  const [senhaModo, setSenhaModo] = useState<SenhaModo>('random');
  const [senhaManual, setSenhaManual] = useState('');
  const [resultado, setResultado] = useState<{ passwordPlain: string | null; setupUrl: string | null } | null>(null);

  const criar = useMutation({
    mutationFn: async () => apiRequest('POST', '/api/admin/xgestao/administradores', {
      name, email, tipo, senhaModo, senhaManual: senhaManual || undefined,
    }),
    onSuccess: async (res) => {
      const data = await res.json();
      qc.invalidateQueries({ queryKey: CHAVE });
      setResultado({ passwordPlain: data.passwordPlain, setupUrl: data.setupUrl });
      toast({ title: 'Administrador adicionado' });
    },
    onError: (e: unknown) => toast({ title: 'Não foi possível adicionar', description: e instanceof Error ? e.message : '', variant: 'destructive' }),
  });

  if (resultado) {
    return (
      <DialogContent>
        <DialogHeader><DialogTitle>Administrador adicionado</DialogTitle></DialogHeader>
        <Credencial {...resultado} />
        <DialogFooter><Button onClick={onClose} data-testid="xgestao-admin-fechar">Fechar</Button></DialogFooter>
      </DialogContent>
    );
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Adicionar administrador</DialogTitle>
        <DialogDescription>Ele entra pelo mesmo login, com o e-mail informado.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div><Label>Nome completo</Label><Input value={name} onChange={(e) => setName(e.target.value)} data-testid="xgestao-admin-nome" /></div>
        <div><Label>E-mail</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="xgestao-admin-email" /></div>
        <div>
          <Label>Tipo de acesso</Label>
          <Select value={tipo} onValueChange={(v) => setTipo(v as TipoAdministrador)}>
            <SelectTrigger data-testid="xgestao-admin-tipo"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin xgestão</SelectItem>
              <SelectItem value="superadmin">Super admin</SelectItem>
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground" data-testid="xgestao-admin-tipo-descricao">
            {DESCRICAO_PERFIL_ADMINISTRADOR[tipo === 'superadmin' ? 'superadmin' : 'admin-xgestao']}
          </p>
        </div>
        <SeletorSenha modo={senhaModo} onModo={setSenhaModo} manual={senhaManual} onManual={setSenhaManual} />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => criar.mutate()} disabled={criar.isPending} data-testid="xgestao-admin-confirmar">
          {criar.isPending ? 'Adicionando...' : 'Adicionar'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function NovaSenhaDialog({ alvo, onClose }: { alvo: Administrador; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [senhaModo, setSenhaModo] = useState<SenhaModo>('random');
  const [senhaManual, setSenhaManual] = useState('');
  const [resultado, setResultado] = useState<{ passwordPlain: string | null; setupUrl: string | null } | null>(null);

  const gerar = useMutation({
    mutationFn: async () => apiRequest('POST', `/api/admin/xgestao/administradores/${alvo.id}/reset-password`, {
      senhaModo, senhaManual: senhaManual || undefined,
    }),
    onSuccess: async (res) => {
      const data = await res.json();
      qc.invalidateQueries({ queryKey: CHAVE });
      setResultado({ passwordPlain: data.passwordPlain, setupUrl: data.setupUrl });
      toast({ title: 'Nova senha gerada' });
    },
    onError: (e: unknown) => toast({ title: 'Não foi possível gerar', description: e instanceof Error ? e.message : '', variant: 'destructive' }),
  });

  if (resultado) {
    return (
      <DialogContent>
        <DialogHeader><DialogTitle>Nova senha de {alvo.name}</DialogTitle></DialogHeader>
        <Credencial {...resultado} />
        <DialogFooter><Button onClick={onClose}>Fechar</Button></DialogFooter>
      </DialogContent>
    );
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Nova senha para {alvo.name}</DialogTitle>
        <DialogDescription>A senha atual para de funcionar assim que você confirmar.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <SeletorSenha modo={senhaModo} onModo={setSenhaModo} manual={senhaManual} onManual={setSenhaManual} />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => gerar.mutate()} disabled={gerar.isPending} data-testid="xgestao-admin-senha-confirmar">
          {gerar.isPending ? 'Gerando...' : 'Gerar nova senha'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function Credencial({ passwordPlain, setupUrl }: { passwordPlain: string | null; setupUrl: string | null }) {
  const { toast } = useToast();
  const [copiado, setCopiado] = useState<string | null>(null);
  const copiar = (texto: string, qual: string) => {
    navigator.clipboard.writeText(texto).then(() => {
      setCopiado(qual);
      toast({ title: 'Copiado!' });
      setTimeout(() => setCopiado(null), 1500);
    });
  };
  return (
    <div className="space-y-3">
      {passwordPlain && (
        <div className="rounded-md border bg-amber-50 p-3 dark:bg-amber-950/30">
          <div className="mb-1 text-xs font-medium text-amber-900 dark:text-amber-200">Senha temporária (aparece só agora)</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all text-sm" data-testid="xgestao-admin-senha-gerada">{passwordPlain}</code>
            <Button size="sm" variant="outline" onClick={() => copiar(passwordPlain, 'senha')} aria-label="Copiar senha">
              {copiado === 'senha' ? <RiCheckLine /> : <RiFileCopyLine />}
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Envie à pessoa por um canal seguro. Ela troca no primeiro acesso.</p>
        </div>
      )}
      {setupUrl && (
        <div className="rounded-md border bg-slate-50 p-3 dark:bg-slate-900/40">
          <div className="mb-1 text-xs font-medium">Link para definir a senha (vale 24h)</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all text-xs">{setupUrl}</code>
            <Button size="sm" variant="outline" onClick={() => copiar(setupUrl, 'link')} aria-label="Copiar link">
              {copiado === 'link' ? <RiCheckLine /> : <RiFileCopyLine />}
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Também enviado por e-mail.</p>
        </div>
      )}
    </div>
  );
}
