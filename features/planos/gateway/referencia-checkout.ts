import { sql } from "drizzle-orm";
import { db } from "@shared/db/db";

/**
 * 30/12/2026 — referência do checkout hospedado do xgestão (ver
 * `server/bootstrap-xgestao-checkouts.ts`). Só o xgestão grava; o marketplace
 * segue como antes.
 */
export async function guardarReferenciaCheckout(checkoutId: string, externalReference: string, userId: string): Promise<void> {
  await db.execute(sql`
    INSERT INTO xgestao_checkouts (checkout_id, external_reference, user_id)
    VALUES (${checkoutId}, ${externalReference}, ${userId})
    ON CONFLICT (checkout_id) DO NOTHING
  `);
}

export async function referenciaDoCheckout(checkoutId: string | undefined): Promise<string | undefined> {
  if (!checkoutId) return undefined;
  const r = await db.execute<{ external_reference: string }>(sql`
    SELECT external_reference FROM xgestao_checkouts WHERE checkout_id = ${checkoutId} LIMIT 1
  `);
  return (r.rows[0] as { external_reference: string } | undefined)?.external_reference;
}
