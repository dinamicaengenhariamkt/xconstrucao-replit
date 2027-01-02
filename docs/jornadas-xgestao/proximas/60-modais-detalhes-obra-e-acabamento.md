# XG60 — Modais largas, detalhes da obra reorganizados e acabamento de equipe, fornecedores e capa

Status: **proposta** (01/01/2027), aguardando o OK do Ramon. Regra de testes: por lote, tsc + unitários + testes dos fluxos tocados; regressão completa só no fechamento da leva (ver README).

Escopo: xgestão e admin do xgestão (quando o componente for o mesmo ou parecido). Marketplace não muda: tudo que é compartilhado fica atrás de `obra.isObraPropria` ou de prop só do xgestão.

## 1. Padrão visual (vale para tudo abaixo)

| Item | Regra |
|---|---|
| 1.1 Modal no computador | Formulário com mais de ~5 campos vira 2 colunas a partir de `lg` (largura `lg:max-w-3xl`/`4xl`); campos longos (observação, lista de obras) ocupam as 2. No celular, 1 coluna como hoje. |
| 1.2 Cartão grande com degradê | O estilo do "Vagas do plano" (degradê diagonal suave da cor primária, borda fina, sombra leve) vira um componente `CartaoDestaque` e é usado nos cartões grandes: Detalhes da obra, Equipe e colaboradores, Localização, Links públicos. Intensidade baixa para não brigar com o conteúdo. |
| 1.3 Hover de cartão | Um só padrão para cartões clicáveis: sobe 2px, sombra maior, faixa colorida no topo (`border-top`) e, quando leva a algum lugar, uma seta que aparece. Mesmo padrão no dashboard (Visão geral), Minhas obras, detalhes da obra, equipe e fornecedores. |
| 1.4 Troca de filtro/aba sem piscar | Lista filtrada troca com fade curto (150 ms) e itens entram/saem deslizando (`AnimatePresence` + `layout`); respeita "reduzir movimento". |
| 1.5 Botões de ação em cartão | Mesmo conjunto em Equipe e Fornecedores: Editar (lápis, neutro), Desativar (ícone de pausa, âmbar), Reativar (ícone de play, verde), Excluir/Remover (lixeira, vermelho). Ícone + texto no computador, só ícone com tooltip no celular. |
| 1.6 Textos | "Tirar acesso" vira **"Remover acesso"** em todo o xgestão. |

## 2. Modais (varredura)

- 2.1 Inventário de todas as modais do xgestão e do admin do xgestão, classificadas em: já larga / precisa de 2 colunas / fica estreita (confirmações curtas).
- 2.2 Primeira leva de 2 colunas: Editar/Convidar pessoa (Equipe), Novo/Editar fornecedor, Editar informações da obra, Editar localização, Nova obra, Adicionar/Editar membro na obra (já feito no XG59, revisar), e as equivalentes do admin.
- 2.3 Confirmações curtas (excluir, desativar) continuam estreitas, com o botão de perigo em vermelho e Cancelar neutro.

## 3. Equipe (tela)

- 3.1 Filtros Todos/Ativos/Convite pendente/Desativados trocam com fade (1.4).
- 3.2 **Reativar sem vaga**: antes de chamar a API, o cartão confere as vagas. Sem vaga, abre "Equipe completa (5 de 5)" com a lista dos ativos e um botão "Desativar" ao lado de cada um; ao liberar a vaga, o botão "Reativar Fulano" habilita ali mesmo. Também mostra "Ver planos" para quem quer mais vagas. A API já recusa com 409 (continua sendo a garantia).
- 3.3 Cartões de pessoa com o hover e os botões do padrão 1.5.

## 4. Fornecedores (tela)

- 4.1 Botões iguais aos da Equipe (1.5) e hover no cartão.
- 4.2 **Desativar fornecedor que está em obras**: a confirmação lista as obras ("Está em: Obra A, Obra B" ou "em 6 obras", com as 3 primeiras). Desativar tira o fornecedor das escolhas novas; nas obras ele continua como está, com o histórico. (Ver decisão D2.)
- 4.3 Excluir continua só para fornecedor sem vínculo; com vínculo, a tela sugere desativar.

## 5. Equipe e colaboradores na obra

- 5.1 Hover nos cartões das duas abas.
- 5.2 Cartão do **dono/empresa responsável**: sem Editar nome da empresa por aqui, sem Desativar e sem Remover. O menu de 3 pontos some; no lugar, selo "Responsável" e um tooltip "É o titular do plano. Dados em Configurações > Minha empresa".
- 5.3 Cartão de contato que veio do cadastro de fornecedores ganha o selo **"Fornecedor"**. Editar esse contato na obra também atualiza o cadastro do fornecedor, com o aviso "Também atualiza o cadastro de fornecedores" no modal. (Ver decisão D1.)
- 5.4 Aba "Equipe da empresa":
  - ícone de informação em "Disponíveis": "Pessoas da sua equipe que ainda não acessam esta obra";
  - tooltips em **Vê** ("Vê tudo da obra, sem alterar nada") e **Edita** ("Vê e registra: etapas, fotos, diário, ocorrências…");
  - "Remover acesso" com tooltip;
  - gestor: selo "Todas as obras" com tooltip "Gestor acessa e edita todas as obras. Para mudar, troque o papel em Equipe";
  - **"Ver detalhes"**: clicar no cartão abre um painel lateral com nome, papel, e-mail, situação, desde quando e as obras que acessa, com o link "Abrir em Equipe".
- 5.5 Aba "Novo contato ou fornecedor":
  - texto no topo: "Contatos da obra que **não entram no sistema**: cliente, arquiteto, prestador, fornecedor de material. Você guarda telefone, e-mail e contrato; eles não recebem login.";
  - "Adicionar membro" desabilitado até haver nome preenchido; volta a desabilitar se apagar;
  - tooltip em "Salvar no cadastro de fornecedores": "Fica disponível para escolher em outras obras. Desmarcado, vale só para esta obra".
- 5.6 Convidar pessoa nova da equipe continua na tela Equipe (decisão do Ramon); a aba só aponta para lá.

## 6. Capa da obra

- 6.1 Botão: "Adicionar capa" sem capa; "Editar capa" com capa.
- 6.2 No modal: "Enviar nova capa" vira "Substituir capa"; "Remover capa" em vermelho com confirmação.
- 6.3 **Bug do "Ajustar enquadramento"**: a foto fica em outro domínio (armazenamento R2) e o recorte precisa de permissão de CORS. Hoje o armazenamento só libera `https://xconstrucao.com.br`; no endereço de desenvolvimento a foto não abre e aparece "Não foi possível abrir esta foto". Correção: incluir na regra de CORS do bucket o domínio de desenvolvimento do Replit e o servidor local de teste (`127.0.0.1:3010`). Isso também destrava os testes de envio de arquivo que falham só no servidor local. Plano B no código: se a imagem falhar, buscar pelo próprio site (rota que devolve a capa) e recortar a partir dela. (Ver decisão D4.)
- 6.4 Minhas obras: a imagem do cartão ganha skeleton até carregar (hoje o cartão aparece e a foto fica branca) e entra com fade.

## 7. Detalhes da obra (reorganização)

Ordem nova no computador:

1. **Detalhes da obra** (cartão grande, 1.2), com "Editar informações" e "Excluir obra" lado a lado no canto superior direito. Os links públicos saem daqui.
2. **3 cartões clicáveis** onde hoje ficam os links: Prazo da obra, Problemas abertos, Equipe da obra. Hover do padrão 1.3 com seta; ao clicar, rolagem suave até o destino e troca de aba:
   - Prazo da obra → abas, **Cronograma** (ver D3);
   - Problemas abertos → abas, **Ocorrências** (com zero, a aba mostra "Nenhum problema registrado", como hoje);
   - Equipe da obra → seção Equipe e colaboradores, aba **Equipe da empresa** (para quem não é dono, a aba Contatos).
   - Os demais cartões de indicador (progresso, atraso) seguem como estão, só com o hover novo.
3. Abas (Etapas, Cronograma, …) como hoje.
4. Equipe e colaboradores.
5. **Localização da obra | Links públicos** lado a lado (50/50) no computador e no iPad deitado; empilhados no celular. O cartão de links usa o mesmo cabeçalho do de Localização: título "Links públicos", contagem "2 ativos", Copiar/Desativar/Excluir por link e "Gerenciar links".

## 8. Dashboard e cartão de obra (mini facelift)

- 8.1 O cartão de obra (Visão geral e Minhas obras) ganha o hover 1.3, a capa com skeleton (6.4), chip de etapa com cor e uma linha de progresso mais visível.
- 8.2 Os cartões de indicador da Visão geral usam o mesmo `KpiCardShell` dos detalhes, com hover igual.

## 9. Sugestões minhas (entram se o Ramon aprovar)

- 9.1 Cabeçalho da obra "grudado" ao rolar no computador (nome + etapa + ações), para não perder o contexto nas páginas longas.
- 9.2 Tooltip no chip de etapa/status da obra explicando o que significa ("Planejamento: obra criada, sem etapa iniciada").
- 9.3 Datas relativas com a data completa no tooltip ("há 3 dias" → "29/12/2026 14:10") em diário, ocorrências e timeline.
- 9.4 Estado vazio com ação em todas as abas da obra ("Nenhuma foto ainda" + botão "Enviar fotos").
- 9.5 Foco visível (anel da cor primária) em todos os botões e cartões clicáveis, para teclado e acessibilidade.

## Decisões pendentes

- **D1** Editar contato-fornecedor na obra atualiza o cadastro do fornecedor também? Proposta: sim, com aviso.
- **D2** Desativar fornecedor que está em obras: só tira das escolhas novas (proposta) ou também o retira das obras?
- **D3** Cartão "Prazo da obra" leva para Cronograma (proposta) ou Timeline?
- **D4** Pode incluir o domínio de desenvolvimento e o servidor local de teste na regra de CORS do bucket R2 (só acrescenta origens; produção não muda)?
- **D5** Quais sugestões da seção 9 entram?

## Lotes

| Lote | Conteúdo |
|---|---|
| L1 | Padrão visual (1.2–1.6), Equipe (3), Fornecedores (4) |
| L2 | Equipe na obra (5), capa (6) |
| L3 | Detalhes da obra (7), dashboard e cartão de obra (8), sugestões aprovadas (9) |
| L4 | Modais (2) em 2 colunas, xgestão e admin |

## Testes

- Unitários: regra de "tem vaga para reativar", texto/lista de obras do fornecedor, fluxos das janelas novas (catálogo `fluxos.ts`).
- Integração: reativar sem vaga (409 com mensagem), desativar fornecedor com vínculo (lista de obras na resposta), editar contato-fornecedor atualiza o cadastro (se D1), dono não pode ser removido/desativado pela obra.
- Navegador: reativar com equipe cheia (diálogo e liberação), cartões de KPI rolando e trocando de aba, links ao lado da Localização, aba Equipe da empresa com tooltips e "Ver detalhes", Adicionar membro desabilitado sem nome, capa com "Editar capa" e enquadramento (depois do D4), celular e computador.
