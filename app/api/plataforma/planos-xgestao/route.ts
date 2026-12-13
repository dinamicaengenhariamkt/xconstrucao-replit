import { NextResponse } from 'next/server';
import { listarPlanos } from '@features/planos/assinatura-service';
import { TESTE_NOVA_OFERTA } from '@features/xgestao/lib/oferta-comercial';

/**
 * GET /api/plataforma/planos-xgestao: vitrine pública dos planos do xgestão na home.
 * Só o que já é público (nome, preço mensal e itens). Lê o mesmo banco do app, então
 * preço mudado no admin aparece aqui também. Cache curto na borda.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const linhas = await listarPlanos('xgestao');
    const planos = linhas.map((p) => ({
      tier: p.tier,
      nome: p.nome,
      valorMensal: Number(p.valorMensal),
      features: p.features,
    }));
    return NextResponse.json(
      { planos, teste: { dias: TESTE_NOVA_OFERTA.dias, plano: TESTE_NOVA_OFERTA.plano } },
      { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' } },
    );
  } catch {
    return NextResponse.json({ message: 'Planos indisponíveis no momento.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
