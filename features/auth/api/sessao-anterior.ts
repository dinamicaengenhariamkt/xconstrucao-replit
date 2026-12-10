import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@shared/db/db";
import { sessions, sessoesTokensAnteriores } from "@shared/db/schema";
import { logError } from "@/server/lib/logger";

/**
 * 10/12/2026 — renovação de sessão em rede ruim.
 *
 * Cada renovação troca o token. Se a internet cai depois de o servidor gravar e
 * antes de a resposta chegar, o aparelho fica com o token antigo e a próxima
 * renovação dizia "Sessão revogada": a pessoa era deslogada por causa do sinal.
 * O token trocado continua aceito por um tempo, SÓ para renovar a mesma sessão.
 *
 * - Trocado normalmente: 24 h (um dia de obra sem sinal).
 * - Trocado por quem chegou com token antigo: 60 s (duas abas ao mesmo tempo).
 * - Assim que o token atual é usado, os antigos deixam de valer.
 * - Sair, revogar a sessão ou trocar a senha apaga os antigos.
 *
 * Fica em tabela própria, e todo acesso tolera a falta dela: se ela não existir,
 * a renovação funciona exatamente como antes. O login nunca depende disto.
 */
const JANELA_NORMAL_MS = 24 * 60 * 60 * 1000;
const JANELA_CONCORRENTE_MS = 60 * 1000;

export const hashSessao = (token: string) => createHash("sha256").update(token).digest("hex");

function avisar(acao: string, erro: unknown) {
  void logError("warn", `Token anterior de sessão: falha ao ${acao}`, { stack: (erro as Error)?.stack, route: "sessao-anterior" });
}

/** Depois de uma troca normal: só o token que acabou de sair continua aceito. */
export async function lembrarTokenAnterior(sessionId: string, hash: string): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(sessoesTokensAnteriores).where(eq(sessoesTokensAnteriores.sessionId, sessionId));
      await tx.insert(sessoesTokensAnteriores)
        .values({ tokenHash: hash, sessionId, validoAte: new Date(Date.now() + JANELA_NORMAL_MS) })
        .onConflictDoNothing();
    });
  } catch (erro) {
    avisar("guardar", erro);
  }
}

/** O token não é o atual: se for um anterior ainda aceito do mesmo usuário, renova a sessão dele. */
export async function renovarComTokenAnterior(p: {
  hash: string; novoHash: string; userId: string; expires: Date;
}): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      const [anterior] = await tx.select({ sessionId: sessoesTokensAnteriores.sessionId })
        .from(sessoesTokensAnteriores)
        .where(and(eq(sessoesTokensAnteriores.tokenHash, p.hash), gt(sessoesTokensAnteriores.validoAte, new Date())));
      if (!anterior) return false;
      const [sessao] = await tx.select({ atual: sessions.sessionToken }).from(sessions)
        .where(and(eq(sessions.id, anterior.sessionId), eq(sessions.userId, p.userId), gt(sessions.expires, new Date())))
        .for("update");
      if (!sessao) return false;
      await tx.update(sessions)
        .set({ sessionToken: p.novoHash, lastUsedAt: new Date(), expires: p.expires })
        .where(eq(sessions.id, anterior.sessionId));
      await tx.insert(sessoesTokensAnteriores)
        .values({ tokenHash: sessao.atual, sessionId: anterior.sessionId, validoAte: new Date(Date.now() + JANELA_CONCORRENTE_MS) })
        .onConflictDoNothing();
      return true;
    });
  } catch (erro) {
    avisar("renovar", erro);
    return false;
  }
}

/** Troca de senha: nenhum token antigo desta sessão pode voltar. */
export async function esquecerTokensAnteriores(sessionId: string): Promise<void> {
  try {
    await db.delete(sessoesTokensAnteriores).where(eq(sessoesTokensAnteriores.sessionId, sessionId));
  } catch (erro) {
    avisar("apagar", erro);
  }
}

/** Sair com o token antigo em mãos também encerra a sessão. */
export async function encerrarSessaoPorTokenAnterior(hash: string): Promise<void> {
  try {
    const [anterior] = await db.select({ sessionId: sessoesTokensAnteriores.sessionId })
      .from(sessoesTokensAnteriores).where(eq(sessoesTokensAnteriores.tokenHash, hash));
    if (anterior) await db.delete(sessions).where(eq(sessions.id, anterior.sessionId));
  } catch (erro) {
    avisar("encerrar", erro);
  }
}
