/**
 * Catálogo dos fluxos do xgestão e do admin do xgestão medidos no PostHog.
 *
 * Cada fluxo diz como começa (página ou título da janela) e qual gravação o
 * conclui. Daí saem: iniciado, concluído, erro e abandonado, com o tempo gasto.
 * `tests/unit/fluxos.test.ts` falha se uma gravação ou janela nova ficar fora.
 */
import { rotaSemIds } from './otlp';

type Fluxo = {
  /** Fluxo de página inteira: começa ao abrir uma destas rotas. */
  paginas?: readonly string[];
  /** Título da janela, sempre texto fixo do código. O título nunca é enviado. */
  janela?: RegExp;
  /** "MÉTODO rota" que conclui o fluxo. */
  chamadas?: readonly string[];
};

const O = '/api/obras/:id';
const XO = '/api/xgestao/obras';
const ADM = '/api/admin/xgestao';

export const FLUXOS = {
  // Entrada
  entrar: { paginas: ['/login'], chamadas: ['POST /api/auth/login', 'POST /api/auth/oauth-convert'] },
  entrar_segundo_fator: { chamadas: ['POST /api/auth/2fa/verificar'] },
  criar_conta: { paginas: ['/cadastro'], chamadas: ['POST /api/auth/register'] },
  confirmar_email: { paginas: ['/verificar-email'], chamadas: ['POST /api/auth/resend-verification'] },
  recuperar_senha: { paginas: ['/recuperar-senha'], chamadas: ['POST /api/auth/forgot-password'] },
  criar_senha_nova: { paginas: ['/reset-senha'], chamadas: ['POST /api/auth/reset-password'] },
  aceitar_convite: { paginas: ['/definir-senha-inicial'], chamadas: ['POST /api/auth/definir-senha-inicial'] },
  trocar_senha_obrigatoria: { paginas: ['/trocar-senha-obrigatoria'], chamadas: ['POST /api/auth/change-password-forced'] },
  primeiros_passos: { paginas: ['/onboarding'], chamadas: ['POST /api/onboarding/concluir'] },

  // Roteiro guiado da obra: começa, avança e termina pelo próprio componente.
  tour_da_obra: {},
  tour_da_obra_completo: {},

  // Obra
  obra_criar: { janela: /^Nova obra$/, chamadas: [`POST ${XO}`] },
  obra_perfil_incompleto: { janela: /^(Complete seu perfil antes|Faltam dados da empresa$)/ },
  obra_editar_informacoes: { janela: /^Informações da obra$/, chamadas: [`PATCH ${O}`] },
  obra_editar_localizacao: { janela: /^Localização da obra$/, chamadas: [`PATCH ${O}`] },
  obra_editar_valores: { janela: /^Editar valores do contrato$/, chamadas: [`PATCH ${O}`] },
  obra_trocar_capa: { janela: /^(Imagem de capa|Remover a capa da obra\?)$/, chamadas: [`PATCH ${O}`] },
  obra_ajustar_capa: { janela: /^Ajustar a capa$/ },
  obra_excluir: { janela: /^Excluir obra$/, chamadas: [`DELETE ${O}`] },
  obra_relatorio: { janela: /^Relatório da Obra$/i },

  // Etapas, tarefas e checklists
  etapa_criar: { janela: /^(Nova|Adicionar) etapa$/i, chamadas: [`POST ${O}/etapas`] },
  etapa_editar: { janela: /^Editar etapa$/i, chamadas: [`PATCH ${O}/etapas/:id`] },
  etapa_excluir: { janela: /^Excluir etapa/i, chamadas: [`DELETE ${O}/etapas/:id`] },
  tarefa_criar: { janela: /^(Nova|Adicionar) tarefa$/i, chamadas: [`POST ${O}/tarefas`] },
  tarefa_editar: { janela: /^Editar tarefa$/i, chamadas: [`PATCH ${O}/tarefas/:id`] },
  tarefa_bloquear: { janela: /^Bloquear tarefa$/, chamadas: [`PATCH ${O}/tarefas/:id`] },
  tarefa_etiqueta: { janela: /^Editar etiqueta$/ },
  tarefa_progresso: { janela: /^Atualizar progresso$/, chamadas: [`PATCH ${O}/tarefas/:id`] },
  tarefa_registro: { janela: /^(Registro de conclusão|Progresso atual)$/ },
  tarefa_excluir: { janela: /^Excluir tarefa/, chamadas: [`DELETE ${O}/tarefas/:id`] },
  checklist_criar: { janela: /^(Novo|Adicionar|Criar) checklist$/i, chamadas: [`POST ${O}/checklists`] },
  checklist_editar: { janela: /^Editar checklist$/i, chamadas: [`PATCH ${O}/checklists/:id`] },
  checklist_assinar: { janela: /^Assinar checklist$/, chamadas: [`PATCH ${O}/checklists/:id`] },
  checklist_finalizar: { janela: /^Finalizar com itens pendentes/, chamadas: [`PATCH ${O}/checklists/:id`] },
  checklist_reabrir: { janela: /^Reabrir checklist/, chamadas: [`PATCH ${O}/checklists/:id`] },
  checklist_excluir: { janela: /^Excluir checklist/i, chamadas: [`DELETE ${O}/checklists/:id`] },

  // Dia a dia
  membro_adicionar: { janela: /^Adicionar membro$/i, chamadas: [`POST ${O}/equipe`] },
  membro_editar: { janela: /^Editar membro$/i, chamadas: [`PATCH ${O}/equipe/:id`] },
  membro_permissoes: { janela: /^Permissões de acesso$/ },
  membro_remover: { janela: /^Remover (?!o acesso de |a capa da obra).*\?$/, chamadas: [`DELETE ${O}/equipe/:id`] },
  foto_enviar: { janela: /^Upload de Fotos$/i, chamadas: [`POST ${O}/fotos`] },
  foto_editar: { chamadas: [`PATCH ${O}/fotos/:id`] },
  foto_excluir: { janela: /^Excluir (a )?foto/i, chamadas: [`DELETE ${O}/fotos/:id`] },
  diario_registrar: { janela: /^Nova atividade$/, chamadas: [`POST ${O}/diario`] },
  diario_editar: { janela: /^Editar atividade$/, chamadas: [`PATCH ${O}/diario/:id`] },
  diario_excluir: { janela: /^Excluir (registro|atividade)/i, chamadas: [`DELETE ${O}/diario/:id`] },
  ocorrencia_criar: { janela: /^Registrar problema da obra$/, chamadas: [`POST ${O}/ocorrencias`] },
  ocorrencia_editar: { janela: /^Editar problema da obra$/, chamadas: [`PATCH ${O}/ocorrencias/:id`] },
  ocorrencia_resolver: { janela: /^Resolver problema$/, chamadas: [`POST ${O}/ocorrencias/:id/resolver`] },
  ocorrencia_reabrir: { janela: /^Reabrir ocorrência/i, chamadas: [`POST ${O}/ocorrencias/:id/reabrir`] },
  ocorrencia_excluir: { janela: /^Excluir ocorrência/i, chamadas: [`DELETE ${O}/ocorrencias/:id`] },
  documento_enviar: { janela: /^Adicionar documento$/, chamadas: [`POST ${O}/anexos`] },
  documento_excluir: { janela: /^Excluir (o )?documento/i, chamadas: [`DELETE ${O}/anexos/:id`] },

  // Financeiro
  lancamento_criar: { janela: /^Lançar (entrada|saída)$/, chamadas: [`POST ${O}/financeiro`] },
  lancamento_editar: { janela: /^Editar( (lançamento|entrada|saída))?$/, chamadas: [`PATCH ${O}/financeiro/:id`] },
  lancamento_excluir: { janela: /^Excluir (lançamento|pagamento|recebimento|gasto|entrada|saída)/i, chamadas: [`DELETE ${O}/financeiro/:id`] },
  aditivo_criar: { janela: /^Lançar aditivo$/, chamadas: [`POST ${O}/aditivos`] },
  aditivo_editar: { janela: /^Editar aditivo$/i, chamadas: [`PATCH ${O}/aditivos/:id`] },
  aditivo_excluir: { janela: /^Excluir aditivo/, chamadas: [`DELETE ${O}/aditivos/:id`] },

  // Link do cliente
  link_criar: { janela: /^Compartilhar link$/, chamadas: [`POST ${XO}/:id/share`] },
  link_editar: { chamadas: [`PATCH ${XO}/:id/share/:id`] },
  link_revogar: { janela: /^(Revogar|Excluir) o link/, chamadas: [`DELETE ${XO}/:id/share/:id`] },
  // XG59 — desativar/reativar sem trocar o endereço.
  link_situacao: { chamadas: [`POST ${XO}/:id/share/:id`] },

  // Empresa
  pessoa_convidar: { janela: /^Convidar pessoa$/, chamadas: ['POST /api/xgestao/membros'] },
  pessoa_convite_enviado: { janela: /^(Convite enviado|Link novo do convite)$/ },
  pessoa_permissoes: { janela: /^(Permissões de (?!acesso$)|Editar (?!membro$|fornecedor$))/, chamadas: ['PATCH /api/xgestao/membros/:id'] },
  // XG60 — reativar com a equipe cheia abre "Equipe completa" para liberar a vaga.
  pessoa_reativar: { janela: /^Equipe completa$/, chamadas: ['POST /api/xgestao/membros/:id'] },
  obra_acesso_equipe: { janela: /^(Dar acesso a alguém da equipe|Tirar o acesso de .*\?|Remover o acesso de .*\?)$/, chamadas: ['PUT /api/xgestao/obras/:id/acessos'] },
  pessoa_reenviar_convite: { chamadas: ['POST /api/xgestao/membros/:id/reenviar'] },
  pessoa_remover: { janela: /^Desativar o acesso de .*\?$/, chamadas: ['DELETE /api/xgestao/membros/:id'] },
  fornecedor_criar: { janela: /^Novo fornecedor$/, chamadas: ['POST /api/xgestao/fornecedores'] },
  fornecedor_editar: { janela: /^Editar fornecedor$/, chamadas: ['PATCH /api/xgestao/fornecedores/:id'] },
  fornecedor_desativar: { chamadas: ['POST /api/xgestao/fornecedores/:id'] },
  fornecedor_excluir: { janela: /^Excluir .* do cadastro\?$/, chamadas: ['DELETE /api/xgestao/fornecedores/:id'] },

  // Plano
  teste_aviso: { janela: /^(Seu teste grátis|Bem-vind|Teste grátis)/i, chamadas: ['POST /api/xgestao/teste', 'POST /api/xgestao/teste/continuar-free'] },
  assinar: { chamadas: ['POST /api/assinaturas/checkout'] },
  plano_trocar: { janela: /^(Mudar para|Manter) o plano /, chamadas: ['POST /api/assinaturas/trocar'] },
  assinatura_cancelar: { janela: /^Cancelar a assinatura\?$/, chamadas: ['POST /api/assinaturas/cancelar'] },
  pagamento_regularizar: { chamadas: ['POST /api/xgestao/assinatura/regularizar'] },

  // Conta
  perfil_salvar: { chamadas: ['PATCH /api/perfil/empreiteiro', 'PATCH /api/perfil/admin'] },
  preferencias_salvar: { chamadas: ['PATCH /api/perfil/preferencias', 'PATCH /api/xgestao/marketing'] },
  senha_trocar: { chamadas: ['POST /api/auth/change-password'] },
  email_trocar: { chamadas: ['POST /api/auth/trocar-email'] },
  segundo_fator_ativar: { chamadas: ['POST /api/auth/2fa/setup', 'POST /api/auth/2fa/confirmar'] },
  segundo_fator_desativar: { chamadas: ['POST /api/auth/2fa/desativar'] },
  sessao_encerrar: { chamadas: ['DELETE /api/perfil/sessoes/:id'] },
  conta_desativar: { chamadas: ['POST /api/auth/desativar-conta'] },
  termos_aceitar: { janela: /^Atualizamos nossos documentos$/, chamadas: ['POST /api/perfil/consent/accept'] },
  termos_revogar: { chamadas: ['POST /api/perfil/consent/revoke'] },
  sair: { chamadas: ['POST /api/auth/logout'] },

  // Administração do xgestão
  admin_assinante_editar: { chamadas: [`PATCH ${ADM}/assinantes/:id`] },
  admin_contato_registrar: { chamadas: [`POST ${ADM}/assinantes/:id/contatos`] },
  admin_administrador_criar: { janela: /^Administrador adicionado$|^Adicionar administrador$/, chamadas: [`POST ${ADM}/administradores`] },
  admin_administrador_ativar: { chamadas: [`POST ${ADM}/administradores/:id/ativo`] },
  admin_administrador_senha: { janela: /^Nova senha para /, chamadas: [`POST ${ADM}/administradores/:id/reset-password`] },
} as const satisfies Record<string, Fluxo>;

export type NomeFluxo = keyof typeof FLUXOS;
const LISTA = Object.entries(FLUXOS) as [NomeFluxo, Fluxo][];

export const fluxoDaPagina = (rota: string): NomeFluxo | null =>
  LISTA.find(([, f]) => f.paginas?.includes(rota))?.[0] ?? null;

/** Janela fora do catálogo vira "outra_janela": o título pode ter o nome de alguém. */
export const fluxoDaJanela = (titulo: string): NomeFluxo | null =>
  LISTA.find(([, f]) => f.janela?.test(titulo.trim()))?.[0] ?? null;

/** A mesma gravação serve a várias janelas (editar a obra): vale a que está aberta. */
export function fluxoDaChamada(metodo: string, url: string, abertos: readonly NomeFluxo[] = []): NomeFluxo | null {
  const chamada = `${metodo.toUpperCase()} ${rotaSemIds(url)}`;
  const possiveis = LISTA.filter(([, f]) => f.chamadas?.includes(chamada)).map(([nome]) => nome);
  return possiveis.find((nome) => abertos.includes(nome)) ?? possiveis[0] ?? null;
}

export const ehLimiteDoPlano = (status: number, codigo: unknown) =>
  status === 402 || codigo === 'LIMITE_PLANO' || codigo === 'XGESTAO_COTA';
