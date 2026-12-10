import 'server-only';
import { eq, type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { db } from '@shared/db/db';
import { camposEmConflito } from '../conflito';

type TabelaComId = PgTable & { id: PgColumn };

/**
 * UPDATE por id com a conferência de edição simultânea na mesma transação: a
 * linha é travada, comparada e só então gravada. Sem isso, dois salvamentos no
 * mesmo instante passariam os dois pela checagem.
 *
 * `projetar` ajusta a linha ao formato que o formulário conhece.
 */
export async function atualizarSemConflito<T extends TabelaComId>(args: {
  tabela: T;
  id: string;
  set: Partial<InferInsertModel<T>>;
  base: Record<string, unknown> | null;
  enviado: Record<string, unknown>;
  projetar?: (linha: InferSelectModel<T>) => Record<string, unknown>;
}): Promise<{ conflito: string[] } | { linha: InferSelectModel<T> | undefined }> {
  return db.transaction(async (tx) => {
    if (args.base) {
      const [atual] = await tx.select().from(args.tabela as PgTable).where(eq(args.tabela.id, args.id)).for('update');
      if (atual) {
        const linha = atual as InferSelectModel<T>;
        const conflito = camposEmConflito(args.projetar?.(linha) ?? (linha as Record<string, unknown>), args.base, args.enviado);
        if (conflito.length > 0) return { conflito };
      }
    }
    const linhas = await tx.update(args.tabela).set(args.set as never).where(eq(args.tabela.id, args.id)).returning();
    return { linha: (linhas as InferSelectModel<T>[])[0] };
  });
}
