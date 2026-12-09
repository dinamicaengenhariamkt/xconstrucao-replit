import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CANONICAL_ORIGIN,
  normalizeHost,
  parseRedirectFromHosts,
  resolveDomainRedirect,
} from "@shared/lib/domain-redirect";

describe("redirecionamento de domínio no proxy", () => {
  const REDIRECT_ENV = "dinamicareforma.com.br,www.dinamicareforma.com.br";

  it("retorna 302 temporário para hosts listados em REDIRECT_FROM_HOSTS preservando caminho e query", () => {
    const res = resolveDomainRedirect({
      host: "dinamicareforma.com.br",
      pathname: "/login",
      search: "?perfil=xgestao&next=%2Fxgestao",
      redirectFromHosts: REDIRECT_ENV,
    });
    assert.deepEqual(res, {
      destination: `${CANONICAL_ORIGIN}/login?perfil=xgestao&next=%2Fxgestao`,
      status: 302,
    });

    const wwwRes = resolveDomainRedirect({
      host: "WWW.DINAMICAREFORMA.COM.BR:443",
      pathname: "/xgestao-inteligente",
      search: "",
      redirectFromHosts: REDIRECT_ENV,
    });
    assert.deepEqual(wwwRes, {
      destination: `${CANONICAL_ORIGIN}/xgestao-inteligente`,
      status: 302,
    });
  });

  it("não faz redirecionamento temporário quando REDIRECT_FROM_HOSTS está vazio ou ausente", () => {
    assert.equal(
      resolveDomainRedirect({
        host: "dinamicareforma.com.br",
        pathname: "/login",
        redirectFromHosts: "",
      }),
      null,
    );

    assert.equal(
      resolveDomainRedirect({
        host: "dinamicareforma.com.br",
        pathname: "/",
        redirectFromHosts: undefined,
      }),
      null,
    );

    assert.equal(
      resolveDomainRedirect({
        host: "www.dinamicareforma.com.br",
        pathname: "/",
        redirectFromHosts: "   ",
      }),
      null,
    );
  });

  it("retorna 301 permanente de www.xconstrucao.com.br para xconstrucao.com.br mesmo com REDIRECT_FROM_HOSTS vazio", () => {
    const res = resolveDomainRedirect({
      host: "www.xconstrucao.com.br",
      pathname: "/termos",
      search: "?ref=rodape",
      redirectFromHosts: "",
    });
    assert.deepEqual(res, {
      destination: `${CANONICAL_ORIGIN}/termos?ref=rodape`,
      status: 301,
    });
  });

  it("não redireciona o domínio canônico nem entra em loop mesmo se incluído por engano na lista", () => {
    assert.equal(
      resolveDomainRedirect({
        host: "xconstrucao.com.br",
        pathname: "/login",
        redirectFromHosts: "xconstrucao.com.br,dinamicareforma.com.br",
      }),
      null,
    );
  });

  it("nunca redireciona /api/webhooks nem subrotas de webhook", () => {
    assert.equal(
      resolveDomainRedirect({
        host: "dinamicareforma.com.br",
        pathname: "/api/webhooks/gateway",
        search: "?source=asaas",
        redirectFromHosts: REDIRECT_ENV,
      }),
      null,
    );

    assert.equal(
      resolveDomainRedirect({
        host: "www.xconstrucao.com.br",
        pathname: "/api/webhooks",
        redirectFromHosts: REDIRECT_ENV,
      }),
      null,
    );
  });

  it("nunca redireciona ambiente de desenvolvimento (localhost, 127.0.0.1, REPLIT_DEV_DOMAIN)", () => {
    assert.equal(
      resolveDomainRedirect({
        host: "localhost:5000",
        pathname: "/login",
        redirectFromHosts: "localhost,dinamicareforma.com.br",
      }),
      null,
    );

    assert.equal(
      resolveDomainRedirect({
        host: "127.0.0.1:3010",
        pathname: "/login",
        redirectFromHosts: "127.0.0.1,dinamicareforma.com.br",
      }),
      null,
    );

    const devDomain = "51413c3e-4847-4bb3-851a-f02c3f76aa1d-00-12jyu36f045qr.picard.replit.dev";
    assert.equal(
      resolveDomainRedirect({
        host: devDomain,
        pathname: "/login",
        redirectFromHosts: `${devDomain},dinamicareforma.com.br`,
        replitDevDomain: devDomain,
      }),
      null,
    );
  });

  it("normaliza x-forwarded-host com múltiplos valores e portas", () => {
    assert.equal(normalizeHost("dinamicareforma.com.br:443, proxy.internal"), "dinamicareforma.com.br");
    assert.equal(normalizeHost("https://www.dinamicareforma.com.br/"), "www.dinamicareforma.com.br");

    const parsed = parseRedirectFromHosts(" dinamicareforma.com.br , www.dinamicareforma.com.br , xconstrucao.com.br ");
    assert.deepEqual([...parsed], ["dinamicareforma.com.br", "www.dinamicareforma.com.br"]);
  });
});
