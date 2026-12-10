import { sql } from "drizzle-orm";
import { db } from "@shared/db/db";

/** 10/12/2026 — tokens já trocados que ainda renovam a própria sessão (`features/auth/api/sessao-anterior.ts`). */
export async function bootstrapSessoesAnterioresSchema(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS sessoes_tokens_anteriores (
      token_hash TEXT PRIMARY KEY,
      session_id VARCHAR NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      valido_ate TIMESTAMP NOT NULL
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS sessoes_tokens_anteriores_session_idx ON sessoes_tokens_anteriores (session_id)`);
}
