import { sql } from "drizzle-orm";
import { db } from "@shared/db/db";

/**
 * 10/12/2026 — chaves de envio do xgestão: repetir uma criação por queda de rede
 * não duplica o registro (`features/xgestao/sincronia`). Tabela nova e
 * descartável: cada linha vale 24 horas. `status` nulo = ainda gravando.
 */
export async function bootstrapXgestaoEnviosSchema(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS xgestao_envios (
      user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rota TEXT NOT NULL,
      chave VARCHAR(64) NOT NULL,
      status INTEGER,
      corpo JSONB,
      criado_em TIMESTAMP NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, rota, chave)
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS xgestao_envios_criado_em_idx ON xgestao_envios (criado_em)`);
}
