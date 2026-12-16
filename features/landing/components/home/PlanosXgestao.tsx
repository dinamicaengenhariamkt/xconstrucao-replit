'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { RiArrowRightLine, RiCheckLine, RiGiftLine } from 'react-icons/ri';
import { cn } from '@shared/lib/utils';
import { Reveal } from '../Reveal';

interface PlanoPublico { tier: string; nome: string; valorMensal: number; features: string[] }
interface Vitrine { planos: PlanoPublico[]; teste: { dias: number; plano: string } }

const PARA_QUEM: Record<string, string> = {
  basic: 'Para começar com a sua primeira obra.',
  basic_plus: 'Para quem toca várias obras ao mesmo tempo.',
  premium: 'Para empresas com equipe e muitas obras.',
};
const DESTAQUE = 'basic_plus';
const CADASTRO = '/cadastro?perfil=xgestao';
const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#333333]/40 focus-visible:ring-offset-2 dark:focus-visible:ring-white/40 dark:focus-visible:ring-offset-[#1C1F22]';

const preco = (valor: number) =>
  valor.toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(valor) ? 0 : 2, maximumFractionDigits: 2 });

function Cartao({ plano, teste, i }: { plano: PlanoPublico; teste: Vitrine['teste']; i: number }) {
  const destaque = plano.tier === DESTAQUE;
  const comTeste = plano.tier === teste.plano;
  return (
    <Reveal delay={i * 0.08} className="h-full">
      <article
        className={cn(
          'relative flex h-full flex-col rounded-3xl border p-6 transition-transform duration-300 hover:-translate-y-1 sm:p-8',
          destaque
            ? 'border-[#333333] bg-[#333333] text-white shadow-[0_30px_70px_-30px_rgba(0,0,0,0.5)] dark:border-white/25'
            : 'border-black/[0.06] bg-white dark:border-white/10 dark:bg-[#2A2D30]',
        )}
        data-testid={`home-plano-${plano.tier}`}
      >
        {destaque && (
          <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-amber-950">
            Mais escolhido
          </span>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h3 className="text-xl font-extrabold">{plano.nome}</h3>
          {comTeste && (
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#333333]/15 bg-[#F4F5F5] px-2.5 py-1 text-[11px] font-bold text-[#333333] dark:border-white/15 dark:bg-[#1C1F22] dark:text-white">
              <RiGiftLine aria-hidden="true" />
              {teste.dias} dias grátis
            </span>
          )}
        </div>
        <p className={cn('mt-1 text-sm', destaque ? 'text-white/75' : 'text-slate-500 dark:text-slate-400')}>{PARA_QUEM[plano.tier] ?? ''}</p>
        <p className="mt-6 flex items-baseline gap-1">
          <span className={cn('text-sm font-bold', destaque ? 'text-white/75' : 'text-slate-500 dark:text-slate-400')}>R$</span>
          <span className="text-5xl font-extrabold tracking-tight">{preco(plano.valorMensal)}</span>
          <span className={cn('text-sm font-bold', destaque ? 'text-white/75' : 'text-slate-500 dark:text-slate-400')}>/mês</span>
        </p>
        <ul className="mt-6 flex-1 space-y-2.5 text-sm">
          {plano.features.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className={cn('mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full', destaque ? 'bg-white text-[#333333]' : 'bg-[#333333] text-white dark:bg-white dark:text-[#1C1F22]')}>
                <RiCheckLine className="text-xs" aria-hidden="true" />
              </span>
              <span className={destaque ? 'text-white/90' : 'text-slate-700 dark:text-slate-200'}>{item}</span>
            </li>
          ))}
        </ul>
        <Link
          href={CADASTRO}
          prefetch={false}
          className={cn(
            // Tablet: três colunas estreitas, o texto pode ocupar duas linhas.
            'group mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 py-2.5 text-center text-sm font-bold leading-tight text-balance transition-all hover:brightness-110 md:max-lg:px-4',
            destaque
              ? 'bg-white text-[#333333]'
              : comTeste
                ? 'bg-[#333333] text-white dark:bg-white dark:text-[#1C1F22]'
                : 'border-2 border-[#333333] text-[#333333] hover:bg-[#333333] hover:text-white dark:border-white/30 dark:text-white dark:hover:bg-white dark:hover:text-[#1C1F22]',
            FOCO,
          )}
          data-testid={`home-plano-${plano.tier}-cta`}
        >
          {comTeste ? `Testar ${teste.dias} dias grátis` : `Começar com o ${plano.nome}`}
          <RiArrowRightLine className="shrink-0 transition-transform group-hover:translate-x-0.5 md:max-lg:hidden" aria-hidden="true" />
        </Link>
      </article>
    </Reveal>
  );
}

/** Seção de planos do xgestão na home, com os preços do mesmo banco do app. */
export function PlanosXgestao() {
  const { data, isError } = useQuery<Vitrine>({
    queryKey: ['home', 'planos-xgestao'],
    queryFn: async () => {
      const r = await fetch('/api/plataforma/planos-xgestao');
      if (!r.ok) throw new Error('planos');
      return r.json();
    },
    staleTime: 5 * 60_000,
  });
  const dias = data?.teste.dias ?? 90;

  return (
    <section id="planos" className="scroll-mt-24 px-6 py-24 md:py-32" data-testid="home-secao-planos">
      <div className="mx-auto max-w-[1200px]">
        <Reveal className="mb-14 flex flex-col justify-between gap-6 md:mb-16 md:flex-row md:items-end">
          <div className="max-w-[640px]">
            <h2 className="mb-6 break-words text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl">
              Planos do <br />
              xgestão
            </h2>
            <p className="text-lg text-slate-500 sm:text-xl dark:text-slate-400">
              Toda conta começa com {dias} dias grátis no Basic, sem cartão de crédito. Depois, é só escolher o plano do tamanho da sua operação.
            </p>
          </div>
        </Reveal>

        {isError ? (
          <div className="rounded-3xl border border-black/[0.06] bg-[#F4F5F5] p-8 text-center dark:border-white/10 dark:bg-[#2A2D30]">
            <p className="font-bold">Não conseguimos carregar os planos agora.</p>
            <Link href={CADASTRO} prefetch={false} className={cn('mt-4 inline-flex font-bold underline underline-offset-4', FOCO)}>
              Começar o teste grátis
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-5 lg:gap-8">
            {data
              ? data.planos.map((plano, i) => <Cartao key={plano.tier} plano={plano} teste={data.teste} i={i} />)
              : [0, 1, 2].map((i) => (
                  <div key={i} className="h-[560px] animate-pulse rounded-3xl bg-[#F4F5F5] dark:bg-[#2A2D30]" role="status" aria-label="Carregando planos" />
                ))}
          </div>
        )}
      </div>
    </section>
  );
}
