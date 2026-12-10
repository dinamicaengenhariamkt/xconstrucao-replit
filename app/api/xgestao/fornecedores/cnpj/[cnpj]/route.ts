import { NextRequest, NextResponse } from "next/server";
import { requireVerifiedUser, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { cnpjValido, somenteDigitos } from "@features/xgestao/fornecedores/documento";
import { contextoFornecedores } from "@features/xgestao/fornecedores/server/fornecedor-service";

/**
 * Preenche o fornecedor pelo CNPJ (ajustes 09/12/2026), consultando a BrasilAPI
 * (pública e gratuita) pelo servidor: o navegador não fala direto com terceiros
 * e a resposta volta só com o que o formulário usa.
 *
 * Se a BrasilAPI estiver fora do ar ou demorar, devolve 503 e o formulário
 * segue manual. Nada é gravado aqui.
 */
const TEMPO_LIMITE_MS = 6000;

function json(payload: unknown, status = 200) {
  const response = NextResponse.json(payload, { status });
  setNoCacheHeaders(response);
  return response;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

export async function GET(request: NextRequest, route: { params: Promise<{ cnpj: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;
  if (!(await contextoFornecedores(guard.user.id))) {
    return json({ message: "Acesso ao xgestão não ativo." }, 403);
  }
  const cnpj = somenteDigitos((await route.params).cnpj);
  if (!cnpjValido(cnpj)) return json({ message: "CNPJ inválido. Confira os números." }, 400);

  try {
    const resposta = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (resposta.status === 404) return json({ message: "CNPJ não encontrado na Receita." }, 404);
    if (!resposta.ok) return json({ message: "Consulta do CNPJ indisponível agora. Preencha à mão." }, 503);
    const dados = (await resposta.json()) as Record<string, unknown>;
    const endereco = [
      texto(dados.logradouro),
      texto(dados.numero),
      texto(dados.bairro),
      [texto(dados.municipio), texto(dados.uf)].filter(Boolean).join("/") || null,
    ].filter(Boolean).join(", ");
    return json({
      cnpj,
      razaoSocial: texto(dados.razao_social),
      nomeFantasia: texto(dados.nome_fantasia),
      telefone: texto(dados.ddd_telefone_1),
      email: texto(dados.email)?.toLowerCase() ?? null,
      endereco: endereco || null,
      situacao: texto(dados.descricao_situacao_cadastral),
    });
  } catch {
    return json({ message: "Consulta do CNPJ indisponível agora. Preencha à mão." }, 503);
  }
}
