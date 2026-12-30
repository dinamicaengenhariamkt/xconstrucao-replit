'use client';

import { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { SiteTemaRaiz } from '@features/landing/components/SiteTemaRaiz';
import { Button } from '@shared/components/ui/button';
import { Label } from '@shared/components/ui/label';
import { useToast } from '@shared/hooks/use-toast';
import { evaluatePasswordPolicy } from '@features/auth/schemas/password';
import { PasswordStrengthMeter } from '@features/auth/components/PasswordStrengthMeter';
import { PasswordInput } from '@features/auth/components/PasswordInput';
import { IconPassword } from '@shared/components/icons';

/** 30/12/2026 (PRD 57) — quem recebeu o link do convite. */
interface Convite {
  nome: string | null;
  email: string | null;
  empresa: string | null;
  convidadoPor: string | null;
}

type Estado = { tipo: 'carregando' } | { tipo: 'invalido' } | { tipo: 'ok'; convite: Convite };

function Inner() {
  const router = useRouter();
  const search = useSearchParams();
  const token = search.get('token') ?? '';
  const { toast } = useToast();
  const [estado, setEstado] = useState<Estado>(token ? { tipo: 'carregando' } : { tipo: 'invalido' });
  const [pwd, setPwd] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    fetch(`/api/auth/definir-senha-inicial?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!vivo) return;
        if (!res.ok) { setEstado({ tipo: 'invalido' }); return; }
        setEstado({ tipo: 'ok', convite: await res.json() as Convite });
      })
      .catch(() => { if (vivo) setEstado({ tipo: 'ok', convite: { nome: null, email: null, empresa: null, convidadoPor: null } }); });
    return () => { vivo = false; };
  }, [token]);

  const convite = estado.tipo === 'ok' ? estado.convite : null;
  const contexto = { email: convite?.email ?? undefined, name: convite?.nome ?? undefined };
  const politica = pwd ? evaluatePasswordPolicy(pwd, contexto) : null;
  const senhaOk = politica?.valid === true;
  const mismatch = Boolean(pwd && confirm && pwd !== confirm);
  const podeSalvar = senhaOk && confirm.length > 0 && !mismatch && !submitting;
  const primeiroNome = convite?.nome?.trim().split(/\s+/)[0] ?? null;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podeSalvar) {
      setErro(!senhaOk ? (politica?.message ?? 'Crie uma senha que cumpra os critérios abaixo.') : 'As senhas não conferem.');
      return;
    }
    setErro(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/definir-senha-inicial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: pwd, confirmPassword: confirm }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (String(data.message ?? '').includes('Link inválido')) { setEstado({ tipo: 'invalido' }); return; }
        throw new Error(data.message || 'Não foi possível salvar a senha.');
      }
      toast({ title: 'Senha criada!', description: 'Agora é só entrar com seu e-mail e a nova senha.' });
      router.replace('/login?perfil=xgestao');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar a senha.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SiteTemaRaiz>
      <div className="flex min-h-screen flex-col items-center bg-[#F4F5F5] px-4 py-10 font-sans text-[#101819] dark:bg-[#1C1F22] dark:text-white sm:py-16">
        <Image
          src="/images/logo-xconstrucao-horizontal-01.png"
          alt="XConstrução"
          width={320}
          height={96}
          style={{ height: '2.75rem', width: 'auto' }}
          className="dark:invert"
          priority
          data-testid="definir-senha-logo"
        />
        <main className="mt-8 w-full max-w-md">
          <div className="rounded-3xl border border-black/5 bg-white p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#22262A] dark:shadow-none sm:p-10">
            <div className="mb-6 flex justify-center">
              <div className="flex size-16 items-center justify-center rounded-2xl bg-[#333333]/10 dark:bg-white/10">
                <IconPassword className="text-3xl text-[#333333] dark:text-white" />
              </div>
            </div>

            {estado.tipo === 'carregando' && (
              <p className="text-center text-sm text-slate-500 dark:text-slate-400">Conferindo seu convite…</p>
            )}

            {estado.tipo === 'invalido' && (
              <div className="text-center" data-testid="definir-senha-invalido">
                <h1 className="mb-2 text-2xl font-extrabold">Este link não vale mais</h1>
                <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">
                  O convite expirou ou a senha já foi criada. Peça ao responsável pela empresa para reenviar o convite.
                  Se você já criou a senha, é só entrar.
                </p>
                <Button asChild className="w-full"><Link href="/login">Ir para o login</Link></Button>
              </div>
            )}

            {estado.tipo === 'ok' && (
              <>
                <h1 className="mb-2 text-center text-2xl font-extrabold">
                  {primeiroNome ? `Olá, ${primeiroNome}!` : 'Defina sua senha'}
                </h1>
                <p className="mb-8 text-center text-sm text-slate-500 dark:text-slate-400" data-testid="definir-senha-convite">
                  {convite?.empresa
                    ? <>{convite.convidadoPor ?? 'O responsável'} convidou você para a equipe da <strong className="text-[#101819] dark:text-white">{convite.empresa}</strong> no xgestão. Crie sua senha para entrar.</>
                    : 'Crie a senha que você vai usar para entrar na XConstrução.'}
                </p>
                <form className="space-y-4" onSubmit={onSubmit} noValidate>
                  {convite?.email && (
                    <div>
                      <Label className="mb-2 block text-sm font-medium">E-mail de acesso</Label>
                      <p className="rounded-xl bg-[#F4F5F5] px-4 py-3 text-sm dark:bg-white/5" data-testid="definir-senha-email">{convite.email}</p>
                    </div>
                  )}
                  <div>
                    <Label htmlFor="pwd" className="mb-2 block text-sm font-medium">Nova senha</Label>
                    <PasswordInput
                      id="pwd"
                      value={pwd}
                      onChange={(e) => { setPwd(e.target.value); setErro(null); }}
                      placeholder="Mínimo 8 caracteres"
                      autoComplete="new-password"
                      data-testid="input-password"
                    />
                    <PasswordStrengthMeter password={pwd} context={contexto} />
                  </div>
                  <div>
                    <Label htmlFor="confirm" className="mb-2 block text-sm font-medium">Confirmar senha</Label>
                    <PasswordInput
                      id="confirm"
                      value={confirm}
                      onChange={(e) => { setConfirm(e.target.value); setErro(null); }}
                      placeholder="Repita a senha"
                      autoComplete="new-password"
                      data-testid="input-confirm"
                    />
                    {mismatch && <p className="mt-1 text-xs text-red-500">As senhas não conferem.</p>}
                  </div>
                  {erro && <p className="text-sm font-medium text-red-600 dark:text-red-400" role="alert" data-testid="definir-senha-erro">{erro}</p>}
                  <Button type="submit" disabled={!podeSalvar} className="w-full" data-testid="button-submit">
                    {submitting ? 'Salvando…' : 'Criar senha e continuar'}
                  </Button>
                </form>
              </>
            )}
          </div>
          <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Dúvidas? Fale com o responsável pela sua empresa.
          </p>
        </main>
      </div>
    </SiteTemaRaiz>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center">Carregando…</div>}>
      <Inner />
    </Suspense>
  );
}
