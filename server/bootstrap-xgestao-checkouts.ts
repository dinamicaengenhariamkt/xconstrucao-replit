import { sql } from "drizzle-orm";
import { db } from "@shared/db/db";

/**
 * 30/12/2026 — checkout hospedado do Asaas no xgestão. O Asaas não repassa a
 * `externalReference` do checkout para a cobrança e a assinatura que ele cria:
 * o webhook só traz `checkoutSession` (o id do checkout). Esta tabela liga esse
 * id à referência `xconstrucao|userId|planoId|ciclo` gravada ao abrir o checkout.
 */
export async function bootstrapXgestaoCheckoutsSchema(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS xgestao_checkouts (
      checkout_id VARCHAR(100) PRIMARY KEY,
      external_reference TEXT NOT NULL,
      user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      criado_em TIMESTAMP NOT NULL DEFAULT now()
    )
  `);
}
