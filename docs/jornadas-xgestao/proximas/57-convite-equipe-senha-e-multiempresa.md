# 57 — Convite da equipe: tela de senha, "Nova obra" do membro e quem já tem conta

> Status: Fase A em implementação (30/12/2026). Fase B (quem já tem conta / várias empresas) planejada para depois do MVP.
> Escopo: só xgestão. Marketplace não muda.

## 1. Contexto

Teste do dono em 30/12, convidando um funcionário:

1. A tela **Defina sua senha** (`app/definir-senha-inicial/page.tsx`) é um cartão cinza sem logo. Mostra só "Força: média", e ao salvar recusa com "A senha precisa combinar pelo menos três dos critérios". A pessoa só descobre a regra depois de errar.
2. O membro clica em **Nova obra** e recebe "Complete seu perfil antes da primeira obra: CEP, endereço". O perfil cobrado é o **da empresa do dono** (`/api/xgestao/perfil-status` lê `empreiteiras` pelo `empreiteiraId` do dono). O membro não tem como editar esses dados, então fica num beco sem saída.
   - O **colaborador** nem pode criar obra: a API responde 403 "Somente dono ou gestor pode criar obras". Mesmo assim, o botão aparece.
3. **Convidar alguém que já tem conta** é recusado com 409: "Este e-mail já possui uma conta. Não é possível mesclar contas automaticamente." Se a pessoa tem empresa própria, a mensagem é "já possui uma empresa própria".

## 2. Como é hoje (código)

| Ponto | Hoje |
|---|---|
| Convite | `convidarMembro` (`features/xgestao/equipe/server/member-service.ts`) **cria um usuário novo** e manda e-mail pelo Brevo (`sendPasswordSetupEmail`). Também devolve o link, para enviar pelo WhatsApp |
| Vínculo | tabela `xgestao_membros`, com índice **único por usuário** (`xgestao_membros_user_uniq`): 1 pessoa = no máximo 1 empresa |
| Acesso | `assertXgestaoUser` resolve **uma** empresa por usuário (dono **ou** membro) e o papel (`dono`, `gestor`, `colaborador`) |
| Critérios de senha | já existem em `PasswordStrengthMeter` (cadastro e redefinir senha), com barra e lista de critérios |

## 3. Proposta

### Fase A — antes de abrir para o grupo (pequena, baixo risco)

**A1. Tela "Defina sua senha" com a cara do site**
- Mesmo layout da tela **Redefinir senha** (`app/reset-senha`): fundo do site, logo XConstrução no topo, cartão arredondado e ícone. Sem menu de navegação, porque a página é só para isso.
- Texto: "Olá, {nome}! {dono} convidou você para a equipe da {empresa} no xgestão. Crie sua senha para entrar."
- Trocar "Força: média" pelo `PasswordStrengthMeter`: barra e lista de critérios marcando ✓ enquanto a pessoa digita. O botão "Salvar senha" só libera quando a regra é cumprida.
- Link vencido ou já usado: mensagem clara e "Peça um novo convite ao responsável".
- Depois de salvar, entrar direto, sem passar de novo pelo login, se o fluxo de sessão permitir com segurança. Senão, ir ao login com o e-mail já preenchido.

**A2. "Nova obra" conforme o papel**

| Papel | Painel e lista de obras |
|---|---|
| Dono | igual hoje: "Nova obra" e, se faltar dado, "Complete seu perfil" |
| Gestor | "Nova obra". Se faltar dado **da empresa**: "Os dados da empresa estão incompletos. Peça ao responsável ({nome}) para completar em Configurações > Minha empresa", sem formulário |
| Colaborador | sem "Nova obra". No painel vazio: "Você ainda não foi incluído em nenhuma obra. Quando o responsável liberar, ela aparece aqui", e o botão "Ver minhas obras" |

- `perfil-status` passa a devolver o `papel` e o nome do responsável.
- Testes: navegador para os 3 papéis e integração do 403 do colaborador (já existe), além do texto novo.

**A3. Convite por e-mail**
O convite **já sai por e-mail** (Brevo) e também gera o link para o WhatsApp. O consumo é pequeno: 1 e-mail por convite e por reenvio. Proposta: manter os dois.

### Fase B — quem já tem conta (depois do MVP)

**Objetivo:** convidar para a equipe alguém que já usa a plataforma, inclusive quem tem plano e empresa própria. A pessoa continua com as obras dela e passa a ver também as obras que o dono liberou.

**Como funcionaria**
1. O dono convida pelo e-mail. Se a conta já existe, **não se cria usuário novo**: vai um convite "Fulano chamou você para a equipe da Empresa X", com os botões **Aceitar** e **Recusar**, dentro do sistema e por e-mail. Nunca entra sem aceite.
2. Depois de aceitar, um **seletor de empresa** no topo: "Minha empresa" e "Empresa X (equipe)". Cada empresa abre o próprio painel, com as obras, os limites e o plano **dela**. Nada se mistura.
3. Na empresa do outro, a pessoa tem o papel dado pelo dono (gestor ou colaborador) e só as obras liberadas. A vaga conta no plano **do dono**.
4. Sair da equipe ou ser removido não mexe na empresa própria.

**O que muda no sistema** (por isso fica para depois)
- Tirar o índice único `xgestao_membros_user_uniq`. Passa a valer 1 vínculo por empresa e por pessoa.
- `assertXgestaoUser` e todas as rotas do xgestão passam a usar a **empresa ativa**, escolhida no seletor e guardada na sessão, em vez de "a empresa do usuário". É o ponto de maior risco: uma rota esquecida pode mostrar obra da empresa errada.
- Convite com estado "pendente de aceite", com o aceite feito pelo próprio convidado e logado.
- Avisos, e-mails e notificações dizendo de qual empresa são.
- Admin: mostrar que a pessoa é dona de uma empresa e membro de outra.
- Testes de isolamento: a pessoa A, dona da empresa A e membro da B, nunca vê dado da B fora do que foi liberado, nem a B vê dado da A.

**Tamanho:** médio para grande, uns 3 a 5 lotes, com uma rodada de testes de isolamento só para isso.

**Enquanto não existir:** para chamar alguém que já tem conta, use outro e-mail dessa pessoa. Exemplo para Gmail: `nome+equipe@gmail.com` chega na mesma caixa e conta como e-mail novo.

## 4. Recomendação

- **Abrir o MVP agora**, com a Fase A pronta antes, porque é pequena e tira os dois tropeços que o grupo vai encontrar no 1º convite.
- **Fase B depois do MVP**, decidida com o retorno do grupo: quantas pessoas realmente já têm conta e são chamadas por outra empresa.

## 5. Perguntas para decidir

1. Fase A antes de abrir o grupo: sim ou não?
2. Na Fase A, o **gestor** pode criar obra? Hoje pode, pela regra da API. Manter?
3. Na Fase B, quem tem plano próprio e entra como membro de outra empresa ocupa vaga no plano de quem convidou? A proposta é sim.
