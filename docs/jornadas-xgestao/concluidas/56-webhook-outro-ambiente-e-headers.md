# XG56: webhook de outro ambiente e cabeçalhos de segurança

## Problema

1. O webhook do Asaas pode entregar `xconstrucao|userId|planoId|ciclo` de um usuário ou plano que não existe neste banco (conta do gateway compartilhada entre ambientes).
   Reproduzido no desenvolvimento: com usuário inexistente e plano existente, o sistema **criava** assinatura, lançamento de receita e notificação órfãos (não há FK em `assinaturas.user_id`). Com plano inexistente, respondia `processed: true`.
2. As páginas, fora o link público, não enviavam cabeçalhos contra sniffing de conteúdo e enquadramento por terceiros.

## Regras

### Webhook (`POST /api/webhooks/gateway`)

| Situação | Resposta | `webhook_delivery_log` |
|---|---|---|
| Usuário ou plano da referência não existe, e nenhuma assinatura local tem o id do gateway | 200 `{ received: true, processed: false }` | `ignored`, motivo em `last_error` |
| Assinatura local encontrada pelo id do gateway | como antes | como antes |
| Banco indisponível (ao gravar o log ou ao aplicar) | 500 | `failed`, quando dá para gravar |

- Nada é criado em `assinaturas`, `assinatura_eventos`, `financeiro` ou notificações.
- Reentrega do mesmo evento reavalia e continua `ignored`.
- O reprocessamento automático segue a mesma regra. `ignored` não é reprocessado nem vira dead letter.
- Obra, anúncio e subconta têm outros prefixos ou tipos: fluxo inalterado.

### Cabeçalhos (`next.config.ts`)

Regra geral `/:path*`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'`.

- Vem **antes** de `/publico/:path*`, que continua com `DENY`, `no-referrer` e `frame-ancestors 'none'` (a última regra vence).
- Vale para o app inteiro (site, xgestão e marketplace).
- Em desenvolvimento no Replit os dois cabeçalhos de enquadramento ficam de fora, porque a pré-visualização é um iframe. Em produção e no servidor de testes E2E eles são enviados.

## Testes

- `tests/e2e/integration/webhook-outro-ambiente.integration.spec.ts`
- `tests/unit/webhook-banco-indisponivel.test.ts`
- `tests/unit/security-headers.test.ts`
