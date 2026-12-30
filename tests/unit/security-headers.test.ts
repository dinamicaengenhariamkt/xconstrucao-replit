import assert from "node:assert/strict";
import { describe, it } from "node:test";

/** XG56 — cabeçalhos de `next.config.ts`: a ordem decide quem vence. */
async function regras(env: Record<string, string>, caso: string) {
  const antes = { ...process.env };
  Object.assign(process.env, env);
  try {
    const mod = await import(`../../next.config?${caso}`);
    const config = mod.default.default ?? mod.default;
    return (await config.headers!()) as Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  } finally {
    process.env = antes;
  }
}

const mapa = (r: Array<{ source: string; headers: Array<{ key: string; value: string }> }>, source: string) =>
  Object.fromEntries(r.find((x) => x.source === source)!.headers.map((h) => [h.key, h.value]));

describe("cabeçalhos de segurança", () => {
  it("produção: regra geral antes de /publico, que continua mais restrito", async () => {
    const r = await regras({ NODE_ENV: "production", REPLIT_DEV_DOMAIN: "" }, "prod");
    assert.deepEqual(mapa(r, "/:path*"), {
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
    });
    const fontes = r.map((x) => x.source);
    assert.ok(fontes.indexOf("/:path*") < fontes.indexOf("/publico/:path*"));
    const publico = mapa(r, "/publico/:path*");
    assert.equal(publico["X-Frame-Options"], "DENY");
    assert.equal(publico["Referrer-Policy"], "no-referrer");
    assert.equal(publico["Content-Security-Policy"], "frame-ancestors 'none'");
  });

  it("desenvolvimento no Replit: sem bloqueio de iframe, para a pré-visualização abrir", async () => {
    const r = await regras({ NODE_ENV: "development", REPLIT_DEV_DOMAIN: "x.replit.dev", E2E_TEST_AUTH: "" }, "dev");
    const geral = mapa(r, "/:path*");
    assert.equal(geral["X-Frame-Options"], undefined);
    assert.equal(geral["Content-Security-Policy"], undefined);
    assert.equal(geral["X-Content-Type-Options"], "nosniff");
  });
});
