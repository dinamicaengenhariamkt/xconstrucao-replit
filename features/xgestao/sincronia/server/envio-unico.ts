import 'server-only';
import { and, eq, lt, sql } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@shared/db/db';
import { xgestaoEnvios } from '@shared/db/schema';
import { requireVerifiedUser, setNoCacheHeaders } from '@features/auth/api/auth-utils';

/**
 * Criação com chave de envio: a mesma chave, do mesmo usuário e na mesma rota,
 * grava uma vez só e devolve a resposta da primeira. Ver `sincronia/envio.ts`.
 *
 * - Sem o cabeçalho (marketplace, integrações) passa direto.
 * - Só guarda resposta de sucesso. Recusa ou erro libera a chave, para a pessoa
 *   corrigir e reenviar.
 * - Um envio que morreu no meio (container reiniciado) libera a chave em 60 s.
 * - A linha vive 24 h; cada envio novo apaga as vencidas da própria pessoa.
 * - Convite de membro e link público NÃO usam isto: a resposta deles leva token.
 */
const FORMATO = /^[0-9a-f-]{16,64}$/i;
const PRESO_MS = 60_000;

function resposta(body: unknown, status: number) {
  const r = NextResponse.json(body, { status });
  setNoCacheHeaders(r);
  return r;
}

export async function comEnvioUnico(
  request: NextRequest,
  executar: () => Promise<NextResponse>,
): Promise<NextResponse> {
  const chave = request.headers.get('x-envio-id');
  if (!chave) return executar();
  if (!FORMATO.test(chave)) return resposta({ message: 'Identificador de envio inválido.' }, 400);
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;

  const rota = new URL(request.url).pathname;
  const filtro = and(eq(xgestaoEnvios.userId, guard.user.id), eq(xgestaoEnvios.rota, rota), eq(xgestaoEnvios.chave, chave));
  const reservar = () => db.insert(xgestaoEnvios)
    .values({ userId: guard.user.id, rota, chave, criadoEm: new Date() })
    .onConflictDoNothing()
    .returning({ chave: xgestaoEnvios.chave });

  let [reserva] = await reservar();
  if (!reserva) {
    await db.delete(xgestaoEnvios).where(and(
      filtro, sql`${xgestaoEnvios.status} IS NULL`, lt(xgestaoEnvios.criadoEm, new Date(Date.now() - PRESO_MS)),
    ));
    [reserva] = await reservar();
  }
  if (!reserva) {
    // O primeiro envio ainda está gravando (toque duplo): espera por ele.
    for (let i = 0; i < 20; i += 1) {
      const [anterior] = await db.select().from(xgestaoEnvios).where(filtro);
      if (!anterior) break;
      if (anterior.status) return resposta(anterior.corpo, anterior.status);
      await new Promise((ok) => setTimeout(ok, 250));
    }
    return resposta({ code: 'ENVIO_EM_ANDAMENTO', message: 'Este envio ainda está sendo salvo. Aguarde alguns segundos e tente de novo.' }, 409);
  }

  let saida: NextResponse;
  try {
    saida = await executar();
  } catch (erro) {
    await db.delete(xgestaoEnvios).where(filtro);
    throw erro;
  }
  if (saida.ok) {
    const corpo = await saida.clone().json().catch(() => null);
    await db.update(xgestaoEnvios).set({ status: saida.status, corpo }).where(filtro);
  } else {
    await db.delete(xgestaoEnvios).where(filtro);
  }
  await db.delete(xgestaoEnvios).where(and(
    eq(xgestaoEnvios.userId, guard.user.id),
    lt(xgestaoEnvios.criadoEm, new Date(Date.now() - 24 * 60 * 60 * 1000)),
  ));
  return saida;
}
