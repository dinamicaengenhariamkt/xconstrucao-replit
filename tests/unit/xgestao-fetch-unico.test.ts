import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';

/**
 * 15/12/2026 — "Não autenticado" e "Erro 401" ao salvar etapa e membro: cada tela
 * tinha o próprio `fetch` e algumas não renovavam a sessão vencida. Este teste
 * segue os imports a partir das telas do xgestão e falha se alguma falar com a
 * API sem passar por `fetchSeguro`.
 */
const RAIZ = process.cwd();
const ALIAS: Record<string, string> = { '@features/': 'features', '@shared/': 'shared', '@/': '' };

/** Quem pode usar `fetch` direto, e por quê. */
const LIBERADOS = new Set([
  'features/xgestao/sincronia/envio.ts', // é o próprio fetchSeguro
  'features/auth/store/auth-store.ts', // login, saída e a renovação em si
  'features/auth/utils/authenticated-fetch.ts', // fetchSeguro, com fetch só para Request
  'features/admin/components/ImpersonationBanner.tsx', // consulta silenciosa do "Ver como"
  'features/observabilidade/lib/navegador.ts', // envia a medição ao SigNoz, não fala com a nossa API
  'features/xgestao/components/RecorteCapaDialog.tsx', // XG60: baixa a foto do armazenamento (R2) para o recorte, sem cookie; não fala com a nossa API
  'features/observabilidade/server/servidor.ts', // idem, pelo servidor
]);

function resolver(de: string, alvo: string): string | null {
  const alias = Object.keys(ALIAS).find((a) => alvo.startsWith(a));
  if (!alvo.startsWith('.') && !alias) return null;
  const base = alias ? path.join(RAIZ, ALIAS[alias], alvo.slice(alias.length)) : path.join(path.dirname(de), alvo);
  return ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((s) => base + s)
    .find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

function alcancaveis(pastas: string[]): Map<string, string> {
  const vistos = new Map<string, string>();
  const fila = pastas.flatMap((pasta) => (readdirSync(path.join(RAIZ, pasta), { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(RAIZ, pasta, f)));
  while (fila.length) {
    const arquivo = fila.pop()!;
    if (vistos.has(arquivo) || !/\.tsx?$/.test(arquivo)) continue;
    const texto = readFileSync(arquivo, 'utf8');
    vistos.set(arquivo, texto);
    for (const m of texto.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const r = resolver(arquivo, m[1]);
      if (r) fila.push(r);
    }
  }
  return vistos;
}

it('toda tela do xgestão fala com a API por fetchSeguro', () => {
  const arquivos = alcancaveis(['app/xgestao', 'app/admin/xgestao']);
  const relativos = [...arquivos.keys()].map((a) => path.relative(RAIZ, a));
  // Prova que a varredura chegou nas duas telas que deram o erro.
  assert.ok(relativos.includes('features/obras/medicoes/hooks/use-obra-j06.ts'));
  assert.ok(relativos.includes('features/empreiteiro/minhas-obras/hooks/use-obra-operacao.ts'));

  const crus: string[] = [];
  for (const [arquivo, texto] of arquivos) {
    const rel = path.relative(RAIZ, arquivo);
    if (LIBERADOS.has(rel)) continue;
    texto.split('\n').forEach((linha, i) => {
      if (/^\s*(\*|\/\/|\/\*)/.test(linha) || !/(?<![\w.])fetch\(/.test(linha)) return;
      if (/fetch\([`'"]https:\/\//.test(linha)) return; // serviço externo (ViaCEP)
      if (rel === 'shared/lib/asaas-client.ts') return; // só servidor
      crus.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(crus, [], 'Use fetchSeguro (features/xgestao/sincronia/envio.ts) no lugar de fetch.');
});
