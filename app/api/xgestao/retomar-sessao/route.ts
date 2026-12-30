import { NextRequest, NextResponse } from "next/server";
import { POST as renovarSessao } from "@/app/api/auth/refresh/route";

/**
 * GET /api/xgestao/retomar-sessao?next=/xgestao/... — 30/12/2026.
 *
 * O cookie do access token vive 15 min. Quem volta ao xgestão depois disso (do
 * checkout do Asaas, de uma aba parada) ainda tem o refresh_token, mas o layout
 * confere a sessão no servidor e mandava para o login. O proxy encaminha para
 * cá: renova pela mesma rota do refresh (mesma rotação e mesmas regras de
 * sessão revogada) e volta ao destino. Falhou: login, como antes.
 */
function destinoSeguro(next: string | null): string {
  return next && next.startsWith("/xgestao") && !next.startsWith("//") ? next : "/xgestao";
}

export async function GET(request: NextRequest) {
  const destino = destinoSeguro(request.nextUrl.searchParams.get("next"));
  const renovada = await renovarSessao(request);
  // Location relativo: atrás do proxy do Replit o host de `request.url` pode não
  // ser o do navegador, e os cookies não seguiriam junto.
  if (!renovada.ok) {
    return irPara(`/login?perfil=xgestao&next=${encodeURIComponent(destino)}`);
  }
  const resposta = irPara(destino);
  for (const cookie of renovada.headers.getSetCookie()) resposta.headers.append("set-cookie", cookie);
  return resposta;
}

function irPara(caminho: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: caminho, "Cache-Control": "no-store" } });
}
