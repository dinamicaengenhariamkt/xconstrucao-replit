/**
 * Zustand Store para Autenticação
 * Substitui o Context API com melhor performance e DX
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { queryClient } from '@shared/lib/queryClient';
import { buildLogoutRedirect, type LogoutPersona } from '@features/auth/utils/logout-redirect';
import { RegistrationRateLimitError } from '@features/auth/utils/register-error';
import { comTravaEntreAbas } from '@features/auth/utils/trava-entre-abas';
import { emXgestao } from '@features/xgestao/sincronia/envio';

/** A última renovação parou na rede, não numa recusa do servidor. */
let falhaDeRede = false;
/** O servidor falhou (5xx) ao renovar: não prova que a sessão acabou. */
let falhaDoServidor = false;
/** A última renovação não deu certo, mas também não foi recusada. */
export const renovacaoInconclusiva = () => falhaDeRede || falhaDoServidor;

// Tipos
interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  // J23 — multi-role: papéis efetivos (primário + aditivos). Vem de login/refresh.
  roles?: string[];
  image?: string | null;
  avatarUrl?: string | null;
  canManageUsers?: boolean;
  // XG06 — escopo administrativo ("global" | "xgestao"). Ausente ⇒ "global".
  // Usado só para MONTAR a navegação; a autorização real é server-side.
  adminEscopo?: string;
  // J51 — gate do wizard de onboarding. Pode não vir em todas as respostas de
  // login/refresh; o gate pós-login confirma via /api/auth/me quando ausente.
  onboardingConcluido?: boolean;
}

interface RegisterData {
  name: string;
  email: string;
  username: string;
  password: string;
  role: string;
  phone?: string;
  cpfCnpj?: string;
  marketingOptIn?: boolean;
  acceptTerms: true;
}

interface AuthState {
  // Estado
  user: User | null;
  isLoading: boolean;

  // Refs internos (não expostos)
  _abortController: AbortController | null;
  _hasCheckedAuth: boolean;
  _skipInitialCheck: boolean;
  // XG10 — refresh em voo, compartilhado por todos os chamadores concorrentes.
  _refreshPromise: Promise<boolean> | null;

  // Actions
  setUser: (user: User | null) => void;
  setLoading: (loading: boolean) => void;
  setHasCheckedAuth: (checked: boolean) => void;
  setSkipInitialCheck: (skip: boolean) => void;

  login: (
    email: string,
    password: string,
    rememberMe?: boolean,
    options?: { expectedRole?: string; antiBot?: { website: string; mountedAt: number } }
  ) => Promise<{ twoFactorRequired: boolean; challengeToken?: string }>;
  // 2º passo do login (J22): troca o challengeToken + código por uma sessão.
  verifyTwoFactor: (challengeToken: string, codigo: string) => Promise<void>;
  register: (data: RegisterData & { antiBot?: { website: string; mountedAt: number } }) => Promise<void>;
  logout: (options?: LogoutOptions) => Promise<{ persona: LogoutPersona; redirect: string }>;
  refreshToken: (signal?: AbortSignal) => Promise<boolean>;
  checkAuth: () => Promise<void>;
  confirmSessionReady: () => Promise<boolean>;
  createAbortController: () => AbortController;
  abortPendingRequests: () => void;
}

export interface LogoutOptions {
  persona?: LogoutPersona;
  next?: string;
}

export const useAuthStore = create<AuthState>()(
  devtools(
    persist(
      (set, get) => ({
        // Estado inicial
        user: null,
        isLoading: true,
        _abortController: null,
        _hasCheckedAuth: false,
        _skipInitialCheck: false,
        _refreshPromise: null,

        // Setters simples
        setUser: (user) => set({ user }),
        setLoading: (isLoading) => set({ isLoading }),
        setHasCheckedAuth: (checked) => set({ _hasCheckedAuth: checked }),
        setSkipInitialCheck: (skip) => set({ _skipInitialCheck: skip }),

        // Criar novo AbortController
        createAbortController: () => {
          const controller = new AbortController();
          set({ _abortController: controller });
          return controller;
        },

        // Abortar requests pendentes
        abortPendingRequests: () => {
          const { _abortController } = get();
          if (_abortController) {
            _abortController.abort();
            set({ _abortController: null });
          }
        },

        // Confirmar que sessão está pronta (tenta 3 vezes)
        confirmSessionReady: async (): Promise<boolean> => {
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const res = await fetch('/api/auth/me', {
                method: 'GET',
                credentials: 'include',
                cache: 'no-store',
              });

              if (res.ok) return true;
            } catch {
              // Tenta novamente
            }

            await new Promise((resolve) => setTimeout(resolve, 150));
          }

          return false;
        },

        // Verificar autenticação
        checkAuth: async () => {
          const { createAbortController, refreshToken, setUser, setLoading } = get();

          try {
            const controller = createAbortController();
            const success = await refreshToken(controller.signal);

            // Verificar se request foi abortado
            if (controller.signal.aborted) {
              return;
            }

            // Sem sinal não é sem sessão: no xgestão, queda de rede ao abrir a
            // tela não apaga o usuário. O servidor segue decidindo o acesso.
            if (!success && !(renovacaoInconclusiva() && emXgestao())) {
              setUser(null);
            }
          } catch (error) {
            // Ignorar erros de abort (são intencionais)
            if (error instanceof Error && error.name === 'AbortError') {
              return;
            }
            setUser(null);
          } finally {
            setLoading(false);
          }
        },

        // Renovar token.
        //
        // XG10 — a chamada é SERIALIZADA. `/api/auth/refresh` rotaciona o
        // `sessionToken` (app/api/auth/refresh/route.ts), então dois refreshes
        // concorrentes fazem o segundo falhar com "Sessão revogada" e deslogar
        // o usuário. Concorrência é o caso normal, não a exceção: o timer, o
        // retorno da aba ao foco e um 401 em duas queries paralelas podem
        // coincidir. Quem chega durante um refresh em voo espera o mesmo.
        //
        // O `signal` do chamador controla apenas a ESPERA dele, nunca o fetch
        // compartilhado — abortar o request derrubaria a renovação dos outros.
        refreshToken: async (signal?: AbortSignal): Promise<boolean> => {
          const { setUser, _refreshPromise } = get();

          const inFlight =
            _refreshPromise ??
            (async () => {
              try {
                // Trava também entre abas (e o app instalado): a trava acima
                // vale só para esta aba. Ver utils/trava-entre-abas.ts.
                const res = await comTravaEntreAbas('xcon-auth-refresh', () =>
                  fetch('/api/auth/refresh', {
                    method: 'POST',
                    credentials: 'include',
                    cache: 'no-store',
                    // Uma rede sem resposta não pode manter /onboarding no loader.
                    signal: AbortSignal.timeout(20_000),
                  }),
                );

                falhaDeRede = false;
                falhaDoServidor = res.status >= 500;
                if (!res.ok) return false;

                const data = await res.json();
                setUser(data.user);
                return true;
              } catch (error) {
                falhaDeRede = true;
                console.error('Erro ao renovar token:', error);
                return false;
              } finally {
                set({ _refreshPromise: null });
              }
            })();

          if (!_refreshPromise) set({ _refreshPromise: inFlight });

          if (!signal) return inFlight;

          // Abort do chamador: desiste de esperar sem cancelar o refresh.
          if (signal.aborted) return false;
          return Promise.race([
            inFlight,
            new Promise<boolean>((resolve) => {
              signal.addEventListener('abort', () => resolve(false), { once: true });
            }),
          ]);
        },

        // Login
        login: async (
          email: string,
          password: string,
          rememberMe: boolean = false,
          options?: { expectedRole?: string; antiBot?: { website: string; mountedAt: number } }
        ) => {
          const { setUser, setSkipInitialCheck, setHasCheckedAuth, setLoading, confirmSessionReady } =
            get();

          try {
            const res = await fetch('/api/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                email,
                password,
                rememberMe,
                expectedRole: options?.expectedRole,
                website: options?.antiBot?.website ?? '',
                mountedAt: options?.antiBot?.mountedAt ?? Date.now() - 2000,
              }),
            });

            if (!res.ok) {
              const error = await res.json();

              // Tratamento de erro específico para email não verificado
              if (error.error === 'EMAIL_NOT_VERIFIED') {
                throw new Error('Por favor, verifique seu email antes de fazer login');
              }

              throw new Error(error.error || 'Erro ao fazer login');
            }

            const data = await res.json();

            // 2FA (J22): a senha passou, mas a conta exige segundo fator. Não há
            // sessão ainda — sinalizamos pro caller (tela de login) pedir o código.
            if (data.twoFactorRequired) {
              setLoading(false);
              return { twoFactorRequired: true, challengeToken: data.challengeToken as string };
            }

            setUser(data.user);

            // Evita checkAuth() automático após login bem-sucedido
            setSkipInitialCheck(true);
            setHasCheckedAuth(false);
            setLoading(false);

            // Confirmar sessão antes da navegação para reduzir race condition de cookies
            const sessionReady = await confirmSessionReady();

            if (!sessionReady) {
              setUser(null);
              throw new Error('Não foi possível confirmar a sessão. Tente novamente.');
            }

            return { twoFactorRequired: false };
          } catch (error) {
            throw error;
          }
        },

        verifyTwoFactor: async (challengeToken: string, codigo: string) => {
          const { setUser, setSkipInitialCheck, setHasCheckedAuth, setLoading, confirmSessionReady } =
            get();

          const res = await fetch('/api/auth/2fa/verificar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ challengeToken, codigo }),
          });

          if (!res.ok) {
            const error = await res.json().catch(() => ({}));
            throw new Error(error.message || error.error || 'Código inválido');
          }

          const data = await res.json();
          setUser(data.user);
          setSkipInitialCheck(true);
          setHasCheckedAuth(false);
          setLoading(false);

          const sessionReady = await confirmSessionReady();
          if (!sessionReady) {
            setUser(null);
            throw new Error('Não foi possível confirmar a sessão. Tente novamente.');
          }
        },

        // Registro
        register: async (data: RegisterData & { antiBot?: { website: string; mountedAt: number } }) => {
          try {
            const { antiBot, ...rest } = data;
            const res = await fetch('/api/auth/register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...rest,
                website: antiBot?.website ?? '',
                mountedAt: antiBot?.mountedAt ?? Date.now() - 2000,
              }),
            });

            if (!res.ok) {
              const error = await res.json().catch(() => ({})) as {
                message?: string;
                retryAfterSeconds?: number;
                retryAt?: string;
              };
              if (res.status === 429) {
                const retryAfterHeader = Number(res.headers.get('retry-after'));
                const retryAfterSeconds = Number.isFinite(error.retryAfterSeconds)
                  ? Math.max(1, Math.ceil(error.retryAfterSeconds!))
                  : Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
                    ? Math.ceil(retryAfterHeader)
                    : 60;
                throw new RegistrationRateLimitError(
                  error.message || 'Muitas tentativas. Aguarde antes de tentar novamente.',
                  retryAfterSeconds,
                  error.retryAt ? Date.parse(error.retryAt) : undefined,
                );
              }
              throw new Error(error.message || 'Erro ao criar conta');
            }
          } catch (error) {
            throw error;
          }
        },

        // Logout
        logout: async (options?: LogoutOptions) => {
          const { setUser, user } = get();
          const fallbackPersona =
            options?.persona ??
            (user?.role === 'admin' || user?.role === 'superadmin'
              ? 'administrador'
              : user?.role === 'empreiteiro'
                ? 'empreiteiro'
                : 'contratante');
          const fallback = {
            persona: fallbackPersona as LogoutPersona,
            redirect: buildLogoutRedirect(fallbackPersona as LogoutPersona, options?.next),
          };

          try {
            queryClient.clear();
            const res = await fetch('/api/auth/logout', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(options ?? {}),
            });
            setUser(null);
            if (!res.ok) return fallback;
            const data = (await res.json().catch(() => ({}))) as {
              persona?: LogoutPersona;
              redirect?: string;
            };
            // The product context is more specific than the primary role:
            // xgestão users are empreiteiros with an additional entitlement.
            if (options?.persona) return fallback;
            return {
              persona: data.persona ?? fallback.persona,
              redirect: data.redirect ?? fallback.redirect,
            };
          } catch (error) {
            console.error('Erro ao fazer logout:', error);
            setUser(null);
            return fallback;
          }
        },
      }),
      {
        name: 'auth-storage',
        // Apenas persiste o user (não persist isLoading, controllers, etc)
        partialize: (state) => ({
          user: state.user,
        }),
      }
    ),
    {
      name: 'AuthStore',
    }
  )
);

// Hook de conveniência (mantém interface compatível com Context API)
export const useAuth = () => {
  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);
  const login = useAuthStore((state) => state.login);
  const logout = useAuthStore((state) => state.logout);
  const register = useAuthStore((state) => state.register);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const checkAuth = useAuthStore((state) => state.checkAuth);

  return {
    user,
    isLoading,
    login,
    logout,
    register,
    refreshToken,
    checkAuth,
  };
};

// Seletores específicos para performance
export const useUser = () => useAuthStore((state) => state.user);
export const useIsLoading = () => useAuthStore((state) => state.isLoading);

/**
 * J23 — multi-role no client. Considera o papel primário + os papéis aditivos
 * (`roles`) carregados de login/refresh. Use para mostrar capacidades acopláveis
 * (ex.: item "Meus Anúncios" para quem tem o papel `anunciante`).
 */
export const userHasRoleClient = (
  user: { role?: string; roles?: string[] } | null | undefined,
  role: string,
): boolean => {
  if (!user) return false;
  if (user.role === role) return true;
  return Array.isArray(user.roles) && user.roles.includes(role);
};

export const useHasRole = (role: string) =>
  useAuthStore((state) => userHasRoleClient(state.user, role));
