"use client";

// Prevent static generation for auth pages (use dynamic hooks)
export const dynamic = 'force-dynamic'

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { signIn } from "next-auth/react";
import { loginSchema } from "@features/auth/schemas";
import { useAuth } from "@features/auth/hooks/use-auth";
import { useAuthStore } from "@features/auth/store/auth-store";
import { resolvePostLoginDestination } from "@features/auth/utils/post-login-destination";
import {
  buildOAuthSuccessCallback,
  getExpectedRoleForLogin,
  getLoginContext,
} from "@features/auth/utils/login-context";
import { XGESTAO_HOME } from "@features/xgestao/routes";
import { useToast } from "@shared/hooks/use-toast";
import { GlassNav } from "@features/landing/components/GlassNav";
import { SiteFooter } from "@features/landing/components/SiteFooter";
import { SiteTemaRaiz } from "@features/landing/components/SiteTemaRaiz";
import { SiteHeroPagina } from "@features/landing/components/SiteHeroPagina";
import { Reveal } from "@features/landing/components/Reveal";
import { useAntiBotPayload } from "@features/auth/hooks/use-anti-bot";
import { HoneypotField } from "@features/auth/components/HoneypotField";
import { PasswordInput } from "@features/auth/components/PasswordInput";
import React from 'react';
import {
  IconMail,
  IconBusiness,
  IconConstruction,
  IconAdminPanelSettings,
} from '@shared/components/icons';

type LoginValues = z.infer<typeof loginSchema>;

const perfilConfig: Record<string, { Icon: React.ComponentType<{ className?: string }>; text: string }> = {
  contratante: { Icon: IconBusiness, text: "Contratante" },
  empreiteiro: { Icon: IconConstruction, text: "Empreiteiro" },
  xgestao: { Icon: IconConstruction, text: "xgestão" },
  administrador: { Icon: IconAdminPanelSettings, text: "Administrador" },
};

export default function LoginPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const oauthError = searchParams.get("error");
  const perfilParam = searchParams.get("perfil");
  const perfil = perfilParam || "contratante";
  const config = perfilConfig[perfil] || perfilConfig.contratante;
  const loginContext = getLoginContext(perfilParam);
  // xgestão é contexto de produto, não role esperada: aceita admin/superadmin
  // ou empreiteiro e só então resolve o destino autorizado.
  const expectedRole = getExpectedRoleForLogin(perfilParam);
  const { login, verifyTwoFactor } = useAuth();
  const { toast } = useToast();
  const antiBot = useAntiBotPayload();
  // XG28 — quem entra pelo OAuth do xgestão sem `next` explícito cai no
  // dashboard, igual a quem entra pelo formulário (`getRedirectPathByRole`).
  const oauthNext = searchParams.get("next") ?? (perfil === "xgestao" ? XGESTAO_HOME : null);
  const oauthCallbackUrl = buildOAuthSuccessCallback(oauthNext, loginContext);

  // 2FA (J22): quando o login pede segundo fator, guardamos o challengeToken e
  // trocamos o formulário pelo input do código.
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [codigo2fa, setCodigo2fa] = useState('');
  const [verificando2fa, setVerificando2fa] = useState(false);

  useEffect(() => {
    if (searchParams.get("reason") !== "session_expired") return;
    toast({
      title: "Sessão expirada",
      description: "Entre novamente para continuar de onde parou.",
      variant: "destructive",
    });
  }, [searchParams, toast]);

  const navegarPosLogin = async () => {
    const user = useAuthStore.getState().user;
    if (user) {
      const next = searchParams.get('next');
      // J51 — desvia ao wizard de onboarding no primeiro acesso (gate via /me).
      const dest = await resolvePostLoginDestination(
        user.role,
        next,
        user.roles,
        user.adminEscopo,
        loginContext,
      );
      router.replace(dest);
    }
  };

  const handleVerificar2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) return;
    setVerificando2fa(true);
    try {
      await verifyTwoFactor(challengeToken, codigo2fa.trim());
      await navegarPosLogin();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Código inválido.';
      toast({ title: 'Verificação falhou', description: message, variant: 'destructive' });
    } finally {
      setVerificando2fa(false);
    }
  };

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setIsLoading(true);
    try {
      const result = await login(values.email, values.password, rememberMe, {
        expectedRole,
        antiBot: perfil === "xgestao" ? await antiBot.prepararPayload() : antiBot.getPayload(),
      });

      // 2FA (J22): conta exige segundo fator — troca o form pelo input do código.
      if (result?.twoFactorRequired && result.challengeToken) {
        setChallengeToken(result.challengeToken);
        setCodigo2fa("");
        return;
      }

      await navegarPosLogin();
    } catch (error: unknown) {
      if (error instanceof Error && error.message.includes("EMAIL_NOT_VERIFIED")) {
        toast({
          title: "Email não verificado",
          description: "Por favor, verifique seu email antes de fazer login. Verifique sua caixa de entrada e spam.",
          variant: "destructive",
        });

        setTimeout(() => {
          router.push(`/verificar-email?email=${encodeURIComponent(values.email)}`);
        }, 2000);

        return;
      }

      const message =
        error instanceof Error
          ? error.message
          : "Erro ao fazer login. Tente novamente.";
      toast({
        title: "Erro no login",
        description: message,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  });

  return (
    <SiteTemaRaiz>
    <div className="bg-white dark:bg-[#1C1F22] font-sans text-[#101819] dark:text-white transition-colors duration-300 min-h-screen flex flex-col">
      <GlassNav showAccessButton={perfil !== "xgestao"} />
      <SiteHeroPagina compacto migalhas={[{ nome: 'Entrar' }]} />

      <main data-app={perfil === "xgestao" ? "xgestao-entrada" : undefined} className="relative z-10 -mt-2 flex flex-1 justify-center px-4 pb-16 sm:px-6 sm:pb-24">
        <div className="w-full max-w-md">
        <Reveal y={12}>
          <div
            className="rounded-3xl border border-black/5 bg-white p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.18)] sm:p-10 dark:border-white/10 dark:bg-[#22262A] dark:shadow-none"
          >
            {/* Badge de Perfil */}
            <div className="flex justify-center mb-8">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#333333]/10 text-[#333333] dark:bg-white/10 dark:text-white text-sm font-bold uppercase tracking-wider">
                <config.Icon className="text-lg" />
                <span data-testid="text-perfil-badge">{config.text}</span>
              </div>
            </div>

            <h2
              className="text-2xl font-extrabold text-center mb-2"
              data-testid="text-login-title"
            >
              {challengeToken ? "Verificação em duas etapas" : "Bem-vindo de volta"}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center mb-8">
              {challengeToken
                ? "Digite o código de 6 dígitos do seu app autenticador."
                : "Acesse sua conta para continuar"}
            </p>
            {oauthError && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400 text-center mb-5">
                {oauthError === "Configuration"
                  ? "O acesso com Google está indisponível no momento. Você ainda pode entrar com email e senha."
                   : oauthError === "MissingCSRF"
                     ? "O navegador não enviou o cookie de segurança do Google. Abra o aplicativo em uma nova aba e tente novamente."
                  : "Não foi possível entrar com Google. Tente novamente ou use seu email e senha."}
              </p>
            )}

            {/* Segundo passo do 2FA */}
            {challengeToken ? (
              <form onSubmit={handleVerificar2fa} className="space-y-4" data-testid="form-2fa">
                <div>
                  <label className="text-sm font-medium mb-2 block text-[#101819] dark:text-slate-300">Código de verificação</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    placeholder="000000 ou código de recuperação"
                    value={codigo2fa}
                    onChange={(e) => setCodigo2fa(e.target.value)}
                    className="w-full px-4 py-3 min-h-12 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors tracking-widest text-center focus:outline-none focus:border-[#333333]/40 focus:ring-2 focus:ring-[#333333]/20 dark:focus:border-white/30 dark:focus:ring-white/20"
                    data-testid="input-codigo-2fa"
                  />
                </div>
                <button
                  type="submit"
                  disabled={verificando2fa || codigo2fa.trim().length < 6}
                  className="w-full min-h-12 bg-[#333333] text-white font-bold py-3 rounded-full hover:brightness-110 transition-all dark:bg-white dark:text-[#1C1F22] dark:hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40 disabled:opacity-50 text-sm"
                  data-testid="button-verificar-2fa"
                >
                  {verificando2fa ? "Verificando..." : "Verificar e entrar"}
                </button>
                <button
                  type="button"
                  onClick={() => { setChallengeToken(null); setCodigo2fa(""); }}
                  className="w-full text-sm text-slate-500 dark:text-slate-400 hover:opacity-70 transition-opacity"
                  data-testid="button-voltar-login"
                >
                  Voltar
                </button>
              </form>
            ) : (
            <>
            {/* Social Login */}
            <div className="space-y-3 mb-6">
              <button
                type="button"
                onClick={() => {
                   if (window.self !== window.top) {
                     // Cookies SameSite podem ser bloqueados no preview embutido.
                     // O OAuth precisa começar em uma aba de primeira parte.
                     const tab = window.open(window.location.href, "_blank");
                     if (tab) {
                       tab.opener = null;
                     } else {
                       toast({
                         title: "Abra o aplicativo em uma nova aba",
                         description: "O navegador bloqueou a nova aba. Abra o preview fora do Replit e clique novamente em Continuar com Google.",
                         variant: "destructive",
                       });
                     }
                     return;
                   }
                  const persona = perfil === "empreiteiro" || perfil === "xgestao" ? perfil : "contratante";
                  document.cookie = `x_signup_persona=${persona}; path=/; max-age=600; SameSite=Lax`;
                  signIn("google", { callbackUrl: oauthCallbackUrl });
                }}
                className="w-full flex items-center justify-center gap-3 min-h-12 py-3 px-4 rounded-xl border border-slate-200 bg-white dark:bg-white/5 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40 text-sm font-medium"
                data-testid="button-google-login"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                </svg>
                Continuar com Google
              </button>
            </div>

            {/* Divider */}
            <div className="flex items-center gap-4 mb-6">
              <div className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
              <span className="text-xs text-slate-400 font-medium uppercase">ou</span>
              <div className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
            </div>

            {/* Login Form */}
            <form onSubmit={onSubmit} className="space-y-4">
              <HoneypotField value={antiBot.website} onChange={antiBot.setWebsite} />
              <div>
                <label className="text-sm font-medium mb-2 block text-[#101819] dark:text-slate-300">Email</label>
                <div className="relative">
                  <IconMail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg" />
                  <input
                    type="email"
                    placeholder="seu@email.com"
                    autoComplete="email"
                    className="w-full pl-10 pr-4 py-3 min-h-12 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:border-[#333333]/40 focus:ring-2 focus:ring-[#333333]/20 dark:focus:border-white/30 dark:focus:ring-white/20"
                    data-testid="input-email"
                    {...form.register("email")}
                  />
                </div>
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block text-[#101819] dark:text-slate-300">Senha</label>
                <PasswordInput
                  placeholder="Sua senha"
                  autoComplete="current-password"
                  testId="input-password"
                  {...form.register("password")}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-[#333333] text-[#333333] focus:ring-[#333333]/20 dark:border-white/20 dark:accent-white"
                    data-testid="checkbox-remember"
                  />
                  <span className="text-sm text-slate-500 dark:text-slate-400">Lembrar de mim</span>
                </label>
                <Link
                  href="/recuperar-senha"
                  className="-my-2 py-2 text-sm font-medium text-[#333333] dark:text-white hover:opacity-70 transition-opacity rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40"
                  data-testid="link-forgot-password"
                >
                  Esqueci minha senha
                </Link>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-12 bg-[#333333] text-white font-bold py-3 rounded-full hover:brightness-110 transition-all dark:bg-white dark:text-[#1C1F22] dark:hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40 disabled:opacity-50 text-sm"
                data-testid="button-login"
              >
                {isLoading ? "Entrando..." : "Entrar"}
              </button>
            </form>

            {/* Cadastro Link */}
            {perfil !== "administrador" && (
              <p
                className="text-center text-sm text-slate-500 dark:text-slate-400 mt-8"
                data-testid="cadastro-container"
              >
                Não tem conta?{" "}
                <Link
                  href={`/cadastro?perfil=${perfil}`}
                  className="font-bold text-[#333333] dark:text-white hover:opacity-70 transition-opacity rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40"
                  data-testid="link-register"
                >
                  Cadastre-se
                </Link>
              </p>
            )}
            </>
            )}
          </div>
        </Reveal>
        </div>
      </main>

      <SiteFooter />
    </div>
    </SiteTemaRaiz>
  );
}
