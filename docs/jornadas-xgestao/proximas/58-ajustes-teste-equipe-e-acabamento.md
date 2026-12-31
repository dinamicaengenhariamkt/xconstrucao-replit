# XG58 — Ajustes do teste do Ramon (30/12/2026): equipe, confirmações, avisos e acabamento

> Status: **implementado no Replit em 30/12/2026, sem commit** (Ramon publica). Decisões do Ramon: Desativar + Reativar (Excluir depois), capa sempre colorida, e-mail editável só com convite pendente. Item 7: as confirmações nativas do diário, etapa e foto ficam no marketplace (a do xgestão era só a da Equipe).
> Origem: teste manual do Ramon como dono, gestor e funcionário, depois da Fase A da XG57.

## 1. Lista completa do que foi pedido

| # | Área | Pedido | Decisão proposta |
|---|---|---|---|
| 1 | Nova obra (gestor) | Gestor não deve ver a lista de dados da empresa | Botão "Nova obra" **desabilitado** para o gestor enquanto faltar dado da empresa, com aviso "Há informações pendentes no cadastro da empresa. Fale com {dono} para liberar a criação de obras." Assim que o dono completar, libera sozinho |
| 2 | Nova obra (dono) | Dono continua vendo "Faltam dados da empresa" | Mantém a lista e troca o botão por **"Completar dados da empresa"**, que leva a Configurações > Minha empresa |
| 3 | Funcionário | Sem obra fica em espera | Já feito na XG57 ("Nenhuma obra liberada ainda" + "Ver minhas obras") |
| 4 | Configurações (membro) | "Notificações" (operacionais, assinatura, vencimento) é do dono | Membro deixa de ver a aba. Se o membro recebe algum e-mail operacional, fica só esse interruptor dentro do Perfil |
| 5 | Configurações (membro) | Segurança: desativar conta e exportar dados | Mantém como está. Reativar a pessoa fica com o dono (item 8) |
| 6 | Cursor | Avatar/menu do topo sem mãozinha | Varredura no xgestão: todo elemento clicável sem `cursor-pointer` ganha (avatar, menus, abas, cards clicáveis, chips) |
| 7 | Confirmações | Revogar usa a caixa do navegador | Trocar **todas** as confirmações nativas por janela própria: Revogar membro (Equipe), Excluir entrada do diário, Excluir etapa, Excluir foto. Componente único de confirmação, botão de risco em vermelho |
| 8 | Equipe | Revogar, depois reativar | Renomear para **"Desativar acesso"** (situação "Desativado") e criar **"Reativar"**, que volta a ocupar vaga (recusa se não houver vaga). Toast verde "Acesso de {nome} desativado. 1 vaga liberada (3 de 5 em uso)." **Excluir** fica fora por agora: a pessoa aparece em histórico, diário e ocorrências das obras |
| 9 | Equipe | Editar a pessoa | Botão **Editar**: nome sempre editável; e-mail editável só enquanto o convite estiver pendente (o convite é reenviado para o novo e-mail). Depois que a pessoa criou a senha, o e-mail é o login dela e só ela troca |
| 10 | Equipe | Convidar quem já está na lista | Antes de enviar, avisar: "Este e-mail já está na sua equipe (ativo)" ou "...com acesso desativado. Quer reativar?" com botão Reativar |
| 11 | Equipe | Filtro | Filtro **Todos / Ativos / Convite pendente / Desativados**, com contagem em cada um |
| 12 | Equipe | Vagas | Confirmar no texto: "5 vagas: você + 4 pessoas" (o titular conta) |
| 13 | Fornecedores | Lixeira | Lixeira em vermelho (hover mais forte) |
| 14 | Fornecedores | Muitos fornecedores | Filtro **Todos / Ativos / Desativados** + busca por nome. Desativar em vez de excluir quando o fornecedor já foi usado em obra |
| 15 | Minha empresa | Especialidades | Botão **"Selecionar todas"** / "Limpar" |
| 16 | Toasts | Sucesso em verde | Sucesso verde, erro vermelho, informação neutro (branco). Varredura em todo o xgestão: toast de sucesso sem variante passa a verde |
| 17 | Capa da obra | Placeholder sem graça | Sem capa: área com ícone grande e texto **"Adicionar foto de capa"**, clicável, no card de Minhas obras e no detalhe. No detalhe, o botão "Trocar foto" pulsa (suave, respeitando "reduzir movimento") até a primeira capa ser enviada |
| 18 | Capa da obra | Card sem cor até passar o mouse | Ver pergunta 2 |
| 19 | Obra > Equipe/Colaboradores | "Escolher do cadastro" só mostra fornecedores | Título **"Escolher da equipe ou dos fornecedores"**, com duas seções: Equipe (membros da empresa: dá acesso Ver/Editar a esta obra) e Fornecedores. A lista da obra passa a mostrar também os **membros da equipe com acesso**, com a permissão e opção de mudar ou tirar |
| 20 | Obra > Adicionar membro | "Cor do avatar" colada nas bolinhas | Espaço entre o rótulo e as cores |
| 21 | Equipe > Permissões | Sem retorno ao salvar | Toast verde "Permissões de {nome} atualizadas" |
| 22 | Asaas | Produção com chave de produção; dev segue no sandbox | Ver seção 2 |

## 2. Asaas em produção (conferido em 30/12, só leitura)

- Site publicado: **ainda em sandbox** (`/api/plataforma/public-config` → `pagamentoSandbox: true`).
- Segredos: `ASAAS_API_KEY_PRODUCAO` (formato de produção, sem `_hmlg_`) e `ASAAS_WEBHOOK_TOKEN_PRODUCAO` existem. Conta de produção do Asaas: aprovada.
- O código só usa o par de produção quando `ASAAS_ENVIRONMENT=production`. Hoje o valor é `sandbox`.
- Webhook da conta de produção: `Webhook_xconstrucao_producao` → `https://xconstrucao.com.br/api/webhooks/gateway`, 14 eventos (cobre os 9 que o sistema usa; os demais são ignorados sem erro), com token, **desativado**.

Virada (Ramon, no Replit e no Asaas):
1. Publishing > Secrets do deploy: `ASAAS_ENVIRONMENT` = `production` (só no deploy; o workspace de dev continua `sandbox`).
2. Asaas de produção > Webhooks: ativar o `Webhook_xconstrucao_producao`. O token dele deve ser o mesmo valor salvo em `ASAAS_WEBHOOK_TOKEN_PRODUCAO`.
3. Republicar.
4. Claude confere: `pagamentoSandbox: false`, faixa "Ambiente de testes" some, checkout abre em `asaas.com` (não `sandbox.asaas.com`).
5. Primeiro pagamento real: um plano Basic com cartão próprio, conferir o aviso chegando e estornar pelo painel se quiser.

Antes da virada: limpar as contas de teste da produção (assinaturas de sandbox não existem na conta real; quem tem plano "pago" de teste ficaria com plano sem cobrança). Lista e SQL por e-mail, com OK do Ramon.

## 3. Ordem de execução

| Lote | Itens | Testes |
|---|---|---|
| L1 | 1, 2, 4, 7, 16, 6, 20, 21 | unitário + navegador (nova obra por papel, confirmações, toasts) |
| L2 | 8, 9, 10, 11, 12 | integração membros (reativar, vaga, e-mail pendente, duplicado) + navegador equipe |
| L3 | 13, 14, 15, 17, 18, 19 | integração fornecedores/grants + navegador obra |
| Virada | 22 | conferência no site publicado |

Cada lote: tsc, 490+ unitários, integração afetada, navegador afetado; no fim, a varredura completa de xgestão + admin.
