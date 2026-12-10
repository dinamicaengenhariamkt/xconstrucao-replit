"use client";

// Prevent static generation for auth pages (use dynamic hooks)
export const dynamic = 'force-dynamic'

import React from 'react';
import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { signIn } from "next-auth/react";
import { registerSchema } from "@features/auth/schemas";
import { useAuth } from "@features/auth/hooks/use-auth";
import { useToast } from "@shared/hooks/use-toast";
import { GlassNav } from "@features/landing/components/GlassNav";
import { SiteFooter } from "@features/landing/components/SiteFooter";
import { SiteTemaRaiz } from "@features/landing/components/SiteTemaRaiz";
import { SiteHeroPagina } from "@features/landing/components/SiteHeroPagina";
import { Reveal } from "@features/landing/components/Reveal";
import { useAntiBotPayload } from "@features/auth/hooks/use-anti-bot";
import { HoneypotField } from "@features/auth/components/HoneypotField";
import { PasswordStrengthMeter } from "@features/auth/components/PasswordStrengthMeter";
import { PasswordInput } from "@features/auth/components/PasswordInput";
import { RegistrationRateLimitError } from "@features/auth/utils/register-error";
import { XGESTAO_HOME_ENCODED } from "@features/xgestao/routes";
import {
  IconPerson,
  IconMail,
  IconAlternateEmail,
  IconPhone,
  IconBusiness,
  IconConstruction,
} from '@shared/components/icons';

type RegisterValues = z.infer<typeof registerSchema>;
// Tipo de input do formulário: o checkbox precisa começar como `false`,
// mas o schema exige `literal(true)` no parse. Separar input vs. output evita
// cast unsafe e mantém a validação do zodResolver intacta.
type RegisterFormInput = Omit<RegisterValues, "acceptTerms"> & { acceptTerms: boolean };

const perfilConfig: Record<string, { Icon: React.ComponentType<{ className?: string }>; text: string }> = {
  contratante: { Icon: IconBusiness, text: "Contratante" },
  empreiteiro: { Icon: IconConstruction, text: "Empreiteiro" },
  xgestao: { Icon: IconConstruction, text: "xgestão" },
  // J23 — cadastro de anunciante (outsider que entra direto pela vitrine de anúncios).
  anunciante: { Icon: IconBusiness, text: "Anunciante" },
};

const ROLES_CADASTRO = ["contratante", "empreiteiro", "anunciante"] as const;
function perfilParaRole(perfil: string): "contratante" | "empreiteiro" | "anunciante" {
  if (perfil === "xgestao") return "empreiteiro";
  return (ROLES_CADASTRO as readonly string[]).includes(perfil)
    ? (perfil as "contratante" | "empreiteiro" | "anunciante")
    : "contratante";
}

export default function CadastroPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const submissionLockRef = useRef(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const perfil = searchParams.get("perfil") || "contratante";
  const config = perfilConfig[perfil] || perfilConfig.contratante;
  const { register: registerUser } = useAuth();
  const { toast } = useToast();
  const antiBot = useAntiBotPayload();
  // XG28 — quem se cadastra pelo xgestão chega no dashboard.
  const oauthCallbackUrl = perfil === "xgestao"
    ? `/auth/oauth-success?next=${XGESTAO_HOME_ENCODED}`
    : "/auth/oauth-success";

  useEffect(() => {
    if (perfil === "administrador") {
      router.push("/login?perfil=administrador");
    }
  }, [perfil, router]);

  useEffect(() => {
    if (!retryAt || retryAt <= clockNow) return;
    const timer = window.setTimeout(
      () => setClockNow(Date.now()),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [retryAt, clockNow]);

  const form = useForm<RegisterFormInput>({
    resolver: zodResolver(registerSchema) as never,
    defaultValues: {
      name: "",
      email: "",
      username: "",
      password: "",
      role: perfilParaRole(perfil),
      xgestao: perfil === "xgestao",
      phone: "",
      // XG52 — opt-in de marketing desmarcado por padrão (LGPD).
      marketingOptIn: false,
      acceptTerms: false,
    },
  });

  // J61 — o CPF/CNPJ saiu desta tela. A primeira tela pede só os dados básicos;
  // o documento é coletado no wizard de onboarding (J51, pulável) ou nas
  // Configurações, e só vira obrigatório na porta da ação que precisa dele:
  // publicar obra, enviar proposta, assinar plano, configurar recebimento.
  const passwordValue = form.watch("password");
  const nameValue = form.watch("name");
  const emailValue = form.watch("email");
  const usernameValue = form.watch("username");
  const retryAfterSeconds = retryAt
    ? Math.max(0, Math.ceil((retryAt - clockNow) / 1000))
    : 0;

  const onSubmit = form.handleSubmit(
    async (values) => {
      if (submissionLockRef.current || retryAfterSeconds > 0) return;
      submissionLockRef.current = true;
      setIsLoading(true);
      try {
        await registerUser({
          ...values,
          role: perfilParaRole(perfil),
          xgestao: perfil === "xgestao",
          marketingOptIn: perfil === "xgestao" && values.marketingOptIn === true,
          acceptTerms: true,
          antiBot: perfil === "xgestao" ? await antiBot.prepararPayload() : antiBot.getPayload(),
        });
        toast({
          title: "Conta criada com sucesso!",
          description: "Enviamos um email de confirmação. Verifique sua caixa de entrada.",
        });
        router.push(`/verificar-email?email=${encodeURIComponent(values.email)}`);
      } catch (error: unknown) {
        if (error instanceof RegistrationRateLimitError) {
          setRetryAt(error.retryAt);
          setClockNow(Date.now());
        }
        const message =
          error instanceof Error ? error.message : "Erro ao criar conta. Tente novamente.";
        toast({ title: "Erro no cadastro", description: message, variant: "destructive" });
      } finally {
        submissionLockRef.current = false;
        setIsLoading(false);
      }
    },
    (errors) => {
      const order = ["name", "email", "username", "phone", "password", "acceptTerms"] as const;
      const firstField = order.find((f) => errors[f]?.message);
      const firstMsg = firstField
        ? (errors[firstField]?.message as string)
        : "Verifique os campos destacados.";
      toast({
        title: "Não foi possível criar a conta",
        description: firstMsg,
        variant: "destructive",
      });
    },
  );

  if (perfil === "administrador") return null;

  const errs = form.formState.errors;
  const passwordError = errs.password?.message;
  const nameError = errs.name?.message;
  const emailError = errs.email?.message;
  const usernameError = errs.username?.message;
  const phoneError = errs.phone?.message;
  const termsError = errs.acceptTerms?.message;
  const retryMinutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const retryLabel = retryAfterSeconds < 60
    ? "Tente novamente em menos de 1 minuto"
    : `Tente novamente em ${retryMinutes} ${retryMinutes === 1 ? "minuto" : "minutos"}`;
  const registerDisabled = isLoading || retryAfterSeconds > 0;

  return (
    <SiteTemaRaiz>
    <div className="bg-white dark:bg-[#1C1F22] font-sans text-[#101819] dark:text-white transition-colors duration-300 min-h-screen flex flex-col">
      <GlassNav showAccessButton={false} />
      <SiteHeroPagina compacto migalhas={[{ nome: 'Criar conta' }]} />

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
              data-testid="text-register-title"
            >
              Criar conta
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center mb-8">
              Preencha seus dados para começar
            </p>

            {/* Social Login */}
            <div className="space-y-3 mb-6">
              <button
                type="button"
                onClick={() => {
                   if (window.self !== window.top) {
                     // Cookies SameSite podem ser bloqueados no preview embutido.
                     // Abrir a mesma página fora do iframe preserva a persona.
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
                data-testid="button-google-register"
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

            {/* Register Form */}
            <form onSubmit={onSubmit} className="space-y-4">
              <HoneypotField value={antiBot.website} onChange={antiBot.setWebsite} />
              <div>
                <label className="text-sm font-medium mb-2 block text-[#101819] dark:text-slate-300">Nome completo</label>
                <div className="relative">
                  <IconPerson className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg" />
                  <input
                    type="text"
                    placeholder="Seu nome completo"
                    autoComplete="name"
                    className="w-full pl-10 pr-4 py-3 min-h-12 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:border-[#333333]/40 focus:ring-2 focus:ring-[#333333]/20 dark:focus:border-white/30 dark:focus:ring-white/20"
                    data-testid="input-name"
                    {...form.register("name")}
                  />
                </div>
                {nameError && (
                  <p className="text-xs text-red-500 mt-1" data-testid="text-name-error">{nameError}</p>
                )}
              </div>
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
                {emailError && (
                  <p className="text-xs text-red-500 mt-1" data-testid="text-email-error">{emailError}</p>
                )}
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block text-[#101819] dark:text-slate-300">Usuário</label>
                <div className="relative">
                  <IconAlternateEmail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg" />
                  <input
                    type="text"
                    placeholder="Seu nome de usuário"
                    autoComplete="username"
                    className="w-full pl-10 pr-4 py-3 min-h-12 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:border-[#333333]/40 focus:ring-2 focus:ring-[#333333]/20 dark:focus:border-white/30 dark:focus:ring-white/20"
                    data-testid="input-username"
                    {...form.register("username")}
                  />
                </div>
                {usernameError && (
                  <p className="text-xs text-red-500 mt-1" data-testid="text-username-error">{usernameError}</p>
                )}
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block text-[#101819] dark:text-slate-300">Telefone</label>
                <div className="relative">
                  <IconPhone className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg" />
                  <input
                    type="tel"
                    placeholder="(11) 99999-9999"
                    autoComplete="tel"
                    inputMode="tel"
                    className="w-full pl-10 pr-4 py-3 min-h-12 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:border-[#333333]/40 focus:ring-2 focus:ring-[#333333]/20 dark:focus:border-white/30 dark:focus:ring-white/20"
                    data-testid="input-phone"
                    {...form.register("phone")}
                  />
                </div>
                {phoneError && (
                  <p className="text-xs text-red-500 mt-1" data-testid="text-phone-error">{phoneError}</p>
                )}
              </div>
              <div>
                <label className="text-sm font-medium mb-2 block text-[#101819] dark:text-slate-300">Senha</label>
                <PasswordInput
                  placeholder="Mínimo 8 caracteres"
                  autoComplete="new-password"
                  testId="input-password"
                  {...form.register("password")}
                />
                <PasswordStrengthMeter
                  password={passwordValue ?? ""}
                  context={{
                    name: nameValue ?? "",
                    email: emailValue ?? "",
                    username: usernameValue ?? "",
                  }}
                />
                {passwordError && (
                  <p className="text-xs text-red-500 mt-1" data-testid="text-password-error">
                    {passwordError}
                  </p>
                )}
              </div>

              {/* Terms */}
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-slate-300 accent-[#333333] text-[#333333] focus:ring-[#333333]/20 dark:border-white/20 dark:accent-white mt-0.5"
                  data-testid="checkbox-terms"
                  {...form.register("acceptTerms")}
                />
                <span className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Aceito os{" "}
                  <Link href="/termos" className="font-bold text-[#333333] dark:text-white underline">
                    Termos de Uso
                  </Link>{" "}
                  e a{" "}
                  <Link href="/politica-privacidade" className="font-bold text-[#333333] dark:text-white underline">
                    Política de Privacidade
                  </Link>
                </span>
              </label>
              {termsError && (
                <p className="text-xs text-red-500 -mt-2" data-testid="text-terms-error">{termsError}</p>
              )}

              {/* XG52 — e-mail de marketing: opcional, desmarcado e fora da condição de cadastro. */}
              {perfil === "xgestao" && (
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-slate-300 accent-[#333333] text-[#333333] focus:ring-[#333333]/20 dark:border-white/20 dark:accent-white mt-0.5"
                    data-testid="checkbox-marketing"
                    {...form.register("marketingOptIn")}
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Quero receber dicas e novidades do xgestão por e-mail. Posso sair quando quiser.
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={registerDisabled}
                className="w-full min-h-12 bg-[#333333] text-white font-bold py-3 rounded-full hover:brightness-110 transition-all dark:bg-white dark:text-[#1C1F22] dark:hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40 disabled:opacity-50 text-sm"
                data-testid="button-register"
              >
                {isLoading
                  ? "Cadastrando..."
                  : retryAfterSeconds > 0
                    ? retryLabel
                    : "Criar conta"}
              </button>
            </form>

            {/* Login Link */}
            <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-8">
              Já tem conta?{" "}
              <Link
                href={`/login?perfil=${perfil}`}
                className="font-bold text-[#333333] dark:text-white hover:opacity-70 transition-opacity rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 dark:focus-visible:ring-white/40"
                data-testid="link-login"
              >
                Fazer login
              </Link>
            </p>
          </div>
        </Reveal>
        </div>
      </main>

      <SiteFooter />
    </div>
    </SiteTemaRaiz>
  );
}
