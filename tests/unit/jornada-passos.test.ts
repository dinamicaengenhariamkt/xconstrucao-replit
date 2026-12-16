import assert from 'node:assert/strict';
import test from 'node:test';

/** Quem larga um fluxo de vários passos precisa aparecer com o passo em que parou. */
test('passo do fluxo: avisado antes de abrir, sai na ordem e vai junto na desistência', async () => {
  (globalThis as { window?: unknown }).window = { location: { pathname: '/onboarding' } };
  const { abrirFluxo, concluirFluxo, fecharFluxo, ligarEnvio, passoDoFluxo } = await import('../../features/observabilidade/lib/jornada');
  const saiu: string[] = [];
  ligarEnvio((e) => saiu.push([e.nome, e.dados?.fluxo, e.dados?.passo].filter(Boolean).join(':')));

  passoDoFluxo('primeiros_passos', 'empresa'); // fluxo fechado (marketplace): nada sai
  assert.deepEqual(saiu, []);
  abrirFluxo('primeiros_passos');
  passoDoFluxo('primeiros_passos', 'planos');
  passoDoFluxo('primeiros_passos', 'planos');
  fecharFluxo('primeiros_passos');
  assert.deepEqual(saiu.splice(0), [
    'fluxo_iniciado:primeiros_passos', 'fluxo_passo:primeiros_passos:empresa',
    'fluxo_passo:primeiros_passos:planos', 'fluxo_abandonado:primeiros_passos:planos',
  ]);

  abrirFluxo('tour_da_obra');
  passoDoFluxo('tour_da_obra', '16');
  concluirFluxo('tour_da_obra');
  fecharFluxo('tour_da_obra');
  assert.deepEqual(saiu, ['fluxo_iniciado:tour_da_obra', 'fluxo_passo:tour_da_obra:16', 'fluxo_concluido:tour_da_obra:16']);
});
