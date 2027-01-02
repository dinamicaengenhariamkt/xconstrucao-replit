import { defineConfig, devices } from "@playwright/test";

// Garante que o gateway de pagamento seja sempre "manual" no processo do
// Playwright (runner + workers de globalSetup). O valor é propagado via herança
// de process.env ao processo filho do globalSetup, onde o guard verifica.
// O webServer também recebe PAYMENT_GATEWAY=manual em webServer.env (abaixo),
// cobrindo o processo do Next.js. Sem esta linha, PAYMENT_GATEWAY=asaas do
// ambiente de produção do Replit vazaria para o guard e abortaria a suíte.
process.env.PAYMENT_GATEWAY = "manual";

// Porta dedicada para os testes E2E (3010 por padrão), separada do workflow de
// desenvolvimento (5000). Pode ser sobrescrita via E2E_PORT.
//
// reuseExistingServer é sempre true: se um servidor E2E já estiver rodando
// na porta (ex.: run anterior que não foi encerrado), o Playwright o reutiliza
// em vez de falhar com EADDRINUSE. Para garantir um estado limpo com as envs
// corretas use `make test-e2e` ou `make test-e2e-aprovacao` — esses alvos matam
// qualquer processo legado na porta antes de chamar o Playwright.
const PORT = Number(process.env.E2E_PORT ?? 3010);
// Usa 127.0.0.1 (IPv4 explícito) para evitar EAFNOSUPPORT em ambientes onde
// "localhost" resolve para ::1 (IPv6) mas o servidor escuta apenas em IPv4.
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
// O workspace fornece um Chromium com a mesma glibc do runtime Replit. Usá-lo
// evita depender de `playwright install` manual (e do binário empacotado pelo
// npm, que pode não iniciar sob o loader do workspace).
const BROWSER_EXECUTABLE = process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE;
// XG52 — o servidor E2E sobe com este CRON_SECRET; os specs leem o mesmo valor.
const E2E_CRON_SECRET = process.env.E2E_CRON_SECRET ?? "e2e-cron-secret-local";

export default defineConfig({
  testDir: "./tests/e2e",
  // Guard anti-produção (J36 §8): aborta a suíte se DATABASE_URL parecer de
  // produção, antes de qualquer teste tocar no banco. Ver tests/e2e/guards.ts.
  globalSetup: "./tests/e2e/guards.ts",
  timeout: 300_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ignoreHTTPSErrors: true,
    launchOptions: {
      executablePath: BROWSER_EXECUTABLE,
    },
  },
  projects: [
    // ── api ──────────────────────────────────────────────────────────────
    // Specs predominantemente HTTP (`request`), incluindo os mistos legados.
    // Os testes de navegador usam o Chromium fornecido pelo workspace acima.
    //
    // Antes existia um único project `chromium` cobrindo todo o testDir, e o
    // Playwright tentava lançar o browser mesmo para specs que não o usam:
    // `npm run test:e2e` morria no launch, e 4 specs API-only da raiz
    // (18 testes) ficavam órfãos — fora de `test:e2e` e de `test:integration`.
    {
      name: "api",
      testMatch: [
        "**/integration/**/*.spec.ts",
        // API-only da raiz: verificado por ausência de `page.` nos arquivos.
        "**/admin-real.spec.ts",
        "**/chat-ordering.spec.ts",
        "**/j21-comunicacao.spec.ts",
        "**/j41-xchat-completo.spec.ts",
        // Specs mistos: os testes de UI que eles contêm se auto-pulam via
        // `test.skip(!BROWSER_DISPONIVEL)`. Sem isto, os testes de API que
        // moram nesses arquivos — inclusive medição→pagamento — ficariam de
        // fora da suíte.
        "**/admin-aprovacao.spec.ts",
        "**/curadoria-warning.spec.ts",
        "**/j40-financeiro-totais.spec.ts",
      ],
    },
    // ── browser ──────────────────────────────────────────────────────────
    // Specs que navegam de verdade usando o executável do workspace/runner.
    {
      name: "browser",
      testMatch: [
        "**/onboarding.spec.ts",
        "**/j03-nova-obra-aparece-imediato.spec.ts",
        "**/planos-redirect.spec.ts",
        "**/logout-xgestao.spec.ts",
        "**/xgestao-obras.browser.spec.ts",
        "**/xgestao-jornada.browser.spec.ts",
        "**/xgestao-homologacao.browser.spec.ts",
        "**/xgestao-admin-homologacao.browser.spec.ts",
        "**/xgestao-fim-teste.browser.spec.ts",
        "**/xgestao-convite-equipe.browser.spec.ts",
        "**/xgestao-ajustes-xg58.browser.spec.ts",
        "**/xgestao-xg59.browser.spec.ts",
        "**/xgestao-xg60.browser.spec.ts",
        "**/xgestao-planos-sucesso.browser.spec.ts",
        "**/xgestao-admin-assinantes.browser.spec.ts",
        "**/xgestao-admin-crm.browser.spec.ts",
        "**/xgestao-admin-comercial.browser.spec.ts",
        "**/xgestao-admin-engajamento.browser.spec.ts",
        "**/xgestao-troca-plano.browser.spec.ts",
        "**/xgestao-somente-leitura.browser.spec.ts",
        "**/xgestao-tour-guiado.browser.spec.ts",
        "**/xgestao-fornecedores.browser.spec.ts",
        "**/xgestao-obra-dia-a-dia.browser.spec.ts",
        "**/xgestao-sinal-ruim.browser.spec.ts",
        "**/xgestao-login-tempo.browser.spec.ts",
        "**/xgestao-em-atraso.browser.spec.ts",
        "**/xgestao-app-instalado.browser.spec.ts",
        "**/xgestao-link-publico-mobile.browser.spec.ts",
        "**/xgestao-marketing.browser.spec.ts",
        "**/pwa-instalar.browser.spec.ts",
        "**/menu-celular.browser.spec.ts",
        "**/tema-painel.browser.spec.ts",
        "**/tema-painel-escuro-forcado.browser.spec.ts",
        "**/painel-barras.browser.spec.ts",
        "**/xgestao-admin-configuracoes.browser.spec.ts",
        "**/xgestao-fotos-ux.browser.spec.ts",
        "**/xgestao-padrao-visual.browser.spec.ts",
        "**/auth-duas-abas.browser.spec.ts",
        "**/xgestao-sessao-vencida.browser.spec.ts",
        "**/site-publico.browser.spec.ts",
        "**/site-home-xgestao.browser.spec.ts",
      ],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // Não copiar o cache de um servidor ativo: arquivos gerados podem mudar
    // durante a cópia e deixar o servidor E2E com um snapshot inconsistente.
    // NEXT_DIST_DIR=.next-e2e isola o E2E do lock do dev server na porta 5000.
    // A flag 2>/dev/null suprime o spam do warning de crypto (server/auth.ts
    // importado no Edge Runtime) que, sem filtro, cria backpressure no pipe do
    // playwright e aumenta muito o tempo de cada requisição de compilação.
    command: `bash -c 'npx next dev -p ${PORT} -H 127.0.0.1 2>/tmp/xgestao-e2e-server-stderr.log'`,
    // /api/planos devolve 401 (sem compilar página completa).
    // Playwright 1.59 aceita qualquer status 200–403 como "servidor pronto".
    url: `${BASE_URL}/api/planos`,
    // Sempre reutiliza um servidor existente na porta — evita EADDRINUSE
    // tanto em CI (onde cada job começa limpo) quanto localmente.
    reuseExistingServer: true,
    // 600 s: o boot a frio medido em 10/11/2026 levou 383 s (disco lento do
    // workspace, aviso Slow filesystem do Next). 300 s estourava antes de subir.
    timeout: 600_000,
    env: {
      EMAIL_TEST_MODE: "1",
      E2E_TEST_AUTH: "1",
      NODE_ENV: "development",
      // distDir dedicado: não colide com o lock do .next/dev do workflow.
      NEXT_DIST_DIR: ".next-e2e",
      // Força o adapter manual para não chamar gateways reais em testes.
      PAYMENT_GATEWAY: "manual",
      // XG52 — segredo da rotina diária (/api/cron/xgestao-diario) só do servidor E2E.
      CRON_SECRET: E2E_CRON_SECRET,
    },
  },
});
