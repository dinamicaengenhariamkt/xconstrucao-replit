# Jornadas — xgestão

Jornadas do **xgestão**, o produto de gestão de obras onde o **empreiteiro é o cliente pagante**.

Separado de [`docs/jornadas/`](../jornadas/) de propósito: aquelas descrevem o **marketplace** (contratante ↔ empreiteiro), que segue construído e será apenas ocultado. Misturar as duas numerações confundiria as duas jornadas de produto.

- Numeração **XG01…** (as do marketplace vão de J01 a J61).
- Mesmo formato de [`docs/jornadas/_template.md`](../jornadas/_template.md) — 13 seções. Como as jornadas ficam em `concluidas/` ou `proximas/`, os links relativos para o código usam `../../../`.
- Mesmos status canônicos: `planejada` · `pendente` · `mock` · `parcial` · `revisão` · `pronto` · `bloqueada` · `congelada`.

## Como a pasta está organizada

- [`proximas/`](proximas/): o que falta fazer, está em espera, planejado, proposto ou com pendência aberta. É a lista de trabalho das próximas semanas, com o MVP rodando.
- [`concluidas/`](concluidas/): jornadas prontas. Ressalvas pequenas (como verificação visual) ficam anotadas na tabela.

**Regra:** jornada concluída vai para `concluidas/`; o que falta ou está em espera fica em `proximas/`. Jornada nova nasce em `proximas/` com o próximo número (**XG58**). Os nomes dos arquivos não mudam ao trocar de pasta; só os links relativos (código fica em `../../../`, a outra pasta em `../concluidas/` ou `../proximas/`).

## Próximas (MVP em andamento)

| # | Jornada | O que falta | Prioridade |
|---|---|---|---|
| [XG57](proximas/57-convite-equipe-senha-e-multiempresa.md) | Convite da equipe: tela de senha, "Nova obra" do membro e quem já tem conta | Fase A em implementação (30/12). Fase B, depois do MVP: convidar quem já tem conta e participar de várias empresas (seletor de empresa); vaga conta no plano de quem convida | alta |
| [XG33](proximas/33-ajustes-pendentes-mvp.md) | Ajustes pendentes do MVP (backlog vivo, itens AJ-NN) | Itens AJ abertos: AJ-02 (troca de plano no Asaas), AJ-07 (verificação visual), AJ-08, AJ-13 (cancelamento), AJ-14 (repositório público), AJ-15 (webhook no publicado) | alta |
| [XG47](proximas/47-auditoria-pre-lancamento.md) | Auditoria completa pré-lançamento | Lista "Falta (Ramon)": Secrets do deploy, `R2_KEY_PREFIX`, migração real dos arquivos para privados, homologação manual no sandbox; itens de baixa adiados | alta |
| [XG51](proximas/51-publish-e-asaas-producao.md) | Publish e virada do Asaas para produção | Roteiro da virada do Asaas para produção ainda não executado | alta |
| [XG38](proximas/38-termos-privacidade-no-ar.md) | Termos e privacidade do xgestão no ar (v2) | Bloqueada: razão social, CNPJ, comarca e política de cancelamento; v2 não publicada | alta |
| [XG39](proximas/39-virada-de-chave-lancamento.md) | Virada de chave do lançamento: limites e pagamento real | Planejada; executar só com o OK de lançamento | alta |
| [XG40](proximas/40-relatorio-homologacao-mvp.md) | Relatório parcial de homologação do MVP | Homologação aberta: ciclo real do Asaas, publicação legal e cancelamento | alta |
| [XG34](proximas/34-zero-percentual-dados-reais.md) | Zero percentual e só dado real em todas as visões | Inspeção visual completa pendente | alta |
| [XG35](proximas/35-teste-gratis-e-fim-do-teste.md) | Teste grátis, rebaixamento automático e barra do Free | Verificação visual específica do teste pendente | alta |
| [XG36](proximas/36-admin-xgestao-fechamento.md) | Fechamento do admin: atrasadas/paradas, prazo, valor pago, CSV | Verificação visual autenticada pendente | alta |
| [XG37](proximas/37-equipe-empresa-fechamento.md) | Fechamento da equipe da empresa: isolamento e cobertura | Testes da rodada final (isolamento entre empresas, 403 do membro, área restrita no payload) e decidir se membro cria/revoga link público | alta |
| [XG41](proximas/41-novos-planos-edicao-financeira.md) | Novos planos e edição financeira | Implementada; homologação externa do Asaas pendente | média |
| [XG42](proximas/42-auditoria-planos-persistencia-contexto.md) | Auditoria de planos, persistência e contexto | Implementada; checkout e webhook reais do Asaas sem evidência externa (AJ-02, AJ-15) | média |
| [XG52](proximas/52-marketing-e-emails.md) | Marketing e e-mails automáticos | Pendências do §9: aviso antigo de inadimplência duplicado, confirmação de cancelamento em até 24h, conferir agendamento e `CRON_SECRET` | média |
| [XG53](proximas/53-pwa-instalar-app.md) | PWA: instalar o app no celular | Testar em Android e iPhone de verdade antes de anunciar; lojas na fase 2 | média |
| [XG54](proximas/54-erro-com-suporte.md) | Erro com saída: suporte rápido quando algo falha (PRD) | Proposta para decisão; nada implementado | média |
| [XG16](proximas/16-revalidacao-pre-teste.md) | Revalidação antes do teste em obra real | Jurídico revisar e publicar as minutas (segue em XG38); integração e verificação manual da flag | média |
| [XG03](proximas/03-planos-limites-trial.md) | Planos, limites e teste de 3 meses | Parcial: §8 (teste) seguiu na XG35; preços finais e limites reais dependem da XG39 | média |
| [XG11](proximas/11-offline-pwa.md) | Uso offline e instalação no celular | Planejada pós-MVP (a instalação saiu na XG53; falta o offline) | baixa |
| [XG07](proximas/07-integracao-sinapi.md) | Integração SINAPI (preços de referência) | Congelada até a ida a mercado | congelada |

## Concluídas

| # | Jornada | Observação |
|---|---|---|
| [XG01](concluidas/01-fundacoes-e-shell.md) | Fundações e shell do xgestão | |
| [XG02](concluidas/02-obra-do-empreiteiro.md) | Obra criada e editada pelo empreiteiro | |
| [XG04](concluidas/04-link-publico-obra.md) | Link público de acompanhamento | |
| [XG05](concluidas/05-ocultar-marketplace.md) | Ocultar o marketplace | |
| [XG06](concluidas/06-admin-xgestao.md) | Visão administrativa do xgestão | escopo mínimo, ampliado depois (XG32, XG36, XG44 a XG46) |
| [XG08](concluidas/08-visao-obra-read-only.md) | Visão da obra em modo leitura | |
| [XG09](concluidas/09-administracao-obra-ponta-a-ponta.md) | Administração da obra ponta a ponta | |
| [XG10](concluidas/10-ajustes-teste-obra-real.md) | Ajustes do teste em obra real | |
| [XG12](concluidas/12-console-obra-tela-unica.md) | Console da obra em tela única | |
| [XG13](concluidas/13-mobile-e-polimento.md) | O console no celular + acabamento visual | |
| [XG14](concluidas/14-auditoria-console.md) | Auditoria do console antes do teste com o cliente | |
| [XG15](concluidas/15-coerencia-saude-e-progresso.md) | Coerência da Saúde, do progresso e da linguagem | |
| [XG17](concluidas/17-acabamento-console.md) | Acabamento do console: hero, atualizações e saída da Saúde | falta verificação visual e integração do checklist |
| [XG18](concluidas/18-consolidacao-edicao-e-mapa.md) | Edição só no console, cards padronizados e o mapa | falta verificação visual e integração do checklist |
| [XG19](concluidas/19-upload-e-acabamento.md) | Upload de documento, z-index do mapa e acabamento | falta verificação visual e integração do checklist |
| [XG20](concluidas/20-beneficiario-saida-e-datas.md) | Beneficiário da saída e data/hora nos registros | aguarda validação visual do cliente |
| [XG21](concluidas/21-checklist-recorrente-e-mapa.md) | Checklist com recorrência e correções do mapa | falta verificação visual |
| [XG22](concluidas/22-valores-contrato-e-contrato-prestador.md) | Saldo a receber, PIX/contrato do prestador e prévia de gasto | falta verificação visual |
| [XG23](concluidas/23-etapas-progresso-manual.md) | A etapa vira dona do próprio avanço | falta verificação visual |
| [XG24](concluidas/24-tour-guiado-completo.md) | O tour guiado passa pela obra inteira | falta verificação visual |
| [XG25](concluidas/25-cronograma-atraso-visivel.md) | A barra do cronograma mostra o atraso | falta verificação visual |
| [XG26](concluidas/26-remocao-mapa-localizacao.md) | O mapa sai da Localização, o endereço fica | falta verificação visual |
| [XG27](concluidas/27-dashboard-prazo-e-financeiro.md) | O dashboard mostra prazo e financeiro, não percentual | falta verificação visual |
| [XG28](concluidas/28-dashboard-tabela-e-entrada.md) | Tabela de visão geral e o dashboard como porta de entrada | falta verificação visual |
| [XG29](concluidas/29-remocao-total-do-percentual.md) | O percentual de execução sai das telas, por inteiro | falta verificação visual |
| [XG30](concluidas/30-link-cliente-publicos-e-cronograma.md) | Um link por público, cronograma no link | falta verificação visual |
| [XG31](concluidas/31-multiusuario-empresa.md) | Vários usuários na mesma empresa (gestor e colaborador) | pendências de cobertura e perguntas ao cliente no §8 |
| [XG32](concluidas/32-obras-por-assinante-admin.md) | Obras por assinante no admin + auditoria do dashboard | falta verificação visual autenticada |
| [XG43](concluidas/43-fim-teste-assinatura.md) | Fim do teste e assinatura | homologação com cartão no sandbox listada no §4 |
| [XG44](concluidas/44-admin-assinantes.md) | Admin: visão por assinante | |
| [XG45](concluidas/45-admin-conversao-receita.md) | Admin: conversão, cancelamentos e receita | |
| [XG46](concluidas/46-admin-engajamento-historico.md) | Admin: engajamento e mês a mês | |
| [XG48](concluidas/48-troca-de-plano.md) | Troca de plano | tokenização de cartão no Asaas de produção (ver XG47) |
| [XG49](concluidas/49-admin-segmentos-contato.md) | Admin: segmentos e contato | pendências opcionais do dono no §5 |
| [XG50](concluidas/50-fluxo-pagamento-validacao.md) | Fluxo de pagamento: validação final | |
| [XG55](concluidas/55-tema-e-acabamento-do-painel.md) | Tema claro/escuro e acabamento do painel | |
| [XG56](concluidas/56-webhook-outro-ambiente-e-headers.md) | Webhook de outro ambiente e cabeçalhos de segurança | |

## Homologação atual

[Relatório parcial de homologação](proximas/40-relatorio-homologacao-mvp.md): resultados por execução, evidências, falhas corrigidas e bloqueios. **Não há autorização de lançamento comercial nem assinatura Asaas homologada.**

## Contexto

Fontes: [`docs/novo-fluxo/`](../novo-fluxo/) — transcrições das reuniões (`reuniao-xconstrucao-xgestao-001.vtt` e `-002.vtt`), o PDF de monetização e o [resumo executivo](../novo-fluxo/xgestao-plano-40-45-dias.pdf) gerado por [`scripts/gerar-pdf-xgestao.py`](../../scripts/gerar-pdf-xgestao.py).

**Prazo:** 40 a 45 dias corridos (~20 dias úteis de desenvolvimento + testes conjuntos e homologação).

**Objetivo do MVP, redefinido em 2026-08-19:** a plataforma funcionando para o **Dedé testar nas obras reais dele**. Não é o produto completo — é o produto rodando na dinâmica de uso real. *"O que a gente precisa mais agora é, talvez, do produto funcionando para ele poder testar com as obras reais que ele já tem"* (02:27).

Esse recorte é o critério para decidir o que entra e o que sai: tudo que não serve ao teste em obra real sai do caminho crítico. *"Cada coisa que tu tiver que gastar tempo vai naturalmente tirar tempo de outras coisas"* (01:52).

## Decisões da reunião 002 (2026-08-19)

| Tema | Decisão | Timestamp | Efeito |
|---|---|---|---|
| SINAPI | **Congelado** até a ida a mercado | 03:03, 19:00 | [XG07](proximas/07-integracao-sinapi.md) congelada |
| Jornada do anunciante | **Congelada** — *"foca nessa parte do empreiteiro de fato"* | 16:04 | Zona de anúncio sai de [XG04](concluidas/04-link-publico-obra.md) |
| Limite do plano Pro | **10 obras** | 01:13, 15:11 | Fecha a pendência #3 em [XG03](proximas/03-planos-limites-trial.md) |
| Planos | Freemium 1 obra · Basic 3 · Pro 10 | 15:01-15:13 | [XG03 §6](proximas/03-planos-limites-trial.md) |
| Freemium | *"tudo do básico, com um pouco menos de função"* | 15:20-15:28 | Premissa provisória — aguarda documento |
| Trial | Acesso ao **plano dele**, não irrestrito. Prazo indiferente | 14:21-14:41 | **Contradiz o PDF** — ver pendência 1 |
| Marketplace e contratante | **Ocultar confirmado** | 03:41 | [XG05](concluidas/05-ocultar-marketplace.md) sem mudança |
| Link público | **Leitura pura**, *"sem o cara poder modificar nada"* | 20:45 | Sem chat, sem upload, sem comentário |
| Telas do link | **Reaproveitar as do contratante do marketplace** | 19:47-20:15 | Origem de [XG08](concluidas/08-visao-obra-read-only.md) |

> 💡 **Sobre a interação do contratante.** A reunião teve uma divergência real: o Eder defendeu que o contratante precisa de interação mínima na plataforma (subir documento, usar o XChat), e o Hugo argumentou que isso pertence ao marketplace, não ao xgestão — *"o contratante não é o cliente do xgestão; quem é o cliente do xgestão é o empreiteiro"* (12:20). O assunto ficou para outra conversa (*"depois a gente vê isso aí"*, 13:16) e **o formato fechado foi leitura pura** (20:45).
>
> Registro do custo, para quando o tema voltar: hoje `chat_threads.contratante_user_id` é **NOT NULL FK → `users.id`** e `obra_id` é **UNIQUE**, com exatamente dois participantes em colunas fixas. Contratante sem conta não passa — é mudança de schema, não de código. O caminho mais barato seria um usuário convidado real (linha em `users` sem senha, acesso por magic link), que destrava chat, upload e visualização de uma vez reaproveitando os guards existentes — ao custo de auditar o que mais um `users.id` válido destrava no resto do sistema.

## Decisões de arquitetura que valem para todas as jornadas

1. **Role aditiva, não role nova.** O xgestão usa a tabela `user_roles` ([`shared/db/schema.ts:196`](../../shared/db/schema.ts), J23). `users.role` continua `empreiteiro`. Trocar a role primária quebraria ~250 rotas com `guard.user.role !== "x"` e tiraria do usuário o acesso ao marketplace — o oposto de "ocultar, não apagar".
2. **Prefixo `/xgestao/*` com páginas finas.** Os ~40 arquivos de [`features/empreiteiro/minhas-obras/`](../../features/empreiteiro/minhas-obras/) são **reaproveitados por extração**, nunca copiados. O cliente foi enfático: o usuário precisa saber em qual produto está.
3. **Ocultar por configuração.** Toggles em [`settings-reader.ts`](../../features/admin/platform-settings/server/settings-reader.ts) (J26). Nada de apagar rota ou comentar componente. A reversibilidade é entregável.
4. **O banco já permite obra sem contratante.** Em [`shared/db/schema.ts:219-220`](../../shared/db/schema.ts), `clienteId` e `empreiteiraId` são nullable, e [`features/obras/api/access.ts`](../../features/obras/api/access.ts) concede acesso por `empreiteiraId` sem exigir candidatura. **Não há migration do modelo central.**
5. **Extrair e parametrizar, nunca duplicar.** Reafirmado pelo cliente em 2026-08-19 para as telas do link público. Vale para todo o projeto: quando o mesmo componente serve dois produtos, ele ganha uma prop — não uma cópia. A exceção é o *layout* genuinamente diferente (sidebar do xgestão, shell público), onde abstrair custa mais que escrever. Ver [XG08 §8](concluidas/08-visao-obra-read-only.md).

## Ordem de execução original

Com SINAPI e anunciante fora, o caminho crítico ficou mais curto e mais linear:

```
XG01  fundações e shell
 └─ XG02  obra do empreiteiro
     ├─ XG03  planos e limites      (parcial — §8 trial aguarda preços)
     ├─ XG05  ocultar marketplace   (independente, barato)
     └─ XG08  extração read-only
         └─ XG04  link público
              ├─ XG06  admin          (escopo mínimo entregue)
              └─ XG09  administração ponta a ponta

❄️ congeladas: XG07 (SINAPI) · jornada do anunciante (J12/J16/J23/J31)
```

**XG08 vem antes de XG04** — o link sem conteúdo não entrega nada, e a extração é o trabalho com maior risco de regressão. Melhor descobrir cedo se os cards J06 resistem à parametrização.

**XG05 é o item mais barato do projeto** e não depende de nada além de XG01. Se sobrar uma janela em qualquer ponto, é o que preencher.

**XG03 pode começar sem os preços.** Persona, catálogo, contagem por `empreiteiraId` e o 402 não dependem da definição comercial — só a mecânica do teste (§8) depende.

## Fora de escopo

- **Migração Replit → infra própria** — decisão em aberto do lado do cliente; não entra em nenhuma jornada.
- **Orçamento estruturado** (tabela de itens de orçamento por obra) — projeto próprio.
- **Interação do contratante no xgestão** (chat, upload, comentários) — decidido como leitura pura em 2026-08-19. Ver o callout acima.
- **SINAPI** e **jornada do anunciante** — congelados, não cancelados. As jornadas seguem no diretório com o conteúdo preservado.

## Definições pendentes

Sobraram **2**. Nenhuma bloqueia o desenvolvimento já entregue.

1. **Preços finais e composição funcional dos 3 planos para o lançamento** — a definição comercial continua separada da homologação. A antiga dúvida sobre o trial foi respondida pelo usuário: **Pro comercial por 90 dias; sem assinatura paga ativa, volta ao Free sem apagar dados**. Isso não autoriza novos preços nem ativação comercial.
2. **Aplicação dos limites reais no lançamento** — manter obras e dados existentes no fim do teste; os limites temporários permanecem intactos. A ativação dos limites de obras/equipe exige o OK separado de XG39; não foi realizada nesta rodada.

### Pendência jurídica (bloqueia o go-live comercial, não o teste)

**Termos de Uso e Política de Privacidade descrevem o marketplace, não o xgestão.** Os Termos
publicados declaram a plataforma "intermediadora, conectando contratantes e empreiteiros" e
**não mencionam assinatura, cobrança ou cancelamento** — num produto vendido por assinatura.
A Política não cobre o **link público** nem os **dados de terceiros** que o empreiteiro
insere (cliente, equipe, fotos), que definem controlador × operador na LGPD. E há
**placeholders literais no ar** (`[Nome do DPO]`, `[Endereço completo]`, `[CEP]`) contra uma
declaração de "total conformidade" — o controlador não está identificado (art. 41, LGPD).

Minutas escritas e **não publicadas** em `server/legal-seed/termos-v2.md` e
`privacidade-v2.md`. O conteúdo é **dado**, não código: publicar é uma edição em
`/admin/legal`, que dispara o re-consentimento sozinho (J28). Falta o jurídico revisar e
preencher os campos entre colchetes. Detalhes em [XG16 §3](proximas/16-revalidacao-pre-teste.md).

### Pendência de configuração (não bloqueia desenvolvimento)

**Homologação de 2026-10-04, atualização:** o usuário confirmou `ASAAS_WEBHOOK_TOKEN`;
webhook sandbox cadastrado e ativo na origem pública do desenvolvimento. Destino rejeita
chamada sem token (400) e aceita sondagem autenticada sem processar pagamento (200).
Checkout Basic mensal de R$ 89 criado para conta descartável, mas pagamento e ativação
continuam não comprovados. AJ-02 pendente de validação pelo usuário, que optou por
publicar e testar na versão publicada. Webhook desta rodada permanece em desenvolvimento;
essa decisão não ativa cobrança real ou limites comerciais.
A situação do ambiente publicado e a antiga aprovação de cartão não foram novamente
verificadas nesta execução; não usar esse histórico como comprovação de pagamento.
Checklist em [XG03 §8-A](proximas/03-planos-limites-trial.md).
### Respondidas em 2026-08-19

| Pergunta original | Resposta |
|---|---|
| ~~Limite do Pro: 10 ou 15 obras?~~ | **10 obras** (01:13) |
| ~~SINAPI: existe serviço de consulta automática?~~ | Sim, via terceiro (respondida em 2026-08-10) — mas a integração foi **congelada** (03:03) |
| ~~Custo do plano PRO do Orçamentador (R$ 79,90/mês) entra no orçamento?~~ | Prejudicada — SINAPI congelado |
| ~~Quota de consultas SINAPI por plano~~ | Prejudicada — SINAPI congelado |
| ~~Jornada do anunciante neste MVP?~~ | **Congelada** (16:04) |
| ~~O que a visão admin precisa mostrar?~~ | **Respondida em 2026-09-02**, na revisão do produto: obras com filtro, detalhe de cada obra, lucro do assinante, receita da plataforma e saúde — "enxuto, mas navegável". Ver [XG06 §8](concluidas/06-admin-xgestao.md). O escopo mínimo anterior era um chute para destravar o MVP, e não se sustentou no uso |
| ~~Domínio xconstrução~~ | **Resolvido em 2026-08-28** — `dinamicareforma.com.br` está apontado e serve a publicação ativa. |

> Ao receber respostas às 2 pendências restantes, atualizar **os dois** — este índice e o script [`gerar-pdf-xgestao.py`](../../scripts/gerar-pdf-xgestao.py), que é a fonte do PDF entregue ao cliente.

## Revisão de planos e edição — 02/11/2026

Ver [XG41 — Novos planos e edição financeira](proximas/41-novos-planos-edicao-financeira.md).
A nova oferta aprovada é Basic R$ 99, Basic Plus R$ 179 e Premium R$ 299; trial Premium
de 90 dias seguido de somente leitura sem pagamento. Equipe por empresa incluindo titular,
e valores públicos restritos a contrato, recebimentos e saldo. **Decisão aprovada não significa
catálogo/cobrança implantados:** a jornada rastreia implementação, testes e impedimentos separadamente.
Preservar o histórico das jornadas anteriores. A aplicação dos novos planos no
xgestão foi autorizada; não ativar Asaas de produção nem alterar limites do marketplace.

Ver [XG42 — Auditoria de planos, persistência e contexto](proximas/42-auditoria-planos-persistencia-contexto.md)
para implementação, matriz de revisão de todas as áreas e evidências desta rodada.

Ver [XG43 — Fim do teste e assinatura](concluidas/43-fim-teste-assinatura.md): desde 09/11/2026 o teste
é **Basic** por 90 dias, começa sozinho no 1º acesso, vira somente leitura 24h após o fim;
quem assina no teste ganha +1 mês; cancelamento vale até o fim do período pago; inadimplência
tem 7 dias de carência.

Ver [XG44 — Admin: visão por assinante](concluidas/44-admin-assinantes.md): home com a situação das
assinaturas e quem pede atenção; lista filtrável por situação; página de detalhe por
assinante com uso dos 3 limites, obras, lucro e histórico.

Ver [XG45 — Admin: conversão, cancelamentos e receita](concluidas/45-admin-conversao-receita.md):
página Conversão (funil do teste, coortes, quem está saindo), receita por plano e quem mais
pagou no Financeiro; cada mensalidade paga do xgestão entra uma vez no caixa da plataforma.

Ver [XG46 — Admin: engajamento e mês a mês](concluidas/46-admin-engajamento-historico.md): quem usa,
quem parou (pago ou teste sem uso há 14 dias pede atenção) e os últimos 12 meses de testes,
entradas, saídas, recorrente e recebido.

Ver [XG47 — Auditoria pré-lançamento](proximas/47-auditoria-pre-lancamento.md): checklist de tudo que falta
antes de abrir ao público, por prioridade, com a virada do Asaas para produção.

Ver [XG48 — Troca de plano](concluidas/48-troca-de-plano.md): subir vale na hora, com a diferença proporcional
somada só na próxima fatura; descer vale na renovação, com escolha única das obras e pessoas que
continuam editáveis. Nada é excluído. Homologado no Asaas sandbox.

Ver [XG49 · Admin: segmentos e contato](concluidas/49-admin-segmentos-contato.md): telefone, CPF/CNPJ e
botões de WhatsApp e e-mail; filtros por prazo (teste acabando, renovação, nunca usou); "Assinou
no teste, aguardando 1º pagamento" fora do recorrente; motivo opcional do cancelamento; registro
dos contatos do admin; estorno separado de chargeback; CSV com o recorte da tela.

Ver [XG50 · Fluxo de pagamento: validação final](concluidas/50-fluxo-pagamento-validacao.md): mensal sem pular
nem duplicar mês, anual pronto e desligado, teste e mês bônus uma vez por conta e por CPF/CNPJ,
"Voltou depois de cancelar" e "Cancela e volta com frequência" no admin.

## Nota de formato

[XG07](proximas/07-integracao-sinapi.md) tem **15 seções**, não 13: insere `9. Configuração` e `10. Restrições contratuais`, deslocando as demais. É exceção conhecida e deliberadamente não corrigida — renumerar uma jornada congelada é risco sem retorno. As outras sete seguem o template.

Ver [XG51: publish e Asaas em produção](proximas/51-publish-e-asaas-producao.md): Secrets do deploy, verificação depois do publish e passo a passo da conta de produção do Asaas.

Ver [XG52: marketing e e-mails automáticos](proximas/52-marketing-e-emails.md): consentimento de e-mail de marketing (LGPD) no cadastro e nas configurações, descadastro sem login, rotina diária `/api/cron/xgestao-diario` (avisos de teste, cobrança e cancelamento, convites com opt-in), lista do Brevo, opt-in no CSV do admin e validação do telefone.

Ver [XG53: PWA, instalar o app no celular](proximas/53-pwa-instalar-app.md): manifesto, ícones, seção com QR code na home, página `/instalar` com o passo a passo de cada aparelho, item "Instalar app" e faixa no painel; sem service worker; o que falta testar em aparelho de verdade.

Ver [XG54: erro com saída](proximas/54-erro-com-suporte.md) (PRD): código curto do erro, botão de WhatsApp, aviso imediato para a equipe e faixa de instabilidade.

Ver [XG55: tema claro/escuro e acabamento do painel](concluidas/55-tema-e-acabamento-do-painel.md) (PRD): menu do celular corrigido, escuro forçado do navegador, paleta escura, ajustes leves e lotes.
