# Verificação visual — PARTE 4 (sem navegador nesta sessão)

Todo o código novo da PARTE 4 (A) passou por `next build` + `tsc --noEmit` +
`eslint` limpos, e a lógica de servidor foi exercitada via build/seed/e2e — mas
**nenhuma tela foi vista de verdade** (sem navegador disponível nesta sessão). Esta
lista é especificamente pra pegar problema visual/UX que só aparece olhando a tela,
não erro de compilação. Rode `npm run seed:demo` antes (credenciais em
`docs/roteiro-demo.md`).

## 1. `/admin` — botão do job de casamento

- [ ] O card "Job de casamento (E5)" aparece **antes** do card de auditoria, acima
      das listas de lotes/fornecedores — confirme que a ordem visual faz sentido
      (ação mais "ativa" primeiro, verificação depois)
- [ ] Clique "Executar agora": o botão deve desabilitar e mostrar "Executando..."
      enquanto a requisição está em voo (pode ser rápido demais pra ver contra o
      banco local — mais perceptível contra o Supabase, pela latência medida)
- [ ] Depois de completar, aparece a caixa com "Lotes CANDIDATO criados: N" e
      "Descartados por capacidade do hub: N" — confirme que o texto não quebra o
      layout do card quando N tem 2+ dígitos
- [ ] Se não houver nada pra casar (caso comum, depois do seed já ter casado tudo),
      a mensagem "Nenhum lote criado — sem intenção e disponibilidade suficientes..."
      deve aparecer — confira que não parece um erro (cor neutra, não vermelha)
- [ ] Clique de novo rapidamente várias vezes (10+) pra forçar um 429 — a mensagem
      de rate limit deve aparecer no lugar do resultado, em vermelho
      (`text-destructive`), sem quebrar o card

## 2. `/fornecedor/lotes` (lista) — confirmar/recusar

- [ ] O lote `CANDIDATO` do seed mostra os botões "Confirmar" e "Recusar" lado a
      lado, com espaçamento consistente com o resto do card
- [ ] Clique "Confirmar": o botão mostra "Confirmando..." e desabilita; ao
      completar, a página é redirecionada pra `/fornecedor/lotes` (lista) — confirme
      que o lote não aparece mais com os botões de CANDIDATO (já é `ABERTO`)
- [ ] Force um erro (ex: clique "Confirmar" duas vezes rápido em abas diferentes, ou
      num lote que já não é mais `CANDIDATO`) — a mensagem de erro
      (`TRANSICAO_INVALIDA`, "Esta ação não é mais válida...") deve aparecer embaixo
      do par de botões, sem redirecionar
- [ ] Os lotes em outros status (`ABERTO`, `FECHADO`, etc.) **não** devem mostrar
      nenhum botão de confirmar/recusar — só o link "Ver detalhes e ações"

## 3. `/fornecedor/lotes/[id]` (detalhe) — cada status

Veja um lote de cada estado (os IDs saem do próprio `seed:demo`):

- [ ] **ABERTO**: card "Status: Aberto" + botão único "Fechar lote". Clique — status
      muda pra "Fechado" na mesma tela (ela recarrega sozinha) e o card de custo
      total passa a mostrar um valor em R$ (não mais "ainda não definido")
- [ ] **FECHADO**: dois botões lado a lado — "Despachar" (neutro) e "Marcar não
      despachado" (vermelho/destructive, pra ficar visualmente claro que é o
      caminho de cancelamento). Confirme que o contraste entre os dois é óbvio
      (não parecem a mesma ação)
- [ ] **DESPACHADO**: botão único "Confirmar entrega". Depois de clicar, o card de
      Repasse (abaixo) deve passar a mostrar um valor e status "Aguardando
      liberação" ou "Liberado"
- [ ] **ENTREGUE** e **CANCELADO**: **nenhum botão de ação** deve aparecer — são
      estados terminais (`TransicoesLote` retorna `null`). Confirme que não fica um
      espaço vazio estranho onde os botões estariam
- [ ] Em qualquer status, o título "Status: X" deve usar o rótulo em português
      (`STATUS_LOTE_LABEL`, ex: "Fechado", não o enum crú `FECHADO`)

## 4. SSE — toast aparecendo de verdade

- [ ] Com `/fornecedor/lotes` ou `/lotes` aberto numa aba, dispare uma transição
      (fechar/despachar/etc.) *do mesmo usuário* noutra aba ou via curl — um toast
      deve aparecer no canto inferior direito da PRIMEIRA aba, sem precisar
      recarregar (ver `components/eventos/notificacoes-lote.tsx`)
- [ ] O toast desaparece sozinho depois de ~10s
- [ ] Teste o cenário de erro de conexão: pare o backend por alguns segundos com a
      aba aberta — depois de 3 erros consecutivos do `EventSource`, deve aparecer o
      aviso "sessão pode ter expirado, atualize a página"

## 5. Consistência visual geral (herdada, não nova)

A PARTE 4 reusa os componentes `Card`/`Button` já existentes — não deveria haver
nada visualmente "novo" além dos botões em si. Ainda assim, confira:

- [ ] Espaçamento entre os botões de transição e o texto de erro abaixo deles é
      igual ao padrão já usado em `AderirForm`/`VerificarAuditoriaButton` (mesmo
      `gap`/tamanho de fonte pra mensagem de erro)
- [ ] Em telas pequenas (mobile), os dois botões lado a lado (confirmar/recusar,
      despachar/marcar não despachado) não quebram o layout do card nem ficam
      cortados

## Se algo estiver errado

Qualquer um dos itens acima que falhar é um bug real de UI, não um problema de
lógica de servidor (essa parte já foi exercitada via `next build`/e2e) — relate o
item específico e a tela, que a correção é pontual (CSS/JSX), sem precisar revisar
a lógica das Server Actions de novo.
