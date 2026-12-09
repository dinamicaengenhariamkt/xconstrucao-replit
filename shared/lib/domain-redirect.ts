/**
 * Regras de redirecionamento de domínio no proxy (Next.js 16).
 *
 * - `www.xconstrucao.com.br` → 301 permanente para `https://xconstrucao.com.br`.
 * - Hosts listados em `REDIRECT_FROM_HOSTS` (ex.: `dinamicareforma.com.br,www.dinamicareforma.com.br`)
 *   → 302 temporário para `https://xconstrucao.com.br`, preservando caminho e query.
 *   Quando a variável estiver vazia ou ausente, nenhum redirecionamento temporário ocorre.
 * - Nunca redireciona `/api/webhooks` nem hosts de desenvolvimento (`localhost`, `REPLIT_DEV_DOMAIN`).
 */

export const CANONICAL_HOST = "xconstrucao.com.br";
export const CANONICAL_ORIGIN = `https://${CANONICAL_HOST}`;

const PERMANENT_REDIRECT_HOSTS = new Set<string>([`www.${CANONICAL_HOST}`]);

export interface DomainRedirectInput {
  host: string | null | undefined;
  pathname: string;
  search?: string;
  redirectFromHosts?: string | null;
  replitDevDomain?: string | null;
}

export interface DomainRedirectResult {
  destination: string;
  status: 301 | 302;
}

export function normalizeHost(raw: string | null | undefined): string {
  if (!raw) return "";
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first) return "";

  const withoutProtocol = first.replace(/^https?:\/\//, "");
  const withoutPath = withoutProtocol.split("/")[0] ?? "";

  let withoutPort: string;
  if (withoutPath.startsWith("[")) {
    withoutPort = withoutPath.replace(/:\d+$/, "");
  } else {
    withoutPort = withoutPath.split(":")[0] ?? "";
  }

  return withoutPort.replace(/\.+$/, "");
}

export function parseRedirectFromHosts(raw: string | null | undefined): Set<string> {
  const hosts = new Set<string>();
  if (!raw || !raw.trim()) return hosts;

  for (const entry of raw.split(",")) {
    const normalized = normalizeHost(entry);
    if (normalized && normalized !== CANONICAL_HOST) {
      hosts.add(normalized);
    }
  }
  return hosts;
}

function isWebhookPath(pathname: string): boolean {
  return pathname === "/api/webhooks" || pathname.startsWith("/api/webhooks/");
}

function isDevHost(host: string, replitDevDomain?: string | null): boolean {
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".localhost") ||
    host.endsWith(".replit.dev")
  ) {
    return true;
  }

  const devDomain = normalizeHost(replitDevDomain);
  return Boolean(devDomain && host === devDomain);
}

export function resolveDomainRedirect(
  input: DomainRedirectInput,
): DomainRedirectResult | null {
  const host = normalizeHost(input.host);
  if (!host) return null;

  if (isWebhookPath(input.pathname)) return null;
  if (isDevHost(host, input.replitDevDomain)) return null;
  if (host === CANONICAL_HOST) return null;

  const search = input.search ?? "";
  const destination = `${CANONICAL_ORIGIN}${input.pathname}${search}`;

  if (PERMANENT_REDIRECT_HOSTS.has(host)) {
    return { destination, status: 301 };
  }

  const redirectFromHosts = parseRedirectFromHosts(input.redirectFromHosts);
  if (redirectFromHosts.has(host)) {
    return { destination, status: 302 };
  }

  return null;
}
