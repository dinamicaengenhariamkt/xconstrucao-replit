# XG59: links públicos, detalhes da obra, equipe na obra e acabamento visual

> Status: **aprovado em 01/01/2027**, em implementação no Replit, sem commit. Decisões: Cancelar neutro em todo o xgestão; vermelho só para apagar ou tirar acesso; link Desativar (fica na lista, Reativar) e Excluir (sai da lista); admin recebe o mesmo acabamento onde usar o mesmo componente; todos os ajustes primeiro, testes no fim. Só xgestão (nunca marketplace).
> Origem: teste do Ramon na tela de detalhes da obra e na Equipe, depois da XG58.

## 0. Teste real de pagamento (operação, sem código)

- O Asaas não aceita cobrança de cartão abaixo de R$ 5,00, então R$ 1 não passa.
- O preço vem do banco (tabela planos). Não há tela de edição: o Ramon roda o UPDATE no banco de produção pelo Replit. Sem código e sem publicar:
  1. Ramon muda o Basic de R$ 99 para R$ 5 (UPDATE planos SET valor_mensal = 5 WHERE persona = xgestao AND tier = basic).
  2. Assina com e-mail novo e cartão real.
  3. Claude confere o webhook (token de produção) e a ativação.
  4. Volta o Basic para R$ 99.
  5. Estorno da cobrança e exclusão da assinatura no Asaas (com OK do Ramon).
- Enquanto durar, qualquer visitante vê o Basic a R$ 5 (feriado: aceito pelo Ramon). Assinaturas existentes não mudam: o valor delas fica no Asaas.

## 1. Links públicos

| # | Item | Como fica |
|---|---|---|
| 1.1 | Modal "Compartilhar" na vertical | No computador, largo (`max-w-4xl`), em 2 colunas: à esquerda os links da obra (abas por público); à direita "O que o cliente vê" (seções) e validade. No celular segue em 1 coluna. |
| 1.2 | "Revogar" sem explicação | Tooltip: "Desliga este link para sempre. Quem tiver o endereço não consegue mais abrir. O histórico fica guardado." |
| 1.3 | Detalhes da obra: só "Copiar" por link | Cada link ganha **Desativar/Reativar** (temporário, mesmo endereço, fica na lista) e **Excluir** (vermelho, com confirmação; vira revogado, some da lista e preserva o histórico). |
| 1.4 | Desativar manual | Nova situação do link, separada da pausa por troca de plano. O link desativado mostra ao visitante "Este link está desativado pelo responsável da obra". Desativado não conta no teto de links ativos do plano. |

## 2. Detalhes da obra

| # | Item | Como fica |
|---|---|---|
| 2.1 | "Salvar" sempre ligado | Desligado até mudar algum campo; desfazer a mudança desliga de novo. |
| 2.2 | Cores dos botões (padrão em todo o xgestão) | Ação principal na cor da marca; **Cancelar neutro** (contorno cinza); vermelho só para o que apaga ou tira acesso (Excluir, Revogar, Desativar, Tirar acesso, Cancelar assinatura). |
| 2.3 | Excluir obra | Já pede o nome da obra. Passa a pedir **motivo obrigatório**: Obra duplicada; Cadastrada por engano ou teste; Cliente desistiu ou cancelou; Obra concluída fora do sistema; Outro (texto obrigatório). Comentário opcional nos demais. |
| 2.4 | Admin vê as exclusões | O motivo vai para a auditoria (`obras.delete`). No admin: detalhe do assinante com "Obras excluídas" (nome, data, quem, motivo) e, no Engajamento, total de exclusões por motivo no período. |

## 3. Equipe e colaboradores na obra

| # | Item | Como fica |
|---|---|---|
| 3.1 | "Escolher da equipe" abre outra janela | Resolvido dentro do próprio "Adicionar membro": aba **Equipe da empresa** lista todos, com "Já nesta obra" (trocar Vê/Edita ou tirar) e "Disponíveis" (escolher Vê ou Edita e incluir). Gestor aparece como "Acessa todas as obras". |
| 3.2 | Modal estreito | No computador, largo e em 2 colunas, com abas: **Equipe da empresa**, **Fornecedor cadastrado**, **Novo contato**. No celular, 1 coluna. |
| 3.3 | Fornecedor escolhido não sai | Botão "x" para limpar a escolha. |
| 3.4 | Campos | Conferir contato da obra x convite da Equipe x fornecedor, e alinhar nomes e ordem (nome, função, telefone, e-mail, empresa). |
| 3.5 | Seção sem destaque | Uma seção só, com chips de filtro e contadores coloridos (Todos · Equipe com login · Fornecedores e contatos; ativos em verde), cartões com avatar, papel e permissão, e estado vazio com ação. |

## 4. Tela Equipe

| # | Item | Como fica |
|---|---|---|
| 4.1 | **Defeito:** gestor aparece "sem obras vinculadas" | Gestor acessa todas as obras e não tem vínculo por obra. O cartão passa a dizer "Acessa todas as obras" e o editar esconde a escolha de obras para gestor, com essa explicação. |
| 4.2 | Cartão de vagas sem graça | Barra de uso "2 de 5 vagas", chips "Você (titular)", "N ativos", "N convites pendentes" e a frase "Desativados não ocupam vaga. Reative quando quiser." |
| 4.3 | Apagar pessoa | Fica para depois; por enquanto só desativar. |

## 5. Acabamento visual (xgestão)

- Um toque de cor nos pontos de decisão: chips de situação (verde ativo, âmbar pendente, cinza desativado), ícones com fundo suave e cabeçalhos de seção com ícone.
- Movimento leve: itens que entram e saem de lista deslizam (sem piscar), abas com indicador que desliza, modais com entrada suave. Respeita "reduzir movimento".
- Carregamento: skeleton no lugar de "Carregando…" e dados antigos mantidos na tela enquanto atualiza.

## Lotes

| Lote | Itens |
|---|---|
| L1 | 1.1 a 1.4, 2.1, 2.2 |
| L2 | 2.3, 2.4, 4.1, 4.2 |
| L3 | 3.1 a 3.5, 5 |

Cada lote: tsc, unitários, integração e navegador dos fluxos tocados; no fim, varredura de xgestão e admin.
