'use client';

// Cópia da seção "Perfil" das Configurações da plataforma (app/admin/configuracoes),
// trazida para o xgestão para que a tela do admin xgestão não dependa daquela página.
// Só dados pessoais, senha, verificação em duas etapas e sessões do próprio administrador.

import { useState, useEffect } from 'react';
import { RiSave3Line, RiLockPasswordLine, RiComputerLine, RiUploadCloud2Line, RiLoader4Line } from 'react-icons/ri';
import { TwoFactorSection } from '@features/auth/components/TwoFactorSection';
import { useUser } from '@features/auth/store/auth-store';
import { Card, CardContent, CardHeader } from '@shared/components/ui/card';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Textarea } from '@shared/components/ui/textarea';
import { Badge } from '@shared/components/ui/badge';
import { Skeleton } from '@shared/components/ui/skeleton';
import { Avatar, AvatarFallback, AvatarImage } from '@shared/components/ui/avatar';
import { cn } from '@shared/lib/utils';
import { useToast } from '@shared/hooks/use-toast';
import { useSessoes, useRevokeSessao } from '@features/perfil/hooks/use-preferencias';
import { usePerfilAdmin, useUpdatePerfilAdmin } from '@features/perfil/hooks/use-perfil';
import { useUpload } from '@features/shared/hooks/use-uploads';
import { formatPhone, unformatPhone, isPhoneValid } from '@shared/lib/masks';
import { IDIOMA_OPTIONS, TIMEZONE_OPTIONS } from '@features/perfil/constants';
import { FieldRow, SectionTitle, SelectField } from './blocos';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

function SessoesAtivasCard() {
  const { toast } = useToast();
  const { data: sessoes, isLoading } = useSessoes();
  const { mutateAsync: revoke, isPending: revoking } = useRevokeSessao();

  const handleRevoke = async (id: string) => {
    try {
      await revoke(id);
      toast({ title: 'Sessão encerrada', description: 'A sessão remota foi encerrada com sucesso.' });
    } catch (err) {
      toast({ title: 'Erro ao encerrar sessão', description: err instanceof Error ? err.message : 'Tente novamente.', variant: 'destructive' });
    }
  };

  const formatDate = (iso: string | null) => {
    if (!iso) return '-';
    try { return new Date(iso).toLocaleString('pt-BR'); } catch { return iso; }
  };

  return (
    <Card className="rounded-xl border border-card-border dark:border-gray-800">
      <CardHeader className="p-6 pb-2">
        <SectionTitle>Sessões ativas</SectionTitle>
      </CardHeader>
      <CardContent className="p-6 pt-2 flex flex-col gap-3">
        {isLoading ? (
          <Skeleton className="h-20 w-full rounded-xl" />
        ) : !sessoes || sessoes.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="text-sessoes-empty">
            Nenhuma sessão registrada no momento.
          </p>
        ) : (
          sessoes.map((session) => (
            <div
              key={session.id}
              data-testid={`row-sessao-${session.id}`}
              className="flex items-center gap-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-card-border dark:border-gray-700"
            >
              <div className="w-9 h-9 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center shrink-0">
                <RiComputerLine className="w-4 h-4 text-gray-500 dark:text-gray-400" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                    {session.userAgent || 'Dispositivo desconhecido'}
                  </p>
                  {session.current && (
                    <Badge className="bg-[#22846D]/10 text-[#22846D] border-0 text-xs">Sessão atual</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {(session.ip || 'IP desconhecido')} · último uso {formatDate(session.lastUsedAt)}
                </p>
              </div>
              {!session.current && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleRevoke(session.id)}
                  disabled={revoking}
                  data-testid={`button-revogar-sessao-${session.id}`}
                  className="text-red-600 border-red-200 hover:bg-red-50 dark:text-red-400 dark:border-red-900/30 dark:hover:bg-red-900/10"
                >
                  Encerrar
                </Button>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}


export function SecaoPerfilAdmin() {
  const { toast } = useToast();
  const me = useUser();
  const cargo = me?.role === 'superadmin' ? 'Super admin' : 'Administrador xgestão';
  const { data: perfil, isLoading } = usePerfilAdmin();
  const { mutateAsync: updatePerfil, isPending: saving } = useUpdatePerfilAdmin();

  const [dados, setDados] = useState({
    nome: '',
    email: '',
    telefone: '',
    bio: '',
    idioma: 'pt-BR',
    timezone: 'America/Sao_Paulo',
  });
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    if (perfil) {
      setDados({
        nome: perfil.name ?? '',
        email: perfil.email ?? '',
        telefone: perfil.phone ?? '',
        bio: perfil.bio ?? '',
        idioma: perfil.idioma || 'pt-BR',
        timezone: perfil.timezone || 'America/Sao_Paulo',
      });
      setAvatarUrl(perfil.avatarUrl ?? null);
    }
  }, [perfil]);

  const [senha, setSenha] = useState({
    atual: '',
    nova: '',
    confirmar: '',
  });

  const senhaError = senha.nova && senha.confirmar && senha.nova !== senha.confirmar;
  const senhaValida = senha.atual && senha.nova && senha.confirmar && !senhaError;

  const setDado = (key: keyof typeof dados) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDados((prev) => ({ ...prev, [key]: e.target.value }));

  const setSenhaField = (key: keyof typeof senha) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setSenha((prev) => ({ ...prev, [key]: e.target.value }));

  const { upload: uploadAvatarFile, pending: avatarUploading, progress: avatarProgress } = useUpload();
  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await uploadAvatarFile({ file, kind: 'avatar' });
      const url = result.publicUrl ?? null;
      setAvatarUrl(url);
      await updatePerfil({ avatarUrl: url });
      toast({ title: 'Foto atualizada', description: 'Sua foto de perfil foi salva.' });
    } catch (err) {
      toast({
        title: 'Erro ao enviar foto',
        description: err instanceof Error ? err.message : 'Tente um arquivo menor.',
        variant: 'destructive',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveDados = async () => {
    if (dados.telefone && !isPhoneValid(dados.telefone)) {
      toast({ title: 'Telefone inválido', description: 'Informe DDD + número completo.', variant: 'destructive' });
      return;
    }
    try {
      await updatePerfil({
        name: dados.nome,
        phone: dados.telefone ? unformatPhone(dados.telefone) : null,
        bio: dados.bio.trim() || null,
        idioma: dados.idioma,
        timezone: dados.timezone,
      });
      toast({ title: 'Dados salvos', description: 'Suas informações pessoais foram atualizadas.' });
    } catch {
      toast({ title: 'Erro', description: 'Falha ao salvar.', variant: 'destructive' });
    }
  };

  const [senhaLoading, setSenhaLoading] = useState(false);
  const handleAlterarSenha = async () => {
    if (!senhaValida) return;
    setSenhaLoading(true);
    try {
      const res = await fetchSeguro('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          currentPassword: senha.atual,
          newPassword: senha.nova,
          confirmPassword: senha.confirmar,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: 'Não foi possível alterar a senha',
          description: data.message ?? 'Tente novamente.',
          variant: 'destructive',
        });
        return;
      }
      toast({ title: 'Senha alterada', description: data.message ?? 'Sua senha foi atualizada com sucesso.' });
      setSenha({ atual: '', nova: '', confirmar: '' });
    } catch {
      toast({ title: 'Erro de rede', description: 'Não foi possível contatar o servidor.', variant: 'destructive' });
    } finally {
      setSenhaLoading(false);
    }
  };

  if (isLoading || !perfil) {
    return <div className="flex flex-col gap-4"><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>;
  }

  const initials = (dados.nome || dados.email || 'A')
    .split(/\s+/).map((s) => s[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

  return (
    <div className="flex flex-col gap-6">
      {/* Dados pessoais */}
      <Card className="rounded-xl border border-card-border dark:border-gray-800">
        <CardHeader className="p-6 pb-0">
          <SectionTitle>Dados pessoais</SectionTitle>
        </CardHeader>
        <CardContent className="p-6 pt-4 flex flex-col gap-5">
          <div className="flex items-center gap-5">
            <Avatar className="h-20 w-20" data-testid="xgestao-config-avatar">
              {avatarUrl && <AvatarImage src={avatarUrl} alt={dados.nome || 'avatar'} />}
              <AvatarFallback className="bg-primary text-white text-xl font-bold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col gap-1.5">
              <label
                className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-gray-200 dark:border-gray-700 text-sm cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 w-fit"
                data-testid="button-upload-avatar"
              >
                {avatarUploading ? (
                  <RiLoader4Line className="w-4 h-4 animate-spin" />
                ) : (
                  <RiUploadCloud2Line className="w-4 h-4" />
                )}
                {avatarUploading ? `Enviando... ${avatarProgress}%` : 'Enviar foto'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleAvatarChange}
                  data-testid="input-avatar-file"
                  disabled={avatarUploading}
                />
              </label>
              <p className="text-xs text-muted-foreground">JPG, PNG ou WebP até 2 MB.</p>
            </div>
          </div>
          <FieldRow label="Nome completo">
            <Input value={dados.nome} onChange={setDado('nome')} placeholder="Seu nome completo" data-testid="input-perfil-nome" />
          </FieldRow>
          <FieldRow label="E-mail" description="Usado para login. Contate o suporte para alterar.">
            <Input type="email" value={dados.email} disabled className="opacity-60 cursor-not-allowed" data-testid="input-perfil-email" />
          </FieldRow>
          <FieldRow label="Telefone" description="Número de contato para suporte e autenticação.">
            <Input
              type="tel"
              value={formatPhone(dados.telefone)}
              onChange={(e) => setDados((p) => ({ ...p, telefone: unformatPhone(e.target.value) }))}
              placeholder="(11) 90000-0000"
              data-testid="input-perfil-telefone"
            />
          </FieldRow>
          <FieldRow label="Bio" description="Apresentação curta sobre você (até 400 caracteres).">
            <Textarea
              value={dados.bio}
              onChange={(e) => setDados((p) => ({ ...p, bio: e.target.value }))}
              maxLength={400}
              rows={3}
              placeholder="Conte um pouco sobre você..."
              className="resize-none"
              data-testid="input-perfil-bio"
            />
            <p className="text-xs text-muted-foreground text-right">{dados.bio.length}/400</p>
          </FieldRow>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <FieldRow label="Idioma">
              <SelectField
                value={dados.idioma}
                onChange={(v) => setDados((p) => ({ ...p, idioma: v }))}
                options={IDIOMA_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
              />
            </FieldRow>
            <FieldRow label="Fuso horário">
              <SelectField
                value={dados.timezone}
                onChange={(v) => setDados((p) => ({ ...p, timezone: v }))}
                options={TIMEZONE_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
              />
            </FieldRow>
          </div>
          <FieldRow label="Cargo" description="Definido pelo sistema. Contate o suporte para alterar.">
            <Input value={cargo} disabled className="opacity-60 cursor-not-allowed" />
          </FieldRow>
          <div className="flex justify-end">
            <Button onClick={handleSaveDados} disabled={saving} data-testid="button-salvar-perfil">
              <RiSave3Line className="w-4 h-4 mr-2" />
              {saving ? 'Salvando...' : 'Salvar dados'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Segurança da conta */}
      <Card className="rounded-xl border border-card-border dark:border-gray-800">
        <CardHeader className="p-6 pb-0">
          <SectionTitle>Segurança da conta</SectionTitle>
        </CardHeader>
        <CardContent className="p-6 pt-4 flex flex-col gap-5">
          <FieldRow label="Senha atual">
            <Input
              type="password"
              value={senha.atual}
              onChange={setSenhaField('atual')}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </FieldRow>
          <FieldRow label="Nova senha" description="Mínimo de 8 caracteres.">
            <Input
              type="password"
              value={senha.nova}
              onChange={setSenhaField('nova')}
              placeholder="••••••••"
              autoComplete="new-password"
            />
          </FieldRow>
          <FieldRow label="Confirmar nova senha">
            <Input
              type="password"
              value={senha.confirmar}
              onChange={setSenhaField('confirmar')}
              placeholder="••••••••"
              autoComplete="new-password"
              className={cn(senhaError ? 'border-red-400 focus-visible:ring-red-400' : '')}
            />
            {senhaError && (
              <p className="text-xs text-red-500 mt-1">As senhas não coincidem.</p>
            )}
          </FieldRow>
          <div className="flex justify-end">
            <button
              onClick={handleAlterarSenha}
              disabled={!senhaValida}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RiLockPasswordLine className="w-4 h-4" />
              Alterar senha
            </button>
          </div>
        </CardContent>
      </Card>

      <TwoFactorSection />

      <SessoesAtivasCard />
    </div>
  );
}
