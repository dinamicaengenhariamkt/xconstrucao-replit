import 'server-only';

import { randomBytes } from 'crypto';
import { and, eq, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { db } from '@shared/db/db';
import { empreiteiras, obraShareLinks, obras, userRoles } from '@shared/db/schema';
import { normalizarSecoes, type SecoesPublicas } from '../secoes';
import { planoDaEmpresa } from '@features/xgestao/server/plano-empresa';

import { TOKEN_PATTERN } from '../token-formato';

export type ObraShareLink = {
  id: string;
  obraId: string;
  nome: string;
  token: string;
  expiraEm: Date | null;
  criadoEm: Date;
  visualizacoes: number;
  ultimoAcessoEm: Date | null;
  secoes: SecoesPublicas;
  /** XG48/E2E-03 — pausado pela descida de plano: listado, mas não abre. */
  pausadoPorPlano: boolean;
  /** XG59 — desativado pelo dono: listado, não abre, volta com "Reativar". */
  desativado: boolean;
};

/**
 * XG30 — teto de links ativos por obra. Um por público ("Cliente",
 * "Arquiteto", …) raramente passa de três; o teto existe para que um laço no
 * cliente não encha a tabela de capabilities válidas.
 */
export const LIMITE_LINKS_ATIVOS = 5;

export class LimiteLinksAtingidoError extends Error {
  constructor(public readonly limite = LIMITE_LINKS_ATIVOS) {
    super(`Limite de ${limite} ${limite === 1 ? 'link ativo' : 'links ativos'} por obra.`);
  }
}

export async function capacidadesLinkObra(obraId: string, leitor: Pick<typeof db, 'select'> = db) {
  const [obra] = await leitor.select({ empresaId: obras.empreiteiraId }).from(obras)
    .where(and(eq(obras.id, obraId), isNull(obras.clienteId)));
  if (!obra?.empresaId) throw new Error('Obra xgestão não encontrada.');
  const plano = await planoDaEmpresa(obra.empresaId, leitor);
  return {
    limite: plano.limites.linksPorObra ?? LIMITE_LINKS_ATIVOS,
    valoresPublicos: plano.limites.valoresPublicos === 1,
  };
}

/**
 * Depois de rebaixar o plano a página pública já esconde os valores; a tela do
 * dono precisa dizer o mesmo, e salvar outra seção não pode reenviar `pagamentos`.
 */
export function linkConformePlano(link: ObraShareLink, valoresPublicos: boolean): ObraShareLink {
  return valoresPublicos ? link : { ...link, secoes: { ...link.secoes, pagamentos: false } };
}

function activeLinksWhere(obraId: string) {
  return and(
    eq(obraShareLinks.obraId, obraId),
    eq(obraShareLinks.ativo, true),
    // XG48 — link pausado pela descida de plano: fora do limite e da lista do
    // dono até a empresa subir de plano (não é revogado nem excluído).
    eq(obraShareLinks.pausadoPorPlano, false),
    // XG59 — desativado pelo dono também fica fora do limite e da edição.
    eq(obraShareLinks.desativado, false),
    or(isNull(obraShareLinks.expiraEm), gt(obraShareLinks.expiraEm, new Date())),
  );
}

/**
 * Um link ativo desta obra. Filtrar por `obraId` junto do `id` é o que impede
 * o dono de uma obra de mexer no link de outra (IDOR) só trocando o id.
 */
function activeLinkByIdWhere(obraId: string, linkId: string) {
  return and(activeLinksWhere(obraId), eq(obraShareLinks.id, linkId));
}

function toShareLink(row: typeof obraShareLinks.$inferSelect): ObraShareLink {
  return {
    id: row.id,
    obraId: row.obraId,
    nome: row.nome,
    token: row.token,
    expiraEm: row.expiraEm,
    criadoEm: row.criadoEm,
    visualizacoes: row.visualizacoes,
    ultimoAcessoEm: row.ultimoAcessoEm,
    secoes: normalizarSecoes(row.secoes),
    pausadoPorPlano: row.pausadoPorPlano,
    desativado: row.desativado,
  };
}

/**
 * Os links que o dono pode reexibir, do mais antigo ao mais novo.
 *
 * E2E-03 — inclui os pausados pela troca de plano (`pausadoPorPlano`). Antes
 * eles sumiam da lista e o dono não tinha como revogá-los: voltariam a abrir
 * sozinhos quando a empresa subisse de plano. Continuam fora do limite
 * (`activeLinksWhere`) e da edição (`activeLinkByIdWhere`).
 */
export async function listActiveObraShareLinks(obraId: string): Promise<ObraShareLink[]> {
  const links = await db
    .select()
    .from(obraShareLinks)
    .where(and(
      eq(obraShareLinks.obraId, obraId),
      eq(obraShareLinks.ativo, true),
      or(isNull(obraShareLinks.expiraEm), gt(obraShareLinks.expiraEm, new Date())),
    ))
    .orderBy(obraShareLinks.criadoEm);
  return links.map(toShareLink);
}

/**
 * Emite um link novo sem tocar nos existentes (XG30). O token é opaco, com 32
 * bytes criptograficamente aleatórios em base64url.
 *
 * Até a XG29 emitir era rotacionar: a obra tinha um link só, e o novo revogava
 * o anterior. Com um link por público, criar o do arquiteto não pode derrubar o
 * que o cliente já tem salvo — trocar um endereço agora é revogar e criar.
 */
export async function createObraShareLink(
  obraId: string,
  criadoPor: string,
  { nome, expiraEm = null, secoes = null }: { nome: string; expiraEm?: Date | null; secoes?: SecoesPublicas | null },
): Promise<ObraShareLink> {
  const token = randomBytes(32).toString('base64url');

  return db.transaction(async (tx) => {
    // Serializa emissões concorrentes por obra: sem isso duas criações
    // simultâneas passariam juntas pela checagem do teto.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${obraId}))`);

    const [{ total }] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(obraShareLinks)
      .where(activeLinksWhere(obraId));
    const capacidade = await capacidadesLinkObra(obraId, tx);
    if (capacidade.limite >= 0 && total >= capacidade.limite) throw new LimiteLinksAtingidoError(capacidade.limite);
    if (secoes?.pagamentos && !capacidade.valoresPublicos) {
      throw new Error('Seu plano não permite valores no link público.');
    }

    const [created] = await tx
      .insert(obraShareLinks)
      .values({
        obraId, nome, token, criadoPor, expiraEm,
        secoes: { ...normalizarSecoes(secoes), pagamentos: capacidade.valoresPublicos && secoes?.pagamentos === true },
      })
      .returning();

    return toShareLink(created);
  });
}

/**
 * Altera o que o link expõe, ou como o dono o chama, sem trocar o token.
 * Ajustar visibilidade não pode invalidar o endereço que o cliente já tem salvo.
 */
export async function updateObraShareLink(
  obraId: string,
  linkId: string,
  alteracoes: { secoes?: SecoesPublicas; nome?: string },
): Promise<ObraShareLink | null> {
  if (alteracoes.secoes?.pagamentos && !(await capacidadesLinkObra(obraId)).valoresPublicos) {
    throw new Error('Seu plano não permite valores no link público.');
  }
  const [updated] = await db
    .update(obraShareLinks)
    .set(alteracoes)
    .where(activeLinkByIdWhere(obraId, linkId))
    .returning();
  return updated ? toShareLink(updated) : null;
}

/** Revoga um link, mantendo a linha como histórico. Os demais seguem válidos. */
export async function revokeObraShareLink(obraId: string, linkId: string): Promise<boolean> {
  const updated = await db
    .update(obraShareLinks)
    .set({ ativo: false })
    .where(and(
      eq(obraShareLinks.obraId, obraId),
      eq(obraShareLinks.id, linkId),
      eq(obraShareLinks.ativo, true),
    ))
    .returning({ id: obraShareLinks.id });
  return updated.length > 0;
}

/**
 * XG59 — desativa (temporário, mesmo endereço) ou reativa um link da obra.
 * Reativar respeita o limite de links ativos do plano, sob o mesmo lock da
 * criação. Um link também pausado pelo plano volta junto, se couber.
 */
export async function definirDesativadoObraShareLink(
  obraId: string,
  linkId: string,
  desativado: boolean,
): Promise<ObraShareLink | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${obraId}))`);
    const [atual] = await tx.select().from(obraShareLinks).where(and(
      eq(obraShareLinks.obraId, obraId),
      eq(obraShareLinks.id, linkId),
      eq(obraShareLinks.ativo, true),
      or(isNull(obraShareLinks.expiraEm), gt(obraShareLinks.expiraEm, new Date())),
    ));
    if (!atual) return null;
    if (atual.desativado === desativado && (desativado || !atual.pausadoPorPlano)) return toShareLink(atual);
    if (!desativado) {
      const [{ total }] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(obraShareLinks)
        .where(activeLinksWhere(obraId));
      const capacidade = await capacidadesLinkObra(obraId, tx);
      if (capacidade.limite >= 0 && total >= capacidade.limite) throw new LimiteLinksAtingidoError(capacidade.limite);
    }
    const [salvo] = await tx
      .update(obraShareLinks)
      .set(desativado ? { desativado: true } : { desativado: false, pausadoPorPlano: false })
      .where(eq(obraShareLinks.id, atual.id))
      .returning();
    return toShareLink(salvo);
  });
}

/**
 * Resolve o token para a página pública. Retornar null intencionalmente une
 * token malformado, inexistente, expirado e revogado no mesmo estado externo.
 *
 * `indisponivel`: o link é válido, mas a empresa dona da obra está em somente
 * leitura (plano vencido de vez). A página mostra um aviso neutro em vez da
 * obra e volta sozinha quando a conta regulariza, pois a situação é relida a
 * cada abertura pela mesma regra da escrita (`planoDaEmpresa`).
 */
export async function resolveActiveObraShareToken(
  token: string,
): Promise<{ linkId: string; obraId: string; secoes: SecoesPublicas; indisponivel: boolean } | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const [link] = await db
    .select({
      linkId: obraShareLinks.id,
      obraId: obraShareLinks.obraId,
      secoes: obraShareLinks.secoes,
      empresaId: empreiteiras.id,
      pausadoPorPlano: obraShareLinks.pausadoPorPlano,
      desativado: obraShareLinks.desativado,
    })
    .from(obraShareLinks)
    .innerJoin(obras, eq(obras.id, obraShareLinks.obraId))
    .innerJoin(empreiteiras, eq(empreiteiras.id, obras.empreiteiraId))
    .innerJoin(userRoles, eq(userRoles.userId, empreiteiras.userId))
    .where(and(
      eq(obraShareLinks.token, token),
      eq(obraShareLinks.ativo, true),
      // Um link não continua válido caso a obra deixe de ser própria do xgestão.
      isNull(obras.clienteId),
      isNotNull(obras.empreiteiraId),
      eq(userRoles.role, 'xgestao'),
      or(isNull(obraShareLinks.expiraEm), gt(obraShareLinks.expiraEm, new Date())),
    ));
  if (!link) return null;
  const { somenteLeitura } = await planoDaEmpresa(link.empresaId);
  return {
    linkId: link.linkId,
    obraId: link.obraId,
    secoes: normalizarSecoes(link.secoes),
    // XG48 — link acima do limite do plano atual responde como indisponível.
    indisponivel: somenteLeitura || link.pausadoPorPlano || link.desativado,
  };
}

/** Contador best-effort: não deve atrasar nem impedir a página pública. */
export async function recordObraShareView(linkId: string): Promise<void> {
  try {
    await db
      .update(obraShareLinks)
      .set({
        visualizacoes: sql`${obraShareLinks.visualizacoes} + 1`,
        ultimoAcessoEm: new Date(),
      })
      .where(eq(obraShareLinks.id, linkId));
  } catch (error) {
    // Estatística não pode derrubar ou degradar a capability de leitura.
    console.error('[xgestao-share] failed to record view', error);
  }
}