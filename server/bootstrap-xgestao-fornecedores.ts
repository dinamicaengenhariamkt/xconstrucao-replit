import { sql } from "drizzle-orm";
import { db } from "@shared/db/db";

/**
 * Ajustes 09/12/2026 — cadastro de fornecedores, empresa do prestador e
 * serviço terceirizado na etapa.
 *
 * Pedidos do cliente:
 * - "colocar a proposta do fornecedor dentro dos serviços da etapa (...) se
 *   tivesse um banco de fornecedores pra escolher da lista seria o ideal";
 * - "adicionar a empresa do prestador no membro, com os dados da empresa".
 *
 * Só acréscimos (tabela nova e colunas que aceitam nulo), nada é apagado nem
 * renomeado. Tudo repetível: `IF NOT EXISTS` e constraints em bloco guardado.
 *
 * - `xgestao_fornecedores` é da empresa (`empreiteira_id`), não da obra: o
 *   mesmo prestador serve a várias obras. `documento` guarda só os dígitos do
 *   CNPJ ou CPF; o índice único parcial impede o mesmo documento duas vezes na
 *   mesma empresa sem travar quem cadastra sem documento.
 * - `obra_equipe.fornecedor_catalogo_id` → cadastro, `ON DELETE SET NULL`:
 *   apagar do cadastro não tira ninguém de obra nenhuma.
 * - `obra_etapas.fornecedor_id` → `obra_equipe.id`, o mesmo vínculo do
 *   financeiro (`financeiro.fornecedor_id`). `SET NULL`: tirar o prestador da
 *   equipe não apaga a etapa.
 * - `obra_etapas.proposta_valor` é NUMERIC(15,2), o tipo de dinheiro do schema.
 * - `obra_etapas.proposta_file_id` → `user_files`, `SET NULL`, como o contrato.
 *
 * Roda depois de `obra-operacao` (cria `obra_etapas` e `obra_equipe`) e de
 * `storage` (cria `user_files`). Ver a ordem em `instrumentation.ts`.
 */
export async function bootstrapXgestaoFornecedoresSchema(): Promise<void> {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS xgestao_fornecedores (
        id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
        empreiteira_id VARCHAR NOT NULL REFERENCES empreiteiras(id) ON DELETE CASCADE,
        nome TEXT NOT NULL,
        empresa TEXT,
        documento TEXT,
        telefone TEXT,
        email TEXT,
        servico TEXT,
        pix_chave TEXT,
        registro TEXT,
        observacao TEXT,
        criado_por_user_id VARCHAR REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);
    // XG58 (30/12/2026) — desativar sem apagar. Só acréscimo, com padrão: nada muda para quem já existe.
    await db.execute(sql`
      ALTER TABLE xgestao_fornecedores ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT true
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS idx_xgestao_fornecedores_empresa
        ON xgestao_fornecedores(empreiteira_id, lower(nome))
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_xgestao_fornecedores_documento
        ON xgestao_fornecedores(empreiteira_id, documento)
        WHERE documento IS NOT NULL
    `);

    await db.execute(sql`ALTER TABLE obra_equipe ADD COLUMN IF NOT EXISTS empresa TEXT`);
    await db.execute(sql`ALTER TABLE obra_equipe ADD COLUMN IF NOT EXISTS documento TEXT`);
    await db.execute(sql`ALTER TABLE obra_equipe ADD COLUMN IF NOT EXISTS fornecedor_catalogo_id VARCHAR`);
    await db.execute(sql`
      DO $$ BEGIN
        ALTER TABLE obra_equipe
          ADD CONSTRAINT obra_equipe_fornecedor_catalogo_id_fkey
          FOREIGN KEY (fornecedor_catalogo_id) REFERENCES xgestao_fornecedores(id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);

    await db.execute(sql`ALTER TABLE obra_etapas ADD COLUMN IF NOT EXISTS fornecedor_id VARCHAR`);
    await db.execute(sql`ALTER TABLE obra_etapas ADD COLUMN IF NOT EXISTS proposta_valor NUMERIC(15, 2)`);
    await db.execute(sql`ALTER TABLE obra_etapas ADD COLUMN IF NOT EXISTS proposta_file_id VARCHAR`);
    await db.execute(sql`ALTER TABLE obra_etapas ADD COLUMN IF NOT EXISTS proposta_link_url TEXT`);
    await db.execute(sql`
      DO $$ BEGIN
        ALTER TABLE obra_etapas
          ADD CONSTRAINT obra_etapas_fornecedor_id_fkey
          FOREIGN KEY (fornecedor_id) REFERENCES obra_equipe(id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await db.execute(sql`
      DO $$ BEGIN
        ALTER TABLE obra_etapas
          ADD CONSTRAINT obra_etapas_proposta_file_id_fkey
          FOREIGN KEY (proposta_file_id) REFERENCES user_files(id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
  } catch (err) {
    console.error("[bootstrap-xgestao-fornecedores] falha:", err);
    return;
  }

  console.info("[bootstrap-xgestao-fornecedores] schema ready (fornecedores, empresa do prestador, proposta da etapa)");
}
