import type { ObraStatus } from '@features/shared/types';
import type { HealthStatus } from '@features/shared/health';

/**
 * Dados mínimos para renderizar um card de obra.
 * Shared entre empreiteiro (`MinhaObraCard`) e contratante (`ObraContratanteCard`).
 */
export interface ObraCardProps {
  obraId: string;
  titulo: string;
  endereco: string;
  imagemUrl: string;
  /** XG58 — xgestão: capa sempre colorida (no celular não existe "passar o mouse"). Marketplace segue em cinza. */
  capaColorida?: boolean;
  /** XG58 — o que mostrar quando a obra ainda não tem capa. */
  semCapa?: React.ReactNode;
  status: ObraStatus;
  progresso: number;
  orcamento: number;
  /** Formatação opcional; o padrão existente permanece para os demais produtos. */
  formatarOrcamento?: (valor: number) => string;
  dataInicio: string;
  dataPrevisaoFim: string;
  tipo: string;
  /** A "outra parte" do contrato (contratante, na visão empreiteiro; e vice-versa). */
  parteContraria?: {
    nome: string;
    iniciais: string;
    cor: string;
  };
  parteContrariaRole?: 'Contratante' | 'Empreiteiro';
  /** Prefixo da URL de detalhe (ex: `/contratante/minhas-obras` ou `/empreiteiro/minhas-obras`). */
  basePath: string;
  /** Como exibir as datas no rodapé. */
  dateMode: 'range' | 'end-only';
  /** Quando informado e > 0, exibe um badge "N candidaturas" no canto superior direito. */
  candidaturas?: number;
  /** Visibilidade no marketplace (rascunho/publicada/pausada/arquivada). Quando informado, renderiza badge. */
  visibilidade?: 'rascunho' | 'publicada' | 'pausada' | 'arquivada';
  /** Status da moderação admin (Task #86). Quando obra está publicada+pendente/rejeitada, renderiza badge extra com o estado de revisão (e tooltip com motivo, no caso de rejeição). */
  statusModeracao?: 'pendente' | 'aprovada' | 'rejeitada' | null;
  /** Motivo da rejeição, usado como tooltip no badge "Rejeitada". */
  motivoModeracao?: string | null;
  /** Saúde real da obra (J17). Quando informada, renderiza o HealthBadge.
   *  Vem do mapa `useObrasHealthMap` carregado pela grid. Ausente → sem badge. */
  healthStatus?: HealthStatus;
  /**
   * XG29 — substitui a barra de progresso por outro conteúdo.
   *
   * Existe porque o percentual de execução saiu das telas do xgestão (o dono da
   * obra não o controla: *"independente da informação que você coloque lá, ele
   * não tá modificando essa porcentagem"*), mas continua válido no marketplace
   * e no contratante, onde é a soma das medições aprovadas e tem peso
   * contratual.
   *
   * É um **slot**, e não uma flag `isObraPropria`, para este componente
   * compartilhado não precisar saber que o xgestão existe: quem conhece o
   * produto é o card que o envolve. Ausente → a barra de progresso de sempre.
   */
  indicadores?: React.ReactNode;
  /**
   * Classes do selo de status por status. Ausente → `STATUS_BADGE_CLASSES`
   * (marketplace). O xgestão passa a versão com contraste AA.
   */
  badgeClasses?: Record<string, string>;
}
