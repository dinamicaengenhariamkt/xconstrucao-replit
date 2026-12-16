import { eq } from "drizzle-orm";
import { db } from "@shared/db/db";
import { users } from "@shared/db/schema";
import { test, expect } from "@playwright/test";
import {
  BROWSER_DISPONIVEL,
  clearCapturedEmails,
  MOTIVO_BROWSER_INDISPONIVEL,
  uniqueEmail,
  uniqueUsername,
  waitForVerificationEmail,
} from "./helpers";
import { abrirHttps, PORTA } from "./helpers-https";

/**
 * Jornada 01 — Identidade & Onboarding.
 * Pré-requisitos (env injetado pelo playwright.config.ts):
 *   - EMAIL_TEST_MODE=1   Brevo mockado; emails ficam em memória
 *   - E2E_TEST_AUTH=1     habilita /api/test/oauth-simulate e /api/test/login-as
 */

test.beforeAll(async ({ request }) => {
  // Aquecimento: força o Turbopack a compilar rotas críticas antes do
  // timeout do primeiro teste começar a contar.
  for (const path of ["/cadastro", "/login", "/verificar-email", "/api/test/emails"]) {
    await request.get(path).catch(() => {});
  }
});

test.beforeEach(async ({ request }) => {
  await clearCapturedEmails(request);
});

test.describe("Jornada 01 — Cadastro & Onboarding", () => {
  test("contratante: cadastro -> verificar email -> entra no dashboard", async ({
    page,
    request,
  }) => {
    const email = uniqueEmail("contratante");
    const username = uniqueUsername("contratante");
    const password = "Senha@123";

    await page.goto("/cadastro?perfil=contratante");
    await expect(page.getByTestId("text-perfil-badge")).toHaveText("Contratante");

    await page.getByTestId("input-name").fill("Contratante E2E");
    await page.getByTestId("input-email").fill(email);
    await page.getByTestId("input-username").fill(username);
    await page.getByTestId("input-phone").fill("11999990000");
    // J61 — a tela de cadastro não tem mais campo de CPF/CNPJ. O documento é
    // coletado no wizard (abaixo) ou nas Configurações.
    await expect(page.getByTestId("input-cpfcnpj")).toHaveCount(0);
    await page.getByTestId("input-password").fill(password);
    await page.getByTestId("checkbox-terms").click();
    // O anti-robô recusa envio em menos de 1,5 s; o navegador de teste preenche mais rápido que gente.
    await page.waitForTimeout(2_000);

    await Promise.all([
      page.waitForURL(/\/verificar-email/),
      page.getByTestId("button-register").click(),
    ]);
    await expect(page).toHaveURL(/\/verificar-email\?email=/);

    const verification = await waitForVerificationEmail(request, email);
    const verificationUrl = verification.meta?.verificationUrl as string;
    expect(verificationUrl).toContain("/api/auth/verify-email?token=");

    // Reescreve o host para o baseURL do teste (email pode usar host de prod).
    const verifyParsed = new URL(verificationUrl);
    await page.goto(`${verifyParsed.pathname}${verifyParsed.search}`);
    await expect(page).toHaveURL(/\/verificar-email\?success=verified/);

    await page.goto("/login?perfil=contratante");
    await page.getByTestId("input-email").fill(email);
    await page.getByTestId("input-password").fill(password);
    // J51 — usuário novo (onboarding_concluido=false) cai no wizard, não no
    // dashboard. J61 — é no wizard que o documento é informado; contratante
    // aceita CPF ou CNPJ.
    await page.waitForTimeout(2_000); // anti-robô do login: mínimo de 1,5 s na tela
    await Promise.all([
      page.waitForURL(/\/onboarding/),
      page.getByTestId("button-login").click(),
    ]);
    // O wizard nasce em "Pessoa Jurídica"; marcar PF faz o campo pedir CPF.
    await page.getByTestId("radio-pf").click();
    await page.getByTestId("input-onboarding-documento").fill("52998224725");
    await page.getByTestId("button-onboarding-empresa-next").click();
    // Pular o restante do wizard → dashboard da persona.
    await Promise.all([
      page.waitForURL(/\/contratante\/dashboard/),
      page.getByTestId("button-onboarding-skip").click(),
    ]);

    await expect(page.getByTestId("banner-email-unverified")).toHaveCount(0);
  });

  test("empreiteiro: cadastro -> verificar email -> entra no dashboard", async ({
    page,
    request,
  }) => {
    const email = uniqueEmail("empreiteiro");
    const username = uniqueUsername("empreiteiro");
    const password = "Senha@123";

    await page.goto("/cadastro?perfil=empreiteiro");
    await expect(page.getByTestId("text-perfil-badge")).toHaveText("Empreiteiro");

    await page.getByTestId("input-name").fill("Empreiteiro E2E");
    await page.getByTestId("input-email").fill(email);
    await page.getByTestId("input-username").fill(username);
    await page.getByTestId("input-phone").fill("11988880000");
    // J61 — sem campo de documento no cadastro (ver caso do contratante).
    await expect(page.getByTestId("input-cpfcnpj")).toHaveCount(0);
    await page.getByTestId("input-password").fill(password);
    await page.getByTestId("checkbox-terms").click();
    // O anti-robô recusa envio em menos de 1,5 s; o navegador de teste preenche mais rápido que gente.
    await page.waitForTimeout(2_000);

    await Promise.all([
      page.waitForURL(/\/verificar-email/),
      page.getByTestId("button-register").click(),
    ]);

    const verification = await waitForVerificationEmail(request, email);
    const verificationUrl = verification.meta?.verificationUrl as string;
    expect(verificationUrl).toContain("/api/auth/verify-email?token=");

    const verifyParsed = new URL(verificationUrl);
    await page.goto(`${verifyParsed.pathname}${verifyParsed.search}`);
    await expect(page).toHaveURL(/\/verificar-email\?success=verified/);

    await page.goto("/login?perfil=empreiteiro");
    await page.getByTestId("input-email").fill(email);
    await page.getByTestId("input-password").fill(password);
    // J51 — wizard de onboarding intercepta o login do usuário novo.
    await page.waitForTimeout(2_000); // anti-robô do login: mínimo de 1,5 s na tela
    await Promise.all([
      page.waitForURL(/\/onboarding/),
      page.getByTestId("button-login").click(),
    ]);
    // J61 — empreiteiro é pessoa jurídica: o wizard recusa CPF, mesmo válido.
    await page.getByTestId("input-onboarding-documento").fill("52998224725"); // CPF válido
    await page.getByTestId("button-onboarding-empresa-next").click();
    await expect(page.getByTestId("text-onboarding-documento-error")).toBeVisible();
    await page.getByTestId("input-onboarding-documento").fill("11222333000181"); // CNPJ
    await page.getByTestId("button-onboarding-empresa-next").click();
    // Pular o restante do wizard → dashboard da persona.
    await Promise.all([
      page.waitForURL(/\/empreiteiro\/dashboard/),
      page.getByTestId("button-onboarding-skip").click(),
    ]);

    await expect(page.getByTestId("banner-email-unverified")).toHaveCount(0);
  });

  // 10/11/2026 — conta do xgestão: CPF ou CNPJ obrigatório no 1º passo.
  test("xgestão: wizard pede CPF ou CNPJ antes de deixar pular", async ({ page, request }) => {
    test.skip(!BROWSER_DISPONIVEL, MOTIVO_BROWSER_INDISPONIVEL);
    const email = uniqueEmail("xgestao-onb");
    const criada = await page.request.post("/api/auth/register", {
      data: {
        name: "xgestão E2E Wizard",
        email,
        username: uniqueUsername("xgonb"),
        password: "Senha@123",
        role: "empreiteiro",
        xgestao: true,
        phone: "11955550000",
        acceptTerms: true,
        website: "",
        mountedAt: Date.now() - 5_000,
      },
    });
    expect(criada.status(), await criada.text()).toBeLessThan(300);
    const verification = await waitForVerificationEmail(request, email);
    const verifyParsed = new URL(verification.meta?.verificationUrl as string);
    await page.goto(`${verifyParsed.pathname}${verifyParsed.search}`);
    const login = await page.request.post("/api/test/login-as", { data: { email } });
    expect(login.ok()).toBeTruthy();

    // Abrir o xgestão direto cai no wizard: o teste ainda não começou.
    await page.goto("/xgestao/dashboard");
    await expect(page).toHaveURL(/\/onboarding/);
    await expect(page.getByTestId("text-onboarding-documento-xgestao")).toContainText("CPF ou CNPJ");
    // Sem documento salvo não há "Pular por agora".
    await expect(page.getByTestId("button-onboarding-skip")).toHaveCount(0);

    await page.getByTestId("button-onboarding-empresa-next").click();
    await expect(page.getByTestId("text-onboarding-documento-error")).toBeVisible();
    await page.getByTestId("input-onboarding-documento").fill("52998224724"); // dígito errado
    await page.getByTestId("button-onboarding-empresa-next").click();
    await expect(page.getByTestId("text-onboarding-documento-error")).toContainText("inválido");

    // CPF vale no xgestão (pessoa física também assina).
    await page.getByTestId("input-onboarding-documento").fill("52998224725");
    await page.getByTestId("button-onboarding-empresa-next").click();
    await expect(page.getByTestId("button-onboarding-skip")).toBeVisible();
    await Promise.all([
      page.waitForURL(/\/xgestao/),
      page.getByTestId("button-onboarding-skip").click(),
    ]);
  });

  test("sem verificar email: criar obra é bloqueada (banner + 403)", async ({
    page,
    request,
  }) => {
    const email = uniqueEmail("contratante-bloqueado");
    const username = uniqueUsername("blocked");
    const password = "Senha@123";

    // 1) Cadastro: cria o usuário SEM clicar no link de verificação.
    await page.goto("/cadastro?perfil=contratante");
    await page.getByTestId("input-name").fill("Bloqueado E2E");
    await page.getByTestId("input-email").fill(email);
    await page.getByTestId("input-username").fill(username);
    await page.getByTestId("input-phone").fill("11977770000");
    await page.getByTestId("input-password").fill(password);
    await page.getByTestId("checkbox-terms").click();
    // O anti-robô recusa envio em menos de 1,5 s; o navegador de teste preenche mais rápido que gente.
    await page.waitForTimeout(2_000);
    await Promise.all([
      page.waitForURL(/\/verificar-email/),
      page.getByTestId("button-register").click(),
    ]);
    await waitForVerificationEmail(request, email);

    // 2) /api/auth/login bloqueia com 403 EMAIL_NOT_VERIFIED — confirma o gate de login.
    const loginRes = await request.post("/api/auth/login", { data: { email, password, website: "", mountedAt: Date.now() - 5_000 } });
    expect(loginRes.status()).toBe(403);
    expect((await loginRes.json()).error).toBe("EMAIL_NOT_VERIFIED");

    // 3) Emite cookies de auth para o user (test-only) — simula "logado mas
    //    com email pendente". Usa page.request para compartilhar cookie jar
    //    com a navegação subsequente.
    const loginAs = await page.request.post("/api/test/login-as", { data: { email, manterEmailPendente: true } });
    expect(loginAs.ok()).toBeTruthy();
    expect((await loginAs.json()).user.emailVerified).toBeFalsy();

    // 4) POST /api/obras precisa retornar 403 EMAIL_NOT_VERIFIED, mesmo autenticado.
    const createRes = await page.request.post("/api/obras", {
      data: { nome: "Obra E2E", endereco: "Rua Teste, 123" },
    });
    expect(createRes.status()).toBe(403);
    expect((await createRes.json()).error).toBe("EMAIL_NOT_VERIFIED");

    // O xgestão usa a mesma trava, e ela vem antes da checagem de perfil.
    const obraXgestao = await page.request.post("/api/xgestao/obras", { data: { nome: "Obra E2E" } });
    expect(obraXgestao.status()).toBe(403);
    expect((await obraXgestao.json()).error).toBe("EMAIL_NOT_VERIFIED");

    // 5) UI: o banner "verifique seu email" aparece no dashboard do contratante.
    // Com o wizard pendente o painel redireciona e o aviso some antes de ser lido.
    await db.update(users).set({ onboardingConcluido: true }).where(eq(users.email, email));
    await page.goto("/contratante/dashboard");
    await expect(page.getByTestId("banner-email-unverified")).toBeVisible();

    // 6) Sem auth → 401 (sanity check do guard).
    const unauth = await request.post("/api/obras", { data: { nome: "X", endereco: "Y" } });
    expect(unauth.status()).toBe(401);
  });

  // Os cookies do cadastro com Google são Secure: só existem em HTTPS.
  test.describe("cadastro com Google (HTTPS local)", () => {
    const portaHttps = Number(PORTA) + 434;
    let servidor: Awaited<ReturnType<typeof abrirHttps>>;
    test.use({ baseURL: `https://localhost:${portaHttps}`, ignoreHTTPSErrors: true });
    test.beforeAll(async () => { servidor = await abrirHttps(portaHttps); });
    test.afterAll(() => { servidor.closeAllConnections(); servidor.close(); });

    test("OAuth Google: persona empreiteiro da landing é respeitada", async ({
      page,
      context,
    }) => {
      const request = page.request; // compartilha cookie jar (x_signup_persona)

      await page.goto("/cadastro?perfil=empreiteiro");
      await page.route("**/api/auth/signin/google**", (route) => {
        route.fulfill({ status: 200, body: "intercepted" });
      });
      await page.getByTestId("button-google-register").click();

      await expect
        .poll(async () =>
          (await context.cookies()).find((c) => c.name === "x_signup_persona")?.value
        )
        .toBe("empreiteiro");

      const email = uniqueEmail("oauth-empreiteiro");
      const simRes = await request.post("/api/test/oauth-simulate", {
        data: { email, name: "OAuth Empreiteiro" },
      });
      expect(simRes.ok()).toBeTruthy();
      expect((await simRes.json()).user.role).toBe("contratante"); // default

      const convertRes = await request.post("/api/auth/oauth-convert");
      expect(convertRes.ok()).toBeTruthy();
      const convertBody = await convertRes.json();
      expect(convertBody.user.role).toBe("empreiteiro");
      expect(convertBody.user.email).toBe(email);

      const me = await (await request.get("/api/auth/me")).json();
      expect(me.role).toBe("empreiteiro");
      expect(me.email).toBe(email);

      await request.delete(`/api/test/oauth-simulate?email=${encodeURIComponent(email)}`);
    });

    test("OAuth Google: persona contratante da landing é respeitada", async ({
      page,
      context,
    }) => {
      const request = page.request;

      await page.goto("/cadastro?perfil=contratante");
      await page.route("**/api/auth/signin/google**", (route) => {
        route.fulfill({ status: 200, body: "intercepted" });
      });
      await page.getByTestId("button-google-register").click();

      await expect
        .poll(async () =>
          (await context.cookies()).find((c) => c.name === "x_signup_persona")?.value
        )
        .toBe("contratante");

      const email = uniqueEmail("oauth-contratante");
      const simRes = await request.post("/api/test/oauth-simulate", {
        data: { email, name: "OAuth Contratante" },
      });
      expect(simRes.ok()).toBeTruthy();

      const convertRes = await request.post("/api/auth/oauth-convert");
      expect(convertRes.ok()).toBeTruthy();
      const convertBody = await convertRes.json();
      expect(convertBody.user.role).toBe("contratante");
      expect(convertBody.user.email).toBe(email);

      await request.delete(`/api/test/oauth-simulate?email=${encodeURIComponent(email)}`);
    });

    test("OAuth Google: cadastro xgestão dá acesso só no primeiro login", async ({
      page,
      context,
    }) => {
      const request = page.request;
      await page.goto("/cadastro?perfil=xgestao");
      await page.route("**/api/auth/signin/google**", (route) =>
        route.fulfill({ status: 200, body: "intercepted" }),
      );
      await page.getByTestId("button-google-register").click();
      await expect.poll(async () =>
        (await context.cookies()).find((c) => c.name === "x_signup_persona")?.value
      ).toBe("xgestao");

      const email = uniqueEmail("oauth-xgestao");
      try {
        const simulated = await request.post("/api/test/oauth-simulate", {
          data: { email, name: "OAuth xgestão" },
        });
        expect(simulated.ok()).toBeTruthy();
        const converted = await request.post("/api/auth/oauth-convert");
        expect(converted.ok()).toBeTruthy();
        expect((await converted.json()).user.role).toBe("empreiteiro");
        const me = await (await request.get("/api/auth/me")).json();
        expect(me.roles).toContain("xgestao");
      } finally {
        await request.delete(`/api/test/oauth-simulate?email=${encodeURIComponent(email)}`);
      }
    });
  });

  for (const { perfil, role, roles, titulo } of [
    { perfil: "contratante", role: "contratante", roles: ["contratante"], titulo: "Sobre você ou sua empresa" },
    { perfil: "empreiteiro", role: "empreiteiro", roles: ["empreiteiro"], titulo: "Sobre sua empresa" },
    { perfil: "xgestao", role: "empreiteiro", roles: ["empreiteiro", "xgestao"], titulo: "Sobre sua empresa" },
  ]) {
    test(`OAuth: ${perfil} abre o wizard sem loader e recupera sessão após recarregar`, async ({ page }) => {
      test.skip(!BROWSER_DISPONIVEL, MOTIVO_BROWSER_INDISPONIVEL);
      // Contrato do retorno Google simulado na camada de rede: sem cookies
      // reais, o teste também funciona no servidor E2E local por HTTP.
      const user = {
        id: `oauth-${perfil}`,
        email: `${perfil}@example.test`,
        name: "Cadastro OAuth",
        role,
        roles,
        onboardingConcluido: false,
      };
      let refreshes = 0;
      await page.route("**/api/auth/oauth-convert", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
      );
      await page.route("**/api/auth/me", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) }),
      );
      await page.route("**/api/auth/refresh", (route) => {
        refreshes++;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ user }),
        });
      });

      await page.goto("/auth/oauth-success");
      await expect(page).toHaveURL(/\/onboarding$/);
      await expect(page.getByTestId("text-onboarding-empresa-title")).toHaveText(titulo);
      expect(refreshes).toBe(0); // /me já confirmou a sessão; não renovar de novo.

      await page.reload();
      await expect(page.getByTestId("text-onboarding-empresa-title")).toHaveText(titulo);
      expect(refreshes).toBe(1); // Entrada direta reidrata a sessão exatamente uma vez.

      if (perfil === "contratante") {
        await page.route("**/api/onboarding/concluir", (route) =>
          route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
        );
        await page.getByTestId("button-onboarding-skip").click();
        await expect(page.getByText("Não foi possível concluir o cadastro", { exact: true })).toBeVisible();
        await expect(page).toHaveURL(/\/onboarding$/);

        await page.unroute("**/api/auth/refresh");
        await page.route("**/api/auth/refresh", (route) =>
          route.fulfill({ status: 401, contentType: "application/json", body: "{}" }),
        );
        await page.reload();
        await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
      }
    });
  }

  test("onboarding sem sessão não permanece no carregamento", async ({ page }) => {
    test.skip(!BROWSER_DISPONIVEL, MOTIVO_BROWSER_INDISPONIVEL);
    await page.goto("/onboarding");
    await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
  });

  test("OAuth: retorno com next válido encaminha para o destino seguro", async ({ page }) => {
    test.skip(!BROWSER_DISPONIVEL, MOTIVO_BROWSER_INDISPONIVEL);

    const request = page.request;
    const email = uniqueEmail("oauth-retorno");
    const userData = { email, name: "OAuth Retorno E2E" };

    try {
      // O endpoint test-only assina a sessão NextAuth sem depender do Google.
      const simulated = await request.post("/api/test/oauth-simulate", {
        data: userData,
      });
      expect(simulated.ok()).toBeTruthy();

      // Prepara a conta descartável para que o retorno possa testar o `next`,
      // em vez de ser interrompido pelo wizard de primeiro acesso.
      // Os cookies da sessão são Secure: em HTTP local o cliente de API não os
      // reenvia sozinho (o navegador sim), então vão no cabeçalho.
      const cookiesDe = (r: { headersArray(): { name: string; value: string }[] }) =>
        r.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value.split(";")[0]).join("; ");
      const initialConvert = await request.post("/api/auth/oauth-convert", { headers: { cookie: cookiesDe(simulated) } });
      expect(initialConvert.ok()).toBeTruthy();
      const concludeOnboarding = await request.post("/api/onboarding/concluir", { headers: { cookie: cookiesDe(initialConvert) } });
      expect(concludeOnboarding.ok()).toBeTruthy();

      // Simula novamente a etapa externa: agora a navegação visual abaixo é
      // responsável por converter a sessão e redirecionar.
      const callbackSession = await request.post("/api/test/oauth-simulate", {
        data: userData,
      });
      expect(callbackSession.ok()).toBeTruthy();

      await page.goto("/auth/oauth-success?next=%2Fcontratante%2Fdashboard");
      await expect(page).toHaveURL(/\/contratante\/dashboard$/, { timeout: 15_000 });
    } finally {
      await request.delete(`/api/test/oauth-simulate?email=${encodeURIComponent(email)}`);
    }
  });

  test("OAuth: falha ao converter sessão exibe erro e retorna ao login", async ({ page }) => {
    test.skip(!BROWSER_DISPONIVEL, MOTIVO_BROWSER_INDISPONIVEL);

    await page.route("**/api/auth/oauth-convert", (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ error: "Sessão não encontrada" }),
      }),
    );

    await page.goto("/auth/oauth-success");
    await expect(page.getByText("Erro ao processar login. Tente novamente.")).toBeVisible();
    await expect(page.getByText("Redirecionando para login...")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/, { timeout: 8_000 });
  });
});
