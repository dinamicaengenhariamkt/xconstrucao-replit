import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { ehLimiteDoPlano, fluxoDaChamada, fluxoDaJanela, fluxoDaPagina, FLUXOS } from '../../features/observabilidade/lib/fluxos';
import { soPermitidos } from '../../features/observabilidade/lib/permitidos';

const arquivos = (pasta: string, fim: string): string[] => readdirSync(pasta, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith(fim)).map((f) => path.join(pasta, f));
const chamadas = new Set<string>(Object.values(FLUXOS).flatMap((f) => ('chamadas' in f ? [...f.chamadas] : [])));

/** Gravações que não são um fluxo do xgestão, e por quê. */
const FORA = new Set([
  'POST /api/obras', // criar obra do marketplace
  'POST /api/obras/:id/contrato/assinar', 'POST /api/obras/:id/contrato/cancelar', // contrato do marketplace
  'PATCH /api/perfil/contratante', 'PATCH /api/perfil/empreiteiro/portfolio', // marketplace
  'POST /api/auth/refresh', // renovação automática da sessão
  'POST /api/uploads/presign', 'POST /api/uploads/commit', 'DELETE /api/uploads/:id', // meio do envio de foto e documento
  'POST /api/xgestao/descadastro', // link do e-mail, sem tela
]);

it('toda gravação do xgestão e do admin está no catálogo', () => {
  const faltam: string[] = [];
  const existentes = new Set<string>();
  for (const pasta of ['xgestao', 'admin/xgestao', 'obras', 'assinaturas', 'onboarding', 'perfil', 'auth', 'uploads']) {
    for (const arquivo of arquivos(`app/api/${pasta}`, 'route.ts')) {
      const rota = `/${path.dirname(arquivo).replace(/^app\//, '').replace(/\[[^\]]+\]/g, ':id')}`;
      for (const [, metodo] of readFileSync(arquivo, 'utf8').matchAll(/export (?:async function|const) (POST|PUT|PATCH|DELETE)\b/g)) {
        existentes.add(`${metodo} ${rota}`);
        if (!chamadas.has(`${metodo} ${rota}`) && !FORA.has(`${metodo} ${rota}`)) faltam.push(`${metodo} ${rota}`);
      }
    }
  }
  assert.deepEqual(faltam, [], 'Inclua em features/observabilidade/lib/fluxos.ts');
  assert.deepEqual([...chamadas].filter((c) => !existentes.has(c)), [], 'O catálogo cita gravação que não existe');
});

it('toda janela com título fixo está no catálogo', () => {
  const SO_LEITURA = /^(Registrar (medição|atualização))$/; // medição é do marketplace
  const faltam: string[] = [];
  for (const pasta of ['features/xgestao', 'features/empreiteiro/minhas-obras', 'features/obras']) {
    for (const arquivo of arquivos(pasta, '.tsx')) {
      for (const [, , dentro] of readFileSync(arquivo, 'utf8').matchAll(/<(Alert)?DialogTitle[^>]*>([\s\S]*?)<\/(?:Alert)?DialogTitle>/g)) {
        const literais = dentro.includes('{')
          ? [...dentro.matchAll(/'([A-ZÀ-Ú][^']+)'/g)].map((m) => m[1])
          : [dentro.replace(/<[^>]+\/?>/g, '').replace(/\s+/g, ' ').trim()];
        for (const t of literais) if (t && !fluxoDaJanela(t) && !SO_LEITURA.test(t)) faltam.push(`${path.basename(arquivo)}: ${t}`);
      }
    }
  }
  assert.deepEqual(faltam, [], 'Inclua em features/observabilidade/lib/fluxos.ts');
});

it('a gravação repetida vale para a janela aberta', () => {
  const url = '/api/obras/8f1c2d3e-0000-4000-8000-123456789abc';
  assert.equal(fluxoDaChamada('PATCH', url, ['obra_trocar_capa']), 'obra_trocar_capa');
  assert.equal(fluxoDaChamada('patch', url), 'obra_editar_informacoes');
  assert.equal(fluxoDaChamada('GET', url), null);
  assert.equal(fluxoDaPagina('/login'), 'entrar');
  assert.equal(fluxoDaJanela('Permissões de Maria'), 'pessoa_permissoes');
  assert.equal(fluxoDaJanela('Permissões de acesso'), 'membro_permissoes');
  assert.ok(ehLimiteDoPlano(402, undefined) && ehLimiteDoPlano(409, 'XGESTAO_COTA') && !ehLimiteDoPlano(409, 'OUTRO'));
});

it('só sai o que está na lista: nada de título, endereço completo ou texto', () => {
  const saida = soPermitidos({
    distinct_id: 'x', fluxo: 'entrar', title: 'Casa da Maria', $el_text: 'Maria',
    $referrer: 'https://xconstrucao.com.br/publico/obra/segredo', $initial_current_url: 'https://x/?email=a@b.c',
    $current_url: 'https://xconstrucao.com.br/verificar-email?email=a@b.c', campo_novo: 1,
  }, 'https://xconstrucao.com.br', '/verificar-email');
  assert.deepEqual(saida, {
    distinct_id: 'x', fluxo: 'entrar', $host: 'xconstrucao.com.br',
    $pathname: '/verificar-email', $current_url: 'https://xconstrucao.com.br/verificar-email',
  });
});
