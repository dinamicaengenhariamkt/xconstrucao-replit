'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { RiCheckLine, RiErrorWarningLine, RiVipCrownLine } from 'react-icons/ri';
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@shared/components/ui/card';
import { Skeleton } from '@shared/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Textarea } from '@shared/components/ui/textarea';
import {
  MOTIVO_CANCELAMENTO_TEXTO_MAX,
  MOTIVOS_CANCELAMENTO,
  ROTULO_MOTIVO_CANCELAMENTO,
  type MotivoCancelamento,
} from '@features/xgestao/lib/motivo-cancelamento';
import { cn } from '@shared/lib/utils';
import { AvisoAmbienteTeste } from '@features/shared/components/AvisoAmbienteTeste';
import { useToast } from '@shared/hooks/use-toast';
import {
  useCancelarAssinatura,
  useCheckout,
  useConfirmarTroca,
  usePreviaTroca,
  useRegularizarPagamento,
  type PreviaTroca,
  type TrocaError,
  usePerfilPlano,
  usePlanos,
  type CheckoutError,
  type PlanoApi,
} from '@features/planos/ui/use-planos';
import { getPlanCatalog, type PlanoTier } from '@shared/lib/plans-catalog';

const ORDER: PlanoTier[] = ['basic', 'basic_plus', 'premium'];

function money(value: string) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function reais(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 }).format(value);
}

function novaChave() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function alternar(lista: string[], id: string, marcado: boolean, limite: number) {
  if (!marcado) return lista.filter((item) => item !== id);
  if (lista.includes(id) || lista.length >= limite) return lista;
  return [...lista, id];
}

function dataCurta(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function PlanCard({
  plano,
  currentTier,
  onChoose,
  pending,
  canChoosePaid,
  emTeste,
  somenteLeitura,
  cancelamentoAgendado,
  modoTroca,
  tierAgendado,
  ciclo,
  reativar = false,
}: {
  plano: PlanoApi;
  currentTier: PlanoTier;
  onChoose: (plano: PlanoApi) => void;
  pending: boolean;
  canChoosePaid: boolean;
  /** XG35 — no teste grátis o plano testado continua assinável. */
  emTeste: boolean;
  somenteLeitura: boolean;
  /** XG43 — cancelada e ainda no período pago: pode assinar de novo, inclusive o mesmo plano. */
  cancelamentoAgendado: boolean;
  /** XG48 — assinatura paga: o botão muda de plano sem checkout. */
  modoTroca: boolean;
  /** XG48 — tier da descida agendada, se houver. */
  tierAgendado: string | null;
  /** XG50 — ciclo escolhido na chave (anual só quando ligado). */
  ciclo: 'mensal' | 'anual';
  /** 30/12/2026 — cancelado no período pago: o plano atual vira "Reativar". */
  reativar?: boolean;
}) {
  const isCurrent = plano.tier === currentTier && !emTeste && !somenteLeitura && !cancelamentoAgendado;
  // 30/12/2026 — destaque do plano em uso (também quando cancelado e ainda valendo).
  const seuPlano = plano.tier === currentTier && !emTeste && !somenteLeitura;
  const isAgendado = modoTroca && plano.tier === tierAgendado;
  const isFeatured = plano.tier === 'basic_plus';
  const blockedByDocument = !canChoosePaid;

  return (
    <article
      className={[
        'relative flex min-w-0 flex-col rounded-2xl border p-5 shadow-sm',
        // PRD 55 — no escuro o destaque usa o cinza da marca (#333), não o branco chapado.
        isFeatured ? 'border-primary bg-primary text-primary-foreground shadow-md dark:border-white/30 dark:[--primary:0_0%_20%] dark:[--primary-foreground:180_6%_96%]' : 'border-border bg-card',
        seuPlano ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-background' : '',
      ].join(' ')}
      data-seu-plano={seuPlano ? 'true' : undefined}
      data-testid={`xgestao-plano-${plano.tier}`}
    >
      {isFeatured && (
        <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 bg-amber-400 text-amber-950 hover:bg-amber-400">
          Mais escolhido
        </Badge>
      )}
      <div className="mb-5">
        <p className={isFeatured ? 'text-xs font-semibold text-primary-foreground/80' : 'text-xs font-semibold text-muted-foreground'}>
          xgestão
        </p>
        <h3 className="mt-1 flex flex-wrap items-center gap-2 text-xl font-bold">
          {plano.nome}
          {seuPlano && (
            <Badge className="bg-emerald-600 text-white hover:bg-emerald-600" data-testid={`xgestao-seu-plano-${plano.tier}`}>
              <RiCheckLine className="mr-1 size-3.5" />Seu plano
            </Badge>
          )}
        </h3>
        <div className="mt-3 flex items-baseline gap-1">
          <span className="text-2xl font-extrabold" data-testid={`xgestao-preco-${plano.tier}`}>
            {money(ciclo === 'anual' && plano.valorAnual ? plano.valorAnual : plano.valorMensal)}
          </span>
          <span className={isFeatured ? 'text-xs text-primary-foreground/75' : 'text-xs text-muted-foreground'}>{ciclo === 'anual' ? '/ano' : '/mês'}</span>
        </div>
      </div>

      <ul className="mb-6 flex flex-1 flex-col gap-2.5">
        {plano.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2 text-sm">
            <RiCheckLine className="mt-0.5 size-4 shrink-0" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      <Button
        type="button"
        variant={isFeatured ? 'secondary' : 'outline'}
        className={isFeatured ? 'text-primary dark:bg-[#F4F5F5] dark:text-[#1C1F22] dark:hover:bg-[#F4F5F5]/90' : ''}
        disabled={isCurrent || isAgendado || pending || blockedByDocument}
        onClick={() => onChoose(plano)}
        data-testid={`xgestao-assinar-${plano.tier}`}
      >
        {isCurrent
          ? 'Plano atual'
          : reativar
            ? 'Reativar este plano'
          : isAgendado
            ? 'Mudança agendada'
            : pending
              ? 'Processando…'
              : blockedByDocument
                ? 'Informe o CPF ou CNPJ'
                : modoTroca
                  ? 'Mudar para este plano'
                  : 'Escolher plano'}
      </Button>
    </article>
  );
}

export function XGestaoPlanosSection() {
  const router = useRouter();
  const { toast } = useToast();
  const { data: planos, isLoading: loadingPlanos, isError: planosError } = usePlanos('xgestao');
  const { data: perfil, isLoading: loadingPerfil, isError: perfilError } = usePerfilPlano('xgestao');
  const checkout = useCheckout('xgestao');
  const cancelar = useCancelarAssinatura('xgestao');
  const [activeRequest, setActiveRequest] = useState<string | null>(null);
  // XG50 — anual preparado e desligado: a chave só aparece quando o dono ligar
  // (`platform_settings.xgestao.anualAtivo`) e algum plano tiver preço anual.
  const [cicloEscolhido, setCicloEscolhido] = useState<'mensal' | 'anual'>('mensal');
  const [confirmarCancelamento, setConfirmarCancelamento] = useState(false);
  // CRM-03 — motivo opcional do cancelamento.
  const [motivoCancelamento, setMotivoCancelamento] = useState<MotivoCancelamento | null>(null);
  const [motivoTexto, setMotivoTexto] = useState('');
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);
  // 30/12/2026 — cancelado no período pago e escolheu outro plano: explica e reativa.
  const [reativarPara, setReativarPara] = useState<PlanoApi | null>(null);
  const currentTier = perfil?.plano ?? 'free';
  const emTeste = perfil?.teste?.emTeste === true;
  const cancelamentoAgendado = perfil?.cancelamentoAgendado === true;
  // XG43 — assinatura paga e vigente, ainda não cancelada: pode cancelar.
  // Regra de 10/11/2026: no mês bônus sem 1º pagamento o acesso não vai até a 1ª cobrança.
  const acessoSeCancelar = perfil?.acessoSeCancelar ?? perfil?.renovaEm ?? null;
  const bonusSemPagamento = Boolean(
    perfil?.acessoSeCancelar && perfil.renovaEm && perfil.acessoSeCancelar !== perfil.renovaEm,
  );
  // 10/12/2026 — em atraso também cancela, inclusive com a conta já somente leitura.
  const emAtraso = perfil?.emAtraso ?? null;
  const podeCancelar = Boolean(perfil && !emTeste && !cancelamentoAgendado && (emAtraso || (!perfil.somenteLeitura && perfil.plano !== 'free')));
  // 30/12/2026 — o período que ainda vale foi pago (não é teste nem mês bônus).
  const periodoPago = Boolean(perfil?.cobranca && !perfil.cobranca.primeiraCobranca);
  const planoAtual = planos?.find((p) => p.tier === currentTier) ?? null;
  const regularizar = useRegularizarPagamento();
  // XG48 — com assinatura paga vigente, trocar de plano não passa pelo checkout.
  const modoTroca = Boolean(perfil?.assinaturaPaga && !emTeste && !perfil?.somenteLeitura && !cancelamentoAgendado);
  const trocaAgendada = perfil?.trocaAgendada ?? null;
  // Troca de plano segue o ciclo da assinatura atual; a chave é só para assinar.
  const mostrarAnual = Boolean(perfil?.anualDisponivel && !modoTroca && planos?.some((p) => p.valorAnual && Number(p.valorAnual) > 0));
  const cicloCards: 'mensal' | 'anual' = modoTroca && perfil?.cobranca?.ciclo === 'anual'
    ? 'anual'
    : mostrarAnual ? cicloEscolhido : 'mensal';
  const cobranca = perfil?.cobranca ?? null;
  const previaTroca = usePreviaTroca();
  const confirmarTroca = useConfirmarTroca();
  const [troca, setTroca] = useState<{ previa: PreviaTroca; chave: string; planoId: string } | null>(null);
  const [obrasMantidas, setObrasMantidas] = useState<string[]>([]);
  const [membrosMantidos, setMembrosMantidos] = useState<string[]>([]);
  const [ciente, setCiente] = useState(false);

  function erroTroca(error: TrocaError) {
    if (error.code === 'SESSION_EXPIRED') {
      window.location.assign(`/login?perfil=xgestao&next=${encodeURIComponent('/xgestao/configuracoes?tab=plano')}&reason=session_expired`);
      return;
    }
    toast({ title: 'Não foi possível mudar de plano', description: error.message, variant: 'destructive' });
  }

  function abrirTroca(plano: PlanoApi) {
    setActiveRequest(plano.id);
    previaTroca.mutate({ planoId: plano.id }, {
      onSuccess: (previa) => {
        setObrasMantidas([]);
        setMembrosMantidos([]);
        setCiente(false);
        setTroca({ previa, chave: novaChave(), planoId: plano.id });
      },
      onError: erroTroca,
      onSettled: () => setActiveRequest(null),
    });
  }

  function confirmar() {
    if (!troca) return;
    const ex = troca.previa.excedentes;
    confirmarTroca.mutate({
      planoId: troca.planoId,
      chave: troca.chave,
      ...(ex?.obras.precisaEscolher ? { obras: obrasMantidas } : {}),
      ...(ex?.membros.precisaEscolher ? { membros: membrosMantidos } : {}),
      ...(ex ? { ciente } : {}),
    }, {
      onSuccess: (data) => {
        const previa = troca.previa;
        setTroca(null);
        toast({
          title: previa.tipo === 'desfazer' ? 'Mudança desfeita' : data.status === 'agendada' ? 'Mudança agendada' : 'Plano alterado',
          description: previa.tipo === 'desfazer'
            ? `Você continua no plano ${previa.planoAtual.nome}.`
            : data.status === 'agendada'
              ? `O plano ${previa.planoNovo.nome} começa em ${dataCurta(previa.efetivaEm)}.`
              : `O plano ${previa.planoNovo.nome} já está valendo.`,
        });
      },
      onError: erroTroca,
    });
  }

  function cicloDoCheckout(plano: PlanoApi): 'mensal' | 'anual' {
    return mostrarAnual && cicloEscolhido === 'anual' && plano.valorAnual && Number(plano.valorAnual) > 0 ? 'anual' : 'mensal';
  }

  function choosePlan(plano: PlanoApi) {
    if (checkout.isPending || (plano.tier === currentTier && !emTeste && !perfil?.somenteLeitura && !cancelamentoAgendado)) return;
    if (modoTroca) {
      if (!previaTroca.isPending && !confirmarTroca.isPending) abrirTroca(plano);
      return;
    }
    if (cancelamentoAgendado && periodoPago && plano.tier !== currentTier) {
      setReativarPara(plano);
      return;
    }
    if (plano.tier !== 'free' && perfil?.hasCpfCnpj !== true) {
      toast({
        title: 'CPF ou CNPJ necessário',
        description: 'Informe o CPF ou CNPJ nos dados da empresa antes de assinar um plano pago.',
        variant: 'destructive',
      });
      router.push('/xgestao/configuracoes?tab=empresa');
      return;
    }

    iniciarCheckout(plano, cicloDoCheckout(plano));
  }

  /** Em atraso: paga a fatura vencida ou, sem ela, assina o mesmo plano de novo. */
  function regularizarPagamento() {
    if (regularizar.isPending || checkout.isPending) return;
    regularizar.mutate(undefined, {
      onSuccess: (data) => {
        if (data.acao === 'fatura') {
          window.location.assign(data.url);
          return;
        }
        if (data.acao === 'assinar') {
          const plano = planos?.find((item) => item.id === data.planoId);
          if (plano && perfil?.hasCpfCnpj) {
            iniciarCheckout(plano, data.ciclo);
            return;
          }
          if (plano) {
            router.push('/xgestao/configuracoes?tab=empresa');
            return;
          }
          toast({ variant: 'info', title: 'Escolha um plano', description: 'O plano que você tinha não é mais vendido. Escolha um dos planos abaixo para continuar.' });
          return;
        }
        toast(data.acao === 'processando'
          ? { title: 'Pagamento recebido', description: 'A confirmação está a caminho. A conta é liberada sozinha em instantes.' }
          : { title: 'Tudo certo com o pagamento', description: 'Não há nada em aberto na sua assinatura.' });
      },
      onError: (error) => {
        if (error.code === 'SESSION_EXPIRED') {
          erroTroca(error);
          return;
        }
        toast({ title: 'Não foi possível abrir o pagamento', description: error.message, variant: 'destructive' });
      },
    });
  }

  function iniciarCheckout(plano: PlanoApi, ciclo: 'mensal' | 'anual') {
    setActiveRequest(plano.id);
    checkout.mutate(
      { planoId: plano.id, ciclo },
      {
        // XG16 — só anuncia ativação quando ela de fato ocorreu. Com o gateway
        // Asaas o retorno é `kind: 'redirect'`: o usuário é levado ao checkout
        // e ainda não pagou — a ativação só acontece no webhook. O toast antigo
        // era incondicional e dizia "está ativo" a caminho da tela de pagamento.
        // Mesmo guard já usado no marketplace (app/empreiteiro/planos/page.tsx).
        onSuccess: (data) => {
          if (data.kind !== 'activated') return;
          toast({
            title: 'Plano ativado',
            description: data.primeiraCobrancaEm
              ? `${plano.nome} está ativo para sua conta xgestão. A 1ª cobrança será em ${dataCurta(data.primeiraCobrancaEm)}.`
              : `${plano.nome} está ativo para sua conta xgestão.`,
          });
        },
        onError: (error: CheckoutError) => {
          if (error.code === 'SESSION_EXPIRED') {
            window.location.assign(
              `/login?perfil=xgestao&next=${encodeURIComponent('/xgestao/configuracoes?tab=plano')}&reason=session_expired`,
            );
            return;
          }
          if (error.code === 'PERFIL_INCOMPLETO') {
            toast({
              title: 'CPF ou CNPJ necessário',
              description: 'Informe o CPF ou CNPJ nos dados da empresa em Configurações antes de assinar.',
              variant: 'destructive',
            });
            router.push('/xgestao/configuracoes?tab=empresa');
            return;
          }
          toast({
            title: 'Não foi possível iniciar o pagamento',
            description: error.message || 'Tente novamente em instantes.',
            variant: 'destructive',
          });
        },
        onSettled: () => setActiveRequest(null),
      },
    );
  }

  if (loadingPlanos || loadingPerfil) {
    return (
      <Card data-testid="xgestao-planos-loading">
        <CardHeader><Skeleton className="h-7 w-44" /></CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-3">
          {[0, 1, 2].map((item) => <Skeleton key={item} className="h-80 rounded-2xl" />)}
        </CardContent>
      </Card>
    );
  }

  if (planosError || perfilError || !perfil) {
    return (
      <Card data-testid="xgestao-planos-error">
        <CardHeader><CardTitle>Plano e uso</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Não foi possível carregar os planos agora. Tente novamente em instantes.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6" data-testid="xgestao-planos-section">
      {emAtraso && (
        <section
          className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          data-testid="xgestao-em-atraso"
        >
          <div className="flex min-w-0 gap-3">
            <RiErrorWarningLine className="mt-0.5 size-5 shrink-0" />
            <div className="min-w-0 space-y-1">
              <p className="font-semibold">Pagamento do plano {emAtraso.planoNome} não confirmado</p>
              <p>
                {emAtraso.bloqueada
                  ? 'A conta está somente para leitura e nada foi apagado. Para voltar a criar e editar, assine de novo: a cobrança conta a partir de hoje, sem pagar os dias parados.'
                  : `Você usa tudo normalmente${emAtraso.ate ? ` até ${dataCurta(emAtraso.ate)}` : ''}. Depois, criar e editar ficam desativados até o pagamento. Dá para pagar com outro cartão, e a conta é liberada sozinha.`}
              </p>
            </div>
          </div>
          <Button
            className="w-full shrink-0 sm:w-auto"
            disabled={regularizar.isPending || checkout.isPending}
            onClick={regularizarPagamento}
            data-testid="button-regularizar-pagamento"
          >
            {regularizar.isPending || checkout.isPending ? 'Abrindo…' : emAtraso.bloqueada ? 'Voltar a usar' : 'Pagar agora'}
          </Button>
        </section>
      )}
      {/* A faixa já existia nas telas de pagamento do marketplace e faltava
          justamente aqui, onde o empreiteiro xgestão troca de plano. */}
      <AvisoAmbienteTeste detalhe="Seu plano é ativado normalmente para você testar os recursos." />
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-primary/5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle>Plano e uso</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">Acompanhe seus limites e escolha o plano ideal para sua operação.</p>
            </div>
            <Badge
              variant="secondary"
              className={cn('gap-1.5 px-3 py-1', emTeste && 'bg-sky-100 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200')}
              data-testid="xgestao-plano-selo"
            >
              <RiVipCrownLine className="size-4" />
              {perfil.catalogo.nome}{emTeste ? ' · teste grátis' : ''}
            </Badge>
          </div>
          {/* 30/12/2026 — situação do plano em três blocos: plano, situação e cobrança. */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="xgestao-plano-situacao">
            <div className="rounded-xl border bg-background/80 p-3">
              <p className="text-xs text-muted-foreground">Plano</p>
              <p className="mt-0.5 font-semibold">{perfil.catalogo.nome}</p>
              <p className="text-xs text-muted-foreground">
                {emTeste ? 'Período de teste grátis' : emAtraso ? 'Pagamento pendente' : cancelamentoAgendado ? 'Cancelado, em uso até o fim do período' : perfil.assinaturaPaga ? 'Assinatura ativa' : 'Sem assinatura'}
              </p>
            </div>
            <div className="rounded-xl border bg-background/80 p-3">
              <p className="text-xs text-muted-foreground">Situação</p>
              {emTeste && perfil.teste?.fimTeste ? (
                <>
                  <p className="mt-0.5 font-semibold" data-testid="xgestao-plano-fim-teste">
                    Teste grátis até {dataCurta(perfil.teste.fimTeste)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {perfil.teste.diasRestantes != null ? `${perfil.teste.diasRestantes === 1 ? 'Falta 1 dia' : `Faltam ${perfil.teste.diasRestantes} dias`}. ` : ''}
                    Sem assinar, 24 horas depois a conta fica somente para leitura, com tudo guardado.
                  </p>
                </>
              ) : cancelamentoAgendado && perfil.renovaEm ? (
                <>
                  <p className="mt-0.5 font-semibold">Acesso até {dataCurta(perfil.renovaEm)}</p>
                  <p className="text-xs text-muted-foreground" data-testid="xgestao-plano-cancelamento-agendado">
                    Assinatura cancelada. A renovação não será cobrada, e o plano {perfil.catalogo.nome} continua ativo até {dataCurta(perfil.renovaEm)}. Depois, a conta fica somente para leitura, com os dados preservados.
                  </p>
                </>
              ) : emAtraso ? (
                <>
                  <p className="mt-0.5 font-semibold text-amber-700 dark:text-amber-300">Pagamento não confirmado</p>
                  <p className="text-xs text-muted-foreground">Veja o aviso acima para regularizar.</p>
                </>
              ) : perfil.assinaturaPaga ? (
                <>
                  {cobranca?.primeiraCobranca ? (
                    <>
                      <p className="mt-0.5 font-semibold" data-testid="xgestao-plano-aguardando-1a">Ativo, aguardando a 1ª cobrança</p>
                      <p className="text-xs text-muted-foreground">O cartão está cadastrado e será cobrado na data ao lado.</p>
                    </>
                  ) : (
                    <>
                      <p className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-300" data-testid="xgestao-plano-pago">Pago e ativo</p>
                      <p className="text-xs text-muted-foreground">Renova automaticamente todo {cobranca?.ciclo === 'anual' ? 'ano' : 'mês'} no cartão.</p>
                    </>
                  )}
                </>
              ) : (
                <p className="mt-0.5 font-semibold">Escolha um plano abaixo</p>
              )}
              {perfil.teste?.testeNegadoPorDocumento && (
                <p className="mt-1 text-xs font-medium" data-testid="xgestao-plano-teste-negado">
                  Esse documento já usou o período de teste. Você pode assinar quando quiser.
                </p>
              )}
            </div>
            <div className="rounded-xl border bg-background/80 p-3">
              <p className="text-xs text-muted-foreground">Cobrança</p>
              {emTeste ? (
                <>
                  <p className="mt-0.5 font-semibold">Nada é cobrado no teste</p>
                  <p className="text-xs text-muted-foreground" data-testid="xgestao-plano-regra-cobranca">
                    Ao assinar, a 1ª mensalidade é cobrada na hora e o teste termina. Depois, renova a cada mês.
                  </p>
                </>
              ) : cobranca?.proximaEm && !cancelamentoAgendado && !emAtraso ? (
                <>
                  <p className="mt-0.5 font-semibold" data-testid="xgestao-plano-cobranca">
                    {cobranca.primeiraCobranca ? '1ª cobrança' : 'Próxima cobrança'} em {dataCurta(cobranca.proximaEm)}: {reais(cobranca.valor + cobranca.diferencaPendente)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {cobranca.diferencaPendente > 0 ? `Inclui ${reais(cobranca.diferencaPendente)} da mudança de plano. ` : ''}
                    Depois, {reais(cobranca.valor)} por {cobranca.ciclo === 'anual' ? 'ano' : 'mês'}.
                  </p>
                </>
              ) : (
                <p className="mt-0.5 font-semibold">{cancelamentoAgendado ? 'Nenhuma nova cobrança' : 'Sem cobrança agendada'}</p>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {perfil.uso.map((item) => (
              <div key={item.key} className="rounded-xl border border-gray-100 bg-gray-50 p-4 dark:border-border dark:bg-muted">
                <p className="text-xs text-muted-foreground">{item.label}</p>
                <p className="mt-1 text-xl font-bold">
                  {item.current}{' '}
                  <span className="text-sm font-normal text-muted-foreground">de {item.max < 0 ? 'ilimitado' : item.max}</span>
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {!perfil.hasCpfCnpj && (
        <div className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <RiErrorWarningLine className="mt-0.5 size-5 shrink-0" />
          <p>
            Informe o CPF ou CNPJ em{' '}
            <Link href="/xgestao/configuracoes?tab=empresa" className="font-semibold underline underline-offset-2">
              Minha Empresa
            </Link>{' '}
            para assinar um plano pago.
          </p>
        </div>
      )}

      {trocaAgendada && (
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          data-testid="xgestao-troca-agendada"
        >
          <p>
            Mudança agendada: em {dataCurta(trocaAgendada.efetivaEm)} seu plano passa a ser {trocaAgendada.nomePara}{' '}
            ({reais(trocaAgendada.valorPara)} por mês). Até lá, tudo continua como está no plano {perfil.catalogo.nome}.
          </p>
          <Button
            variant="outline"
            disabled={previaTroca.isPending || confirmarTroca.isPending}
            onClick={() => {
              const atual = planos?.find((item) => item.tier === currentTier);
              if (atual) abrirTroca(atual);
            }}
            data-testid="button-desfazer-troca"
          >
            Desfazer mudança
          </Button>
        </section>
      )}

      <section>
        <div className="mb-6">
          <h2 className="text-xl font-bold">Compare os planos</h2>
          <p className="mt-1 text-sm text-muted-foreground">Você pode alterar seu plano a qualquer momento.</p>
          {mostrarAnual && (
            <div className="mt-3 inline-flex rounded-lg border p-1 text-sm" role="group" aria-label="Ciclo de cobrança" data-testid="xgestao-ciclo">
              {(['mensal', 'anual'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={cicloEscolhido === c}
                  className={cn('rounded-md px-3 py-1 font-medium', cicloEscolhido === c ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
                  onClick={() => setCicloEscolhido(c)}
                  data-testid={`xgestao-ciclo-${c}`}
                >
                  {c === 'mensal' ? 'Mensal' : 'Anual'}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          {ORDER.map((tier) => {
            const plano = planos?.find((item) => item.tier === tier);
            return plano ? (
              <PlanCard
                key={plano.id}
                plano={plano}
                currentTier={currentTier}
                onChoose={choosePlan}
                pending={(checkout.isPending || previaTroca.isPending) && activeRequest === plano.id}
                canChoosePaid={perfil.hasCpfCnpj}
                emTeste={emTeste}
                somenteLeitura={perfil.somenteLeitura === true}
                cancelamentoAgendado={cancelamentoAgendado}
                modoTroca={modoTroca}
                tierAgendado={trocaAgendada?.tierPara ?? null}
                ciclo={cicloCards}
                reativar={cancelamentoAgendado && periodoPago && plano.tier === currentTier}
              />
            ) : null;
          })}
        </div>
      </section>

      {podeCancelar && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm" data-testid="xgestao-cancelar-assinatura">
          <p className="text-muted-foreground">
            {emAtraso
              ? 'Não quer continuar? Ao cancelar, a cobrança em aberto é descartada e a conta fica somente para leitura. Nada é apagado.'
              : bonusSemPagamento
              ? `Ao cancelar antes do 1º pagamento, o mês grátis do teste deixa de valer: você continua usando o plano até ${dataCurta(acessoSeCancelar!)}.`
              : <>Ao cancelar, as próximas cobranças param e você continua usando o plano até o fim do período já pago
                {acessoSeCancelar ? ` (${dataCurta(acessoSeCancelar)})` : ''}.</>}
          </p>
          <Button
            variant="outline"
            className="border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
            onClick={() => { setErroMotivo(null); setConfirmarCancelamento(true); }}
            data-testid="button-cancelar-assinatura"
          >
            Cancelar assinatura
          </Button>
        </section>
      )}

      <DialogoTroca
        troca={troca?.previa ?? null}
        onClose={() => { if (!confirmarTroca.isPending) setTroca(null); }}
        obrasMantidas={obrasMantidas}
        setObrasMantidas={setObrasMantidas}
        membrosMantidos={membrosMantidos}
        setMembrosMantidos={setMembrosMantidos}
        ciente={ciente}
        setCiente={setCiente}
        pendente={confirmarTroca.isPending}
        onConfirmar={confirmar}
        nomeAgendado={trocaAgendada?.nomePara ?? null}
      />

      <AlertDialog open={reativarPara !== null} onOpenChange={(aberto) => { if (!aberto) setReativarPara(null); }}>
        <AlertDialogContent data-testid="dialog-reativar-para-trocar">
          <AlertDialogHeader>
            <AlertDialogTitle>Mudar para o {reativarPara?.nome}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Sua assinatura do {perfil.catalogo.nome} está cancelada e vale até {perfil.renovaEm ? dataCurta(perfil.renovaEm) : 'o fim do período pago'}.
                  Para mudar de plano, reative primeiro o {perfil.catalogo.nome}: <strong>nada é cobrado agora</strong>, e a cobrança volta na data de renovação.
                </p>
                <p>Depois de reativar, use &quot;Mudar para este plano&quot;:</p>
                <ul className="list-disc space-y-1 pl-5">
                  <li><strong>Plano maior:</strong> você paga só a diferença dos dias que faltam, e ele vale na hora.</li>
                  <li><strong>Plano menor:</strong> o {perfil.catalogo.nome} continua até a renovação; depois, passa a valer o plano menor, pelo valor dele.</li>
                </ul>
                {reativarPara && planoAtual && Number(reativarPara.valorMensal) < Number(planoAtual.valorMensal) && (() => {
                  const limitesNovos = getPlanCatalog('xgestao', reativarPara.tier as PlanoTier).limites;
                  const perdas = perfil.uso.filter((item) => item.max >= 0 && (limitesNovos[item.key] ?? item.max) < item.max);
                  return perdas.length > 0 ? (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200" data-testid="reativar-perdas">
                      <p className="font-semibold">No {reativarPara.nome}, você terá menos:</p>
                      <ul className="mt-1 list-disc pl-5">
                        {perdas.map((item) => (
                          <li key={item.key}>{item.label}: {limitesNovos[item.key]} (hoje {item.max})</li>
                        ))}
                      </ul>
                    </div>
                  ) : null;
                })()}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Agora não</AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-reativar-para-trocar"
              disabled={checkout.isPending || !planoAtual}
              onClick={(event) => {
                event.preventDefault();
                const atualPlano = planoAtual;
                setReativarPara(null);
                if (atualPlano) iniciarCheckout(atualPlano, cobranca?.ciclo ?? 'mensal');
              }}
            >
              Reativar o {perfil.catalogo.nome}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmarCancelamento} onOpenChange={setConfirmarCancelamento}>
        <AlertDialogContent data-testid="dialog-cancelar-assinatura">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar a assinatura?</AlertDialogTitle>
            <AlertDialogDescription>
              {emAtraso ? (
                <>
                  A cobrança em aberto é descartada e nenhuma outra será feita.{' '}
                  {emAtraso.bloqueada ? 'A conta continua' : 'A conta passa agora a ficar'} somente para leitura, e nada é
                  apagado. Você pode assinar de novo quando quiser.
                </>
              ) : (<>
              {bonusSemPagamento
                ? 'O mês grátis de quem assina no teste só vale com o 1º pagamento, uma vez por conta. Cancelando agora, nenhuma cobrança será feita e o mês grátis deixa de valer.'
                : `A renovação${acessoSeCancelar ? ` de ${dataCurta(acessoSeCancelar)}` : ''} não será cobrada.`}{' '}
              O plano {perfil.catalogo.nome} continua ativo, com tudo liberado,
              {acessoSeCancelar ? ` até ${dataCurta(acessoSeCancelar)}` : ' até o fim do período pago'}; depois, a conta fica
              somente para leitura e nada é apagado.
              {bonusSemPagamento
                ? ' Você pode assinar de novo quando quiser, sem um novo mês grátis.'
                : ` Mudou de ideia? Até ${acessoSeCancelar ? dataCurta(acessoSeCancelar) : 'lá'} você pode reativar este plano, sem cobrança agora, ou mudar para outro.`}
              </>)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* CRM-03 — opcional: ajuda a entender por que as pessoas saem. */}
          <div className="space-y-2" data-testid="cancelar-motivo">
            <p className="text-sm font-medium">Por que você está cancelando?</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Motivo do cancelamento">
              {MOTIVOS_CANCELAMENTO.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={motivoCancelamento === m}
                  disabled={cancelar.isPending}
                  onClick={() => { setMotivoCancelamento(motivoCancelamento === m ? null : m); setErroMotivo(null); }}
                  data-testid={`cancelar-motivo-${m}`}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors pointer-coarse:py-2.5',
                    motivoCancelamento === m
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-gray-200 text-gray-600 hover:border-primary/40 hover:text-primary dark:border-border dark:text-slate-300',
                  )}
                >
                  {ROTULO_MOTIVO_CANCELAMENTO[m]}
                </button>
              ))}
            </div>
            <Textarea
              value={motivoTexto}
              onChange={(e) => { setMotivoTexto(e.target.value.slice(0, MOTIVO_CANCELAMENTO_TEXTO_MAX)); setErroMotivo(null); }}
              maxLength={MOTIVO_CANCELAMENTO_TEXTO_MAX}
              placeholder={motivoCancelamento === 'outro' ? 'Conte o motivo (obrigatório)' : 'Se quiser, conte um pouco mais (opcional)'}
              aria-invalid={erroMotivo ? true : undefined}
              aria-label="Comentário sobre o cancelamento"
              disabled={cancelar.isPending}
              rows={3}
              data-testid="cancelar-motivo-texto"
            />
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert" data-testid="cancelar-motivo-erro">{erroMotivo ?? ''}</p>
              <p className="shrink-0 text-xs text-muted-foreground">{motivoTexto.length}/{MOTIVO_CANCELAMENTO_TEXTO_MAX}</p>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelar.isPending}>Manter assinatura</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancelar.isPending}
              className="bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600"
              data-testid="button-confirmar-cancelamento"
              onClick={(event) => {
                event.preventDefault();
                // 30/12/2026 — motivo obrigatório; em "Outro", o texto também.
                if (!motivoCancelamento) { setErroMotivo('Escolha um motivo para continuar.'); return; }
                if (motivoCancelamento === 'outro' && motivoTexto.trim().length < 3) {
                  setErroMotivo('Conte em poucas palavras o motivo do cancelamento.'); return;
                }
                cancelar.mutate({ motivo: motivoCancelamento, motivoTexto: motivoTexto.trim() || null }, {
                  onSuccess: (data) => {
                    setConfirmarCancelamento(false);
                    toast({
                      title: 'Assinatura cancelada',
                      description: data.acessoAte
                        ? `A renovação não será cobrada. O plano ${perfil.catalogo.nome} continua ativo até ${dataCurta(data.acessoAte)}.`
                        : 'Nenhuma nova cobrança será feita. A conta está somente para leitura, com tudo guardado.',
                    });
                  },
                  onError: (erro) => {
                    toast({
                      title: 'Não foi possível cancelar agora',
                      description: erro.cause === 'servidor' ? erro.message : 'Tente novamente em instantes.',
                      variant: 'destructive',
                    });
                  },
                });
              }}
            >
              {cancelar.isPending ? 'Cancelando…' : 'Cancelar assinatura'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
/** XG48 — diálogo único da troca: resumo da subida, ou aviso e escolha da descida. */
function DialogoTroca({
  troca,
  onClose,
  obrasMantidas,
  setObrasMantidas,
  membrosMantidos,
  setMembrosMantidos,
  ciente,
  setCiente,
  pendente,
  onConfirmar,
  nomeAgendado,
}: {
  troca: PreviaTroca | null;
  onClose: () => void;
  obrasMantidas: string[];
  setObrasMantidas: (lista: string[]) => void;
  membrosMantidos: string[];
  setMembrosMantidos: (lista: string[]) => void;
  ciente: boolean;
  setCiente: (valor: boolean) => void;
  pendente: boolean;
  onConfirmar: () => void;
  nomeAgendado: string | null;
}) {
  const ex = troca?.excedentes ?? null;
  const descendo = troca?.tipo === 'descer';
  const dataEfetiva = troca ? (troca.acao === 'descer_imediata' ? 'hoje' : dataCurta(troca.efetivaEm)) : '';
  const precisaCiencia = Boolean(ex && (ex.obras.precisaEscolher || ex.membros.precisaEscolher || ex.links.pausados > 0 || ex.perdeValoresPublicos));
  const escolhaCompleta = !ex || (
    (!ex.obras.precisaEscolher || obrasMantidas.length === ex.obras.limite)
    && (!ex.membros.precisaEscolher || membrosMantidos.length === ex.membros.limite)
  );
  const podeConfirmar = Boolean(troca) && !pendente && escolhaCompleta && (!precisaCiencia || ciente);
  const extra = troca ? Math.max(0, Math.round((troca.valorProximaFatura - troca.valorDepois) * 100) / 100) : 0;

  return (
    <AlertDialog open={troca !== null} onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto" data-testid="dialog-troca-plano">
        {troca && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {troca.tipo === 'desfazer' ? `Manter o plano ${troca.planoAtual.nome}?` : `Mudar para o plano ${troca.planoNovo.nome}?`}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3 text-sm text-muted-foreground" data-testid="troca-resumo">
                  {troca.tipo === 'desfazer' && (
                    <p>
                      A mudança para {nomeAgendado ?? 'o plano menor'} é desfeita, sem cobrança. Tudo continua como está, e a
                      próxima fatura{troca.proximaFaturaEm ? `, em ${dataCurta(troca.proximaFaturaEm)},` : ''} volta a ser de{' '}
                      {reais(troca.valorProximaFatura)}.
                    </p>
                  )}
                  {troca.tipo === 'subir' && (troca.acao === 'subir_sem_proporcional' ? (
                    <p>
                      Hoje: passa a ser {troca.planoNovo.nome}. A 1ª cobrança
                      {troca.proximaFaturaEm ? `, em ${dataCurta(troca.proximaFaturaEm)},` : ''} será de {reais(troca.valorProximaFatura)}.
                      Depois: {reais(troca.valorDepois)} por mês.
                    </p>
                  ) : (
                    <>
                      <p>
                        Hoje: passa a ser {troca.planoNovo.nome}. Próxima fatura
                        {troca.proximaFaturaEm ? ` em ${dataCurta(troca.proximaFaturaEm)}` : ''}: {reais(troca.valorDepois)} +{' '}
                        {reais(extra)} referente a {troca.diasRestantes} {troca.diasRestantes === 1 ? 'dia' : 'dias'} ={' '}
                        {reais(troca.valorProximaFatura)}. Depois: {reais(troca.valorDepois)} por mês.
                      </p>
                      <p>Nada é cobrado agora e o cartão continua o mesmo.</p>
                      {troca.acao === 'desfazer_e_subir' && nomeAgendado && (
                        <p>A mudança para {nomeAgendado} que estava agendada é desfeita.</p>
                      )}
                    </>
                  ))}
                  {descendo && (
                    <p>
                      {troca.acao === 'descer_imediata'
                        ? `O plano ${troca.planoNovo.nome} começa hoje.`
                        : `O plano ${troca.planoAtual.nome} continua valendo até ${dataEfetiva}.`}{' '}
                      A próxima fatura{troca.proximaFaturaEm ? `, em ${dataCurta(troca.proximaFaturaEm)},` : ''} já vem com{' '}
                      {reais(troca.valorProximaFatura)}. Nada é excluído.
                    </p>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>

            {descendo && ex && (
              <div className="space-y-4 text-sm">
                {ex.obras.precisaEscolher && (
                  <fieldset className="space-y-2" data-testid="troca-escolha-obras">
                    <legend className="font-medium">
                      Você tem {ex.obras.emAndamento.length} obras em andamento e o {troca.planoNovo.nome} permite editar{' '}
                      {ex.obras.limite}. As outras ficarão só para visualização a partir de {dataEfetiva}.
                    </legend>
                    <p className="text-xs text-muted-foreground">
                      Escolha {ex.obras.limite === 1 ? 'a obra que continua editável' : `as ${ex.obras.limite} obras que continuam editáveis`} ({obrasMantidas.length} de {ex.obras.limite}).
                    </p>
                    {ex.obras.emAndamento.map((obra) => (
                      <label key={obra.id} className="flex items-center gap-2">
                        <Checkbox
                          checked={obrasMantidas.includes(obra.id)}
                          disabled={!obrasMantidas.includes(obra.id) && obrasMantidas.length >= ex.obras.limite}
                          onCheckedChange={(v) => setObrasMantidas(alternar(obrasMantidas, obra.id, v === true, ex.obras.limite))}
                          data-testid={`troca-obra-${obra.id}`}
                        />
                        <span>{obra.nome}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {ex.membros.precisaEscolher && (
                  <fieldset className="space-y-2" data-testid="troca-escolha-membros">
                    <legend className="font-medium">
                      Sua equipe tem {ex.membros.lista.length} {ex.membros.lista.length === 1 ? 'pessoa' : 'pessoas'} além de você e o{' '}
                      {troca.planoNovo.nome} permite {ex.membros.limite}. As outras ficarão sem acesso (pausadas) a partir de {dataEfetiva}.
                    </legend>
                    <p className="text-xs text-muted-foreground">
                      Escolha quem continua com acesso ({membrosMantidos.length} de {ex.membros.limite}).
                    </p>
                    {ex.membros.lista.map((membro) => (
                      <label key={membro.id} className="flex items-center gap-2">
                        <Checkbox
                          checked={membrosMantidos.includes(membro.id)}
                          disabled={!membrosMantidos.includes(membro.id) && membrosMantidos.length >= ex.membros.limite}
                          onCheckedChange={(v) => setMembrosMantidos(alternar(membrosMantidos, membro.id, v === true, ex.membros.limite))}
                          data-testid={`troca-membro-${membro.id}`}
                        />
                        <span>{membro.nome ?? membro.email}{membro.status === 'convidado' ? ' (convite pendente)' : ''}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {ex.links.pausados > 0 && (
                  <p>
                    {ex.links.pausados === 1 ? '1 link do cliente passa' : `${ex.links.pausados} links do cliente passam`} do limite de{' '}
                    {ex.links.limitePorObra} por obra e {ex.links.pausados === 1 ? 'ficará pausado' : 'ficarão pausados'} a partir de {dataEfetiva}.
                    Os mais antigos de cada obra continuam ativos.
                  </p>
                )}
                {ex.perdeValoresPublicos && (
                  <p>Os valores deixam de aparecer nos links do cliente a partir de {dataEfetiva}.</p>
                )}
                {precisaCiencia && (
                  <label className="flex items-start gap-2 font-medium">
                    <Checkbox checked={ciente} onCheckedChange={(v) => setCiente(v === true)} data-testid="troca-ciente" />
                    <span>Entendi que as demais ficarão só para visualização e que essa escolha não poderá ser alterada</span>
                  </label>
                )}
              </div>
            )}

            <AlertDialogFooter>
              <AlertDialogCancel disabled={pendente}>Voltar</AlertDialogCancel>
              <AlertDialogAction
                disabled={!podeConfirmar}
                data-testid="button-confirmar-troca"
                onClick={(event) => {
                  event.preventDefault();
                  onConfirmar();
                }}
              >
                {pendente ? 'Processando…' : troca.tipo === 'desfazer' ? 'Desfazer mudança' : `Mudar para ${troca.planoNovo.nome}`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
