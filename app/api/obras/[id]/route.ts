import { NextRequest, NextResponse } from "next/server";
import { orcamentoApiValido } from "@features/xgestao/lib/dinheiro";
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { planoDaEmpresa } from "@features/xgestao/server/plano-empresa";
import { db } from "@shared/db/db";
import {
  candidaturas,
  candidaturaAnexos,
  empreiteiras,
  financeiro,
  medicoes,
  obras,
  obrasSalvas,
  obraAditivos,
  obraAnexos,
  obraChecklistItens,
  obraChecklistMarcacoes,
  obraChecklists,
  obraDiario,
  obraEquipe,
  obraEtapas,
  obraFotos,
  obraOcorrencias,
  obraShareLinks,
  obraTarefas,
  pagamentosSplit,
  users,
  userFiles,
  xgestaoMembroObras,
} from "@shared/db/schema";
import { requireVerifiedUser, isAdminLike, setNoCacheHeaders } from "@features/auth/api/auth-utils";
import { insertObraSchema, insertObraSchemaStrict } from "@features/obras/schemas";
import { recordAudit } from "@features/auth/api/audit";
import { erroMotivoExclusao, isMotivoExclusaoObra, MOTIVO_EXCLUSAO_TEXTO_MAX } from "@features/xgestao/lib/motivo-exclusao-obra";
import { createSignedReadUrl, publicUrlForKey } from "@shared/lib/storage";
import { registrarAtividade } from "@features/atividades/api/registrar";
import { dispararSurveyObraConcluida } from "@features/surveys/triggers";
import {
  findObraAccess,
  canAccessObraArea,
  canWriteObraContent,
  filterObraPayloadByAreas,
} from "@features/obras/api/access";
import { resolverEmpresaDoUsuario } from "@features/xgestao/equipe/server/access";
import {
  apagarObjetosR2,
  coletarArquivosDaObra,
  descartarArquivos,
  ehObraXgestao,
  marcarArquivosExcluidos,
  type ArquivoParaDescartar,
} from "@features/xgestao/server/arquivos-obra";
import { camposEmConflito, ConflitoEdicaoError, corpoConflito, separarBase } from "@features/xgestao/sincronia/conflito";

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;

  const { id } = await ctx.params;
  const access = await findObraAccess(
    id,
    { id: guard.user.id, role: guard.user.role },
    { allowDiscovery: true },
  );
  if (!access) {
    const r = NextResponse.json({ message: "Obra não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }

  // Anexos com URL: signed se file privado, public caso contrário.
  const anexosRows = canAccessObraArea(access, "equipe") ? await db
    .select({
      id: obraAnexos.id,
      tipo: obraAnexos.tipo,
      observacao: obraAnexos.observacao,
      createdAt: obraAnexos.createdAt,
      fileId: obraAnexos.fileId,
      bucketKey: userFiles.bucketKey,
      originalName: userFiles.originalName,
      mime: userFiles.mime,
      sizeBytes: userFiles.sizeBytes,
      publicUrl: userFiles.publicUrl,
      visibility: userFiles.visibility,
    })
    .from(obraAnexos)
    .innerJoin(userFiles, eq(userFiles.id, obraAnexos.fileId))
    .where(and(eq(obraAnexos.obraId, id), isNull(userFiles.deletedAt))) : [];

  const anexos = await Promise.all(
    anexosRows.map(async (a) => {
      const url = a.visibility === "public"
        ? (a.publicUrl ?? publicUrlForKey(a.bucketKey))
        : await createSignedReadUrl({ key: a.bucketKey, filename: a.originalName }).catch(() => null);
      return {
        id: a.id,
        tipo: a.tipo,
        observacao: a.observacao,
        createdAt: a.createdAt,
        fileId: a.fileId,
        originalName: a.originalName,
        mime: a.mime,
        sizeBytes: a.sizeBytes,
        url,
      };
    }),
  );

  const isContratante = guard.user.role === "contratante";
  const isAdmin = isAdminLike(guard.user.role);
  const isEmpreiteiro = guard.user.role === "empreiteiro";

  // Queries em paralelo: candidaturas, medições, empreiteira, foto capa.
  const [
    candidaturasCountResult,
    medicoesRows,
    empreiteiraRow,
    fotoCapa,
    minhaCandidaturaRows,
  ] = await Promise.all([
    // Contagem de candidaturas pendentes (só útil ao contratante/admin).
    isContratante || isAdmin
      ? db
          .select({ c: count() })
          .from(candidaturas)
          .where(and(eq(candidaturas.obraId, id), eq(candidaturas.status, "pendente")))
      : Promise.resolve([{ c: 0 }]),

    // Medições (contratante + admin veem todas).
    isContratante || isAdmin
      ? db
          .select({
            id: medicoes.id,
            numero: medicoes.numero,
            etapa: medicoes.etapa,
            descricao: medicoes.descricao,
            percentual: medicoes.percentual,
            valor: medicoes.valor,
            status: medicoes.status,
            motivoContestacao: medicoes.motivoContestacao,
            createdAt: medicoes.createdAt,
            decidedAt: medicoes.decidedAt,
          })
          .from(medicoes)
          .where(eq(medicoes.obraId, id))
      : Promise.resolve([]),

    // Dados da empreiteira vinculada (nome, contato).
    access.obra.empreiteiraId
      ? db
          .select({
            id: empreiteiras.id,
            nome: empreiteiras.nome,
            responsavel: empreiteiras.responsavel,
            telefone: empreiteiras.telefone,
            email: users.email,
            userImage: users.image,
            empreiteiraAvatarUrl: empreiteiras.avatarUrl,
          })
          .from(empreiteiras)
          .innerJoin(users, eq(users.id, empreiteiras.userId))
          .where(eq(empreiteiras.id, access.obra.empreiteiraId))
          .limit(1)
      : Promise.resolve([]),

    // URL da foto de capa (pública ou signed).
    access.obra.fotoCapaFileId && canAccessObraArea(access, "diario")
      ? db
          .select({
            bucketKey: userFiles.bucketKey,
            publicUrl: userFiles.publicUrl,
            visibility: userFiles.visibility,
          })
          .from(userFiles)
          .where(and(eq(userFiles.id, access.obra.fotoCapaFileId), isNull(userFiles.deletedAt)))
          .limit(1)
      : Promise.resolve([]),

    // Candidatura DO PRÓPRIO empreiteiro logado nesta obra (J40 P0 #1).
    // Sem isto o adapter caía em `applicationStatus: 'nao_aplicado'` fixo, e o
    // empreiteiro que já se candidatou continuava vendo o CTA "Candidatar-se",
    // com o chat travado mesmo após a candidatura ser aceita.
    // Usa idx_candidaturas_obra_empreiteiro. Escopado ao user do JWT — nunca
    // expõe candidatura de concorrente.
    isEmpreiteiro
      ? db
          .select({ status: candidaturas.status })
          .from(candidaturas)
          .where(and(eq(candidaturas.obraId, id), eq(candidaturas.empreiteiroId, guard.user.id)))
          .orderBy(desc(candidaturas.createdAt))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const candidaturasCount = Number((candidaturasCountResult[0] as { c: number | string } | undefined)?.c ?? 0);

  // Resolve URL da foto de capa.
  let fotoCapaUrl: string | null = null;
  if (fotoCapa[0] && canAccessObraArea(access, "diario")) {
    const f = fotoCapa[0] as { bucketKey: string; publicUrl: string | null; visibility: string };
    fotoCapaUrl = f.visibility === "public"
      ? (f.publicUrl ?? publicUrlForKey(f.bucketKey))
      : await createSignedReadUrl({ key: f.bucketKey }).catch(() => null);
  }

  // Dias restantes até dataPrevisao.
  let diasRestantes = 0;
  if (access.obra.dataPrevisao) {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const previsao = new Date(access.obra.dataPrevisao);
    diasRestantes = Math.max(0, Math.ceil((previsao.getTime() - hoje.getTime()) / 86_400_000));
  }

  // Empreiteiro: sanitizar PII do contratante.
  const obraOutRaw = guard.user.role === "empreiteiro"
    ? (() => { const { clienteId, ...rest } = access.obra; return rest; })()
    : access.obra;
  const obraOut = { ...obraOutRaw } as Record<string, unknown>;
  if (!canAccessObraArea(access, "cronograma")) {
    delete obraOut.progresso;
  }
  if (!canAccessObraArea(access, "diario")) {
    delete obraOut.fotoCapaFileId;
  }
  // `valorPago` is an aggregate across finance categories. A category-limited
  // member must not infer hidden entries through the obra summary.
  if (
    !canAccessObraArea(access, "financeiro") ||
    (access.xgestaoCategoriasFinanceiroPermitidas != null && access.role === "empreiteiro")
  ) {
    delete obraOut.valorPago;
    delete obraOut.valorTotal;
  }

  // Enum do banco (`pendente|aceita|rejeitada`) → enum da UI (`ApplicationStatus`).
  // Sem candidatura → 'nao_aplicado'. Só é computado para empreiteiro.
  const minhaCandidaturaStatus = (minhaCandidaturaRows[0] as { status: string } | undefined)?.status;
  const applicationStatus = !isEmpreiteiro
    ? undefined
    : minhaCandidaturaStatus === "pendente"
      ? "aplicado"
      : minhaCandidaturaStatus === "aceita"
        ? "aceito"
        : minhaCandidaturaStatus === "rejeitada"
          ? "rejeitado"
          : "nao_aplicado";

  // Escopo planejado pelo contratante. Alimenta o bloco "Escopo e Fases
  // Previstas" no detalhe da obra — antes o adapter devolvia `[]` fixo e o
  // card aparecia sempre vazio para o empreiteiro.
  const etapasRows = canAccessObraArea(access, "cronograma") ? await db
    .select({
      id: obraEtapas.id,
      nome: obraEtapas.nome,
      descricao: obraEtapas.descricao,
      ordem: obraEtapas.ordem,
      status: obraEtapas.status,
      prazo: obraEtapas.prazo,
    })
    .from(obraEtapas)
    .where(eq(obraEtapas.obraId, id))
    .orderBy(asc(obraEtapas.ordem), asc(obraEtapas.createdAt)) : [];

  const r = NextResponse.json({
    ...obraOut,
    anexos,
    etapas: etapasRows,
    candidaturasCount,
    ...(applicationStatus ? { applicationStatus } : {}),
    medicoes: medicoesRows,
    empreiteiraInfo: canAccessObraArea(access, "equipe") && empreiteiraRow[0]
    ? {
        ...empreiteiraRow[0],
        avatarUrl: empreiteiraRow[0].userImage || empreiteiraRow[0].empreiteiraAvatarUrl || null,
      }
    : null,
    fotoCapaUrl: canAccessObraArea(access, "diario") ? fotoCapaUrl : null,
    diasRestantes,
  });
  setNoCacheHeaders(r);
  return r;
}

const CEP_REGEX = /^\d{5}-?\d{3}$/;
const UF_REGEX = /^[A-Za-z]{2}$/;

/**
 * Valida formato dos campos que o editor do xgestão preenche. Espelha as regras
 * de `insertObraSchemaStrict`, que nesse produto nunca chega a rodar porque a
 * obra própria não transita para `publicada`.
 *
 * Retorna `null` quando está tudo certo, ou o mapa de erros por campo.
 */
function validarCamposObraPropria(
  body: Record<string, unknown>,
): Record<string, string[]> | null {
  const erros: Record<string, string[]> = {};
  if (body.valorTotal != null && !orcamentoApiValido(body.valorTotal)) {
    erros.valorTotal = ["Orçamento inválido: use valor não negativo com até 13 dígitos inteiros e 2 centavos."];
  }

  const texto = (valor: unknown) => (typeof valor === "string" ? valor.trim() : "");

  if ("nome" in body && texto(body.nome).length < 3) {
    erros.nome = ["Informe um nome com pelo menos 3 caracteres."];
  }
  if (body.areaM2 != null && Number(texto(body.areaM2)) >= 100_000_000) {
    erros.areaM2 = ["Área acima do limite permitido."];
  }

  if ("cep" in body && body.cep != null && texto(body.cep) && !CEP_REGEX.test(texto(body.cep))) {
    erros.cep = ["CEP inválido (use 00000-000)"];
  }
  if ("uf" in body && body.uf != null && texto(body.uf) && !UF_REGEX.test(texto(body.uf))) {
    erros.uf = ["UF inválida (2 letras)"];
  }
  for (const campo of ["areaM2", "valorTotal"] as const) {
    if (!(campo in body) || body[campo] == null) continue;
    const bruto = texto(body[campo]);
    if (!bruto) continue;
    const numero = Number(bruto);
    if (!Number.isFinite(numero) || numero < 0) {
      erros[campo] = [
        campo === "areaM2"
          ? "Área inválida (informe um número, ex.: 120.5)"
          : "Orçamento inválido (informe um número)",
      ];
    }
  }

  return Object.keys(erros).length > 0 ? erros : null;
}

/**
 * PATCH /api/obras/[id]
 *  - Ownership (contratante dono) OU isAdminLike.
 *  - Permite transição rascunho→publicada com validação completa.
 *  - Bloqueia edição de clienteId/empreiteiraId (este último vem de J05).
 *  - Edição de valorTotal/descricao em obra com empreiteiraId != null → 409.
 */
export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;

  const { id } = await ctx.params;
  const access = await findObraAccess(
    id,
    { id: guard.user.id, role: guard.user.role },
    { allowDiscovery: true },
  );
  if (!access) {
    const r = NextResponse.json({ message: "Obra não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (!canWriteObraContent(access)) {
    const r = NextResponse.json({ message: "Sem permissão para editar." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  // O empreiteiro só altera a própria obra xgestão: sem contratante e vinculada
  // à sua empreiteira (findObraWithAccess já garantiu este último vínculo).
  const isObraPropriaXGestao =
    guard.user.role === "empreiteiro" &&
    access.obra.clienteId === null &&
    access.obra.empreiteiraId === access.empreiteiraId;
  if (guard.user.role === "empreiteiro" && !isObraPropriaXGestao) {
    const r = NextResponse.json({ message: "Sem permissão para editar." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }

  const { dados, base } = separarBase(await request.json().catch(() => ({})));
  const body = dados as Record<string, any> | null;
  const {
    clienteId: _c,
    empreiteiraId: _e,
    id: _i,
    // Moderação é exclusiva do admin via endpoints /api/admin/obras/[id]/(aprovar|rejeitar) (Task #86).
    statusModeracao: _modS,
    motivoModeracao: _modM,
    moderadoEm: _modE,
    moderadoPor: _modP,
    // Estado financeiro: só o fluxo de pagamentos/webhook escreve (J08/J48).
    valorPago: _vp,
    // Contrato entre as partes: só a rota de assinatura efetiva (J58). Sem o
    // strip, este PATCH genérico contornaria o gate de `em_andamento` abaixo.
    contratoStatus: _cs,
    // Curadoria da home é do admin via /api/admin/obras/destaque (J25).
    destaque: _dst,
    destaqueOrdem: _dstO,
    ...safeBody
  } = body ?? {};

  // Valida apenas os campos enviados (partial — sem superRefine de endereço).
  // Permite patches pontuais como { fotoCapaFileId } sem exigir campos de publicação.
  const incomingParsed = insertObraSchema.partial().safeParse(safeBody);
  if (!incomingParsed.success) {
    const r = NextResponse.json(
      { message: "Dados inválidos", errors: incomingParsed.error.flatten() },
      { status: 400 },
    );
    setNoCacheHeaders(r);
    return r;
  }
  // O PATCH genérico também edita campos usados por áreas com guard próprio.
  // Não deixar a edição das informações da obra contornar essas restrições.
  const camposPorArea = {
    financeiro: ["orcamento", "valorTotal"],
    cronograma: ["dataInicio", "dataPrevisao", "progresso"],
    diario: ["fotoCapaFileId"],
  } as const;
  for (const [area, campos] of Object.entries(camposPorArea) as Array<
    [keyof typeof camposPorArea, readonly string[]]
  >) {
    if (campos.some((campo) => Object.hasOwn(incomingParsed.data, campo)) &&
        !canAccessObraArea(access, area)) {
      const r = NextResponse.json({ message: "Sem permissão para esta área." }, { status: 403 });
      setNoCacheHeaders(r);
      return r;
    }
  }
  if (access.xgestaoCategoriasFinanceiroPermitidas != null &&
      (Object.hasOwn(incomingParsed.data, "valorTotal") ||
       Object.hasOwn(incomingParsed.data, "orcamento"))) {
    const r = NextResponse.json({ message: "Sem permissão para editar os totais financeiros." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }

  // Na obra própria do xgestão o avanço é grandeza medida: quem escreve
  // `obras.progresso` é o fluxo de medições (POST /api/empreiteiro/medicoes),
  // que registra autor, data e fotos. Aceitar o campo aqui criaria uma segunda
  // fonte de verdade e faria a próxima medição partir do valor sobrescrito.
  if (isObraPropriaXGestao && "progresso" in safeBody) {
    const r = NextResponse.json(
      {
        error: "PROGRESSO_SOMENTE_POR_MEDICAO",
        message: "O progresso da obra é atualizado ao registrar uma atualização, não pela edição.",
      },
      { status: 409 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  // O schema estrito (CEP, UF, numéricos) só roda na transição para
  // 'publicada', caminho impossível no xgestão. Sem esta checagem, um CEP
  // malformado é salvo e uma área não-numérica chega à coluna `numeric` e
  // derruba o update com 500.
  if (isObraPropriaXGestao) {
    const invalido = validarCamposObraPropria(safeBody);
    if (invalido) {
      const r = NextResponse.json(
        { message: "Dados inválidos", errors: { fieldErrors: invalido } },
        { status: 400 },
      );
      setNoCacheHeaders(r);
      return r;
    }
  }

  // Obras próprias permanecem operacionais e privadas; publicação/moderação
  // pertence ao marketplace e não faz parte do produto xgestão.
  if (
    isObraPropriaXGestao &&
    "visibilidade" in incomingParsed.data &&
    incomingParsed.data.visibilidade !== "rascunho"
  ) {
    const r = NextResponse.json(
      { message: "Obras próprias do xgestão não podem ser publicadas no marketplace." },
      { status: 403 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  // Quando transitando para 'publicada', valida o objeto merged com o schema estrito
  // (endereço, CEP, tipo, modalidade etc. obrigatórios).
  const indoPublicar =
    "visibilidade" in safeBody &&
    safeBody.visibilidade === "publicada" &&
    access.obra.visibilidade !== "publicada";
  if (indoPublicar) {
    const merged = { ...access.obra, ...incomingParsed.data };
    const strictParsed = insertObraSchemaStrict.safeParse(merged);
    if (!strictParsed.success) {
      const r = NextResponse.json(
        { message: "Dados inválidos", errors: strictParsed.error.flatten() },
        { status: 400 },
      );
      setNoCacheHeaders(r);
      return r;
    }
  }

  // Bloqueio: valorTotal/descricao não podem ser alterados após vínculo com empreiteira.
  if (access.obra.clienteId !== null && access.obra.empreiteiraId !== null) {
    const valorMudou = "valorTotal" in safeBody && String(safeBody.valorTotal) !== String(access.obra.valorTotal);
    const descMudou = "descricao" in safeBody && safeBody.descricao !== access.obra.descricao;
    if (valorMudou || descMudou) {
      const r = NextResponse.json(
        {
          error: "OBRA_LOCKED_AFTER_BIND",
          message: "Obra já vinculada a uma empreiteira. Use aditivo (J10) para alterar valor ou escopo.",
        },
        { status: 409 },
      );
      setNoCacheHeaders(r);
      return r;
    }
  }

  // Anti-IDOR: `fotoCapaFileId` referencia um userFiles.id. Só o dono do arquivo
  // (ou um admin) pode vinculá-lo como capa — senão um contratante poderia apontar
  // a capa da própria obra para o arquivo PRIVADO de outro usuário e lê-lo via a
  // signed URL que o GET resolve. Espelha a checagem `invalid_capa` do admin/J25.
  if ("fotoCapaFileId" in safeBody && safeBody.fotoCapaFileId != null) {
    const fileId = String(safeBody.fotoCapaFileId);
    const [f] = await db
      .select({
        id: userFiles.id,
        kind: userFiles.kind,
        mime: userFiles.mime,
        visibility: userFiles.visibility,
        ownerUserId: userFiles.ownerUserId,
      })
      .from(userFiles)
      .where(and(eq(userFiles.id, fileId), isNull(userFiles.deletedAt)))
      .limit(1);
    const isImage = Boolean(f?.mime?.startsWith("image/"));
    let isAuthorizedWorkMedia = false;
    if (f?.kind === "obra_foto") {
      const [linkedPhoto] = await db
        .select({ id: obraFotos.id })
        .from(obraFotos)
        .where(and(eq(obraFotos.obraId, id), eq(obraFotos.fileId, fileId)))
        .limit(1);
      isAuthorizedWorkMedia = Boolean(linkedPhoto);
    }
    const isOwner = f?.ownerUserId === guard.user.id;
    const allowedMedia =
      (f?.kind === "obra_capa" && isOwner) ||
      (f?.kind === "obra_foto" && isAuthorizedWorkMedia && (isOwner || isAdminLike(guard.user.role)));
    // EMP-02 — na obra do xgestão a capa é privada (o GET devolve URL assinada).
    const visibilidadeOk = f?.visibility === "public" || ehObraXgestao(access.obra);
    if (!f || !isImage || !visibilidadeOk || !allowedMedia) {
      const r = NextResponse.json({ message: "Capa inválida." }, { status: 422 });
      setNoCacheHeaders(r);
      return r;
    }
  }

  // J58 — enquanto o contrato entre as partes não está `assinado`, este PATCH
  // genérico não pode promover a obra a `em_andamento`. Só a rota de assinatura
  // (app/api/obras/[id]/contrato/assinar) efetiva a obra. Blinda um vetor secundário
  // (o campo `status` faz parte do insertObraSchema.partial()).
  if (
    "status" in safeBody &&
    safeBody.status === "em_andamento" &&
    access.obra.contratoStatus != null &&
    access.obra.contratoStatus !== "assinado"
  ) {
    const r = NextResponse.json(
      {
        error: "CONTRATO_PENDENTE",
        message: "A obra só inicia após a assinatura do contrato por ambas as partes.",
      },
      { status: 409 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  // Aplica apenas os campos enviados (não sobrescreve com merged completo).
  const updateData: Record<string, unknown> = {};
  for (const k of Object.keys(safeBody)) {
    updateData[k] = (incomingParsed.data as any)[k];
  }
  updateData.updatedAt = new Date();

  // J03 — Task #86: transição para 'publicada' reseta moderação para 'pendente'
  // (cobre primeira publicação e re-submissão após rejeição). Não vale para admin
  // empurrando alteração administrativa sem mudar visibilidade.
  // `indoPublicar` foi computado acima (junto à validação estrita).
  if (indoPublicar) {
    updateData.statusModeracao = "pendente";
    updateData.motivoModeracao = null;
    updateData.moderadoEm = null;
    updateData.moderadoPor = null;
  }

  // Um valor que passa pelo Zod mas o Postgres recusa (numeric malformado, por
  // exemplo) deve virar 400 com mensagem útil, não 500 sem contexto. Só erro de
  // dado é convertido: falha de infraestrutura continua subindo como 500, senão
  // um banco fora do ar apareceria como "confira os valores informados".
  let updated: typeof obras.$inferSelect;
  try {
    if (isObraPropriaXGestao && access.obra.empreiteiraId) {
      updated = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${access.obra.empreiteiraId!}))`);
        const plano = await planoDaEmpresa(access.obra.empreiteiraId!, tx);
        if (plano.somenteLeitura) throw Object.assign(new Error("Conta somente para leitura."), { code: "XGESTAO_SOMENTE_LEITURA" });
        const [atual] = await tx.select().from(obras).where(eq(obras.id, id)).for("update");
        const campos = camposEmConflito(atual, base, safeBody);
        if (campos.length > 0) throw new ConflitoEdicaoError(campos);
        if (atual.status === "concluida" && updateData.status && updateData.status !== "concluida") {
          const [{ total }] = await tx.select({ total: count() }).from(obras).where(and(
            eq(obras.empreiteiraId, access.obra.empreiteiraId!), isNull(obras.clienteId), ne(obras.status, "concluida"),
            // XG48 — obra só para visualização pelo plano não ocupa vaga.
            eq(obras.xgestaoBloqueadaPorPlano, false),
          ));
          if (total >= plano.limites.obrasAtivas) throw Object.assign(new Error("Limite de obras ativas atingido. Conclua uma obra ou escolha um plano maior antes de reabrir."), { code: "XGESTAO_COTA" });
        }
        const [row] = await tx.update(obras).set(updateData).where(eq(obras.id, id)).returning();
        return row;
      });
    } else {
      [updated] = await db.update(obras).set(updateData).where(eq(obras.id, id)).returning();
    }
  } catch (error) {
    if (error instanceof ConflitoEdicaoError) {
      const r = NextResponse.json(corpoConflito(error.campos), { status: 409 });
      setNoCacheHeaders(r);
      return r;
    }
    const erroPlano = error as { code?: string; message?: string };
    if (erroPlano.code === "XGESTAO_COTA" || erroPlano.code === "XGESTAO_SOMENTE_LEITURA") {
      const r = NextResponse.json({ code: erroPlano.code, message: erroPlano.message }, {
        status: erroPlano.code === "XGESTAO_COTA" ? 409 : 403,
      });
      setNoCacheHeaders(r);
      return r;
    }
    // Classe 22 = data exception, 23 = integrity constraint violation.
    const code = (error as { code?: string })?.code ?? "";
    if (!/^(22|23)/.test(code)) throw error;
    const r = NextResponse.json(
      { message: "Não foi possível salvar: verifique os valores informados." },
      { status: 400 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  // EMP-12 — trocar (ou remover) a capa enviada só para isso apaga o arquivo
  // antigo. Foto da galeria usada como capa continua na galeria.
  if (
    ehObraXgestao(access.obra) &&
    "fotoCapaFileId" in safeBody &&
    access.obra.fotoCapaFileId &&
    access.obra.fotoCapaFileId !== updated.fotoCapaFileId
  ) {
    const [antiga] = await db
      .select({ kind: userFiles.kind })
      .from(userFiles)
      .where(eq(userFiles.id, access.obra.fotoCapaFileId));
    if (antiga?.kind === "obra_capa") {
      await descartarArquivos([access.obra.fotoCapaFileId], { route: "/api/obras/[id]", userId: guard.user.id });
    }
  }

  await recordAudit({
    actorId: guard.user.id,
    action: "obras.update",
    targetUserId: null,
    payload: {
      obraId: id,
      changes: Object.keys(safeBody),
      visibilidadeAnterior: access.obra.visibilidade,
      visibilidadeNova: updated.visibilidade,
    },
    request,
  });

  // J07: a atividade "obra_publicada" agora é emitida pelo endpoint de
  // aprovação admin (Task #86), não mais aqui. Publicar só envia para moderação.

  // J20 — dispara NPS quando a obra transita para 'concluida'. Fire-and-forget
  // (padrão registrarAtividade): não bloqueia a resposta e é idempotente.
  if (access.obra.status !== "concluida" && updated.status === "concluida") {
    void dispararSurveyObraConcluida(id);
  }

  const r = NextResponse.json(filterObraPayloadByAreas(access, updated));
  setNoCacheHeaders(r);
  return r;
}

/**
 * DELETE /api/obras/[id]
 *  - Ownership ou isAdminLike.
 *  - 409 se há candidatura pendente. Cliente deve PATCH visibilidade='arquivada'.
 *  - Sem candidaturas → hard delete; cascade derruba obra_anexos.
 */
export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireVerifiedUser(request);
  if (guard.error) return guard.error;

  const { id } = await ctx.params;
  const access = await findObraAccess(
    id,
    { id: guard.user.id, role: guard.user.role },
    { allowDiscovery: true },
  );
  if (!access) {
    const r = NextResponse.json({ message: "Obra não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (!canWriteObraContent(access)) {
    const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    setNoCacheHeaders(r);
    return r;
  }
  // XG10 — o empreiteiro pode excluir a PRÓPRIA obra do xgestão (sem
  // contratante), mas segue barrado em obra de marketplace: lá a obra é do
  // contratante, e apagá-la destruiria o histórico da outra parte.
  if (guard.user.role === "empreiteiro") {
    const empresa = access.obra.clienteId === null
      ? await resolverEmpresaDoUsuario(guard.user.id)
      : null;
    // Exclusão é deliberadamente mais restrita que edição: somente o dono da
    // empresa pode apagar uma obra própria, mesmo que gestor/colaborador tenha
    // permissão "editar" no escopo daquela obra.
    const obraPropriaDoDono =
      empresa?.papel === "dono" &&
      empresa.empreiteiraId === access.obra.empreiteiraId &&
      access.empreiteiraId === empresa.empreiteiraId;
    if (!obraPropriaDoDono || access.isDiscoveryOnly) {
      const r = NextResponse.json({ message: "Sem permissão." }, { status: 403 });
      setNoCacheHeaders(r);
      return r;
    }
  }

  // Transação + SELECT ... FOR UPDATE na row da obra para fechar a janela de
  // corrida entre "tem candidatura pendente?" e o DELETE. Se uma candidatura
  // for criada concorrentemente, ou ela vê a row travada e espera (e o count
  // posterior a enxerga → 409) ou o DELETE roda primeiro e o INSERT da
  // candidatura falha por FK.
  const obraXgestao = ehObraXgestao(access.obra);
  // XG59 — no xgestão o dono informa o motivo (em "Outro", o texto também).
  // Outros caminhos (admin, marketplace) seguem sem exigir.
  const corpoExclusao = (await request.json().catch(() => null)) as { motivo?: unknown; motivoTexto?: unknown } | null;
  const textoExclusao = typeof corpoExclusao?.motivoTexto === "string" ? corpoExclusao.motivoTexto.trim() : "";
  const motivoExclusao = isMotivoExclusaoObra(corpoExclusao?.motivo)
    ? { motivo: corpoExclusao.motivo, texto: textoExclusao.slice(0, MOTIVO_EXCLUSAO_TEXTO_MAX) || null }
    : null;
  if (obraXgestao && guard.user.role === "empreiteiro") {
    const erroMotivo = erroMotivoExclusao(corpoExclusao?.motivo, textoExclusao);
    if (erroMotivo) {
      const r = NextResponse.json({ message: erroMotivo }, { status: 400 });
      setNoCacheHeaders(r);
      return r;
    }
  }
  let arquivosParaApagar: ArquivoParaDescartar[] = [];
  const txResult = await db.transaction(async (tx) => {
    const locked = await tx
      .select({ id: obras.id })
      .from(obras)
      .where(eq(obras.id, id))
      .for("update");
    if (locked.length === 0) {
      return { kind: "not_found" as const };
    }

    const pendentes = await tx
      .select({ id: candidaturas.id })
      .from(candidaturas)
      .where(and(eq(candidaturas.obraId, id), eq(candidaturas.status, "pendente")));
    if (pendentes.length > 0) {
      return { kind: "conflict" as const, count: pendentes.length };
    }

    // EMP-03 — arquivos da obra do xgestão (galeria, documentos, capa, diário,
    // ocorrências, contratos da equipe, comprovantes). Coletados antes de os
    // vínculos sumirem e marcados como excluídos NA MESMA transação; o R2 só é
    // tocado depois do commit.
    if (obraXgestao) {
      arquivosParaApagar = await coletarArquivosDaObra(id, tx);
      await marcarArquivosExcluidos(arquivosParaApagar.map((a) => a.id), tx);
    }

    // XG10 — limpeza explícita dos filhos da obra.
    //
    // O schema Drizzle declara `onDelete: cascade` na maioria destas tabelas,
    // mas a auditoria do banco real mostrou que **11 delas não têm FK alguma**
    // para `obras` (criadas por bootstrap em runtime, antes de `obras` existir
    // ou sem a constraint chegar a ser registrada). Ou seja: o cascade era uma
    // promessa do código que o Postgres nunca cumpriu — apagar a obra deixaria
    // etapas, tarefas, fotos e diário órfãos, invisíveis e ocupando espaço.
    // Outras três (`financeiro`, `candidaturas`, `pagamentos_split`) têm FK com
    // NO ACTION, que faria o DELETE falhar.
    //
    // Apagar explicitamente cobre os dois casos e não depende de qual ambiente
    // recebeu quais constraints. A ordem respeita as dependências entre filhos.
    const checklistsDaObra = await tx
      .select({ id: obraChecklists.id })
      .from(obraChecklists)
      .where(eq(obraChecklists.obraId, id));
    if (checklistsDaObra.length > 0) {
      const checklistIds = checklistsDaObra.map((c) => c.id);
      await tx.delete(obraChecklistItens).where(inArray(obraChecklistItens.checklistId, checklistIds));
      // XG33 AJ-05 — marcações da recorrência (XG21), filhas do checklist.
      await tx.delete(obraChecklistMarcacoes).where(inArray(obraChecklistMarcacoes.checklistId, checklistIds));
    }

    const candidaturasDaObra = await tx
      .select({ id: candidaturas.id })
      .from(candidaturas)
      .where(eq(candidaturas.obraId, id));
    if (candidaturasDaObra.length > 0) {
      await tx.delete(candidaturaAnexos).where(
        inArray(candidaturaAnexos.candidaturaId, candidaturasDaObra.map((c) => c.id)),
      );
    }

    await tx.delete(obraChecklists).where(eq(obraChecklists.obraId, id));
    await tx.delete(obraTarefas).where(eq(obraTarefas.obraId, id));
    await tx.delete(obraEtapas).where(eq(obraEtapas.obraId, id));
    await tx.delete(obraDiario).where(eq(obraDiario.obraId, id));
    await tx.delete(obraOcorrencias).where(eq(obraOcorrencias.obraId, id));
    await tx.delete(obraFotos).where(eq(obraFotos.obraId, id));
    await tx.delete(obraAnexos).where(eq(obraAnexos.obraId, id));
    await tx.delete(obraEquipe).where(eq(obraEquipe.obraId, id));
    // XG33 AJ-05 — filhos do xgestão que a limpeza da XG10 não cobria. No banco
    // de dev `xgestao_membro_obras` não tem FK nenhuma para `obras` (sobraria o
    // vínculo do membro com uma obra inexistente); as outras três têm cascade em
    // dev, mas a regra desta limpeza é não depender das constraints do ambiente.
    await tx.delete(xgestaoMembroObras).where(eq(xgestaoMembroObras.obraId, id));
    await tx.delete(obraShareLinks).where(eq(obraShareLinks.obraId, id));
    await tx.delete(obraAditivos).where(eq(obraAditivos.obraId, id));
    await tx.delete(medicoes).where(eq(medicoes.obraId, id));
    await tx.delete(obrasSalvas).where(eq(obrasSalvas.obraId, id));
    await tx.delete(candidaturas).where(eq(candidaturas.obraId, id));
    await tx.delete(pagamentosSplit).where(eq(pagamentosSplit.obraId, id));
    await tx.delete(financeiro).where(eq(financeiro.obraId, id));

    await tx.delete(obras).where(eq(obras.id, id));
    return { kind: "deleted" as const };
  });

  if (txResult.kind === "not_found") {
    const r = NextResponse.json({ message: "Obra não encontrada" }, { status: 404 });
    setNoCacheHeaders(r);
    return r;
  }
  if (txResult.kind === "conflict") {
    const r = NextResponse.json(
      {
        error: "OBRA_HAS_PENDING_CANDIDATURAS",
        message: `Há ${txResult.count} candidatura(s) pendente(s). Arquive a obra em vez de excluir (PATCH visibilidade='arquivada').`,
      },
      { status: 409 },
    );
    setNoCacheHeaders(r);
    return r;
  }

  // EMP-03 — objetos do R2 só depois do commit; falha vira registro em
  // `app_errors` e não desfaz a exclusão.
  if (arquivosParaApagar.length > 0) {
    await apagarObjetosR2(arquivosParaApagar, { route: "/api/obras/[id]", userId: guard.user.id });
  }

  await recordAudit({
    actorId: guard.user.id,
    action: "obras.delete",
    targetUserId: null,
    // XG59 — motivo (obrigatório no xgestão) e empresa, para o admin ver.
    payload: {
      obraId: id,
      nome: access.obra.nome,
      empreiteiraId: access.obra.empreiteiraId ?? null,
      motivo: motivoExclusao?.motivo ?? null,
      motivoTexto: motivoExclusao?.texto ?? null,
    },
    request,
  });

  const r = NextResponse.json({ ok: true });
  setNoCacheHeaders(r);
  return r;
}
