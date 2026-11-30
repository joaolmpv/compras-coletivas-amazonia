// E5 (job de casamento) -- "constante configuravel", nao coluna no banco
// (decisao explicita do usuario em 28/11/2026): produto categoria
// PERECIVEL so agrupa intencoes criadas nos ultimos N dias.
export const PERECIVEL_JANELA_DIAS = 7;

// ALTO_VALOR: quantidadeMinima efetiva do fornecedor dobra (fator = 2),
// literal ao que foi pedido ("dobra").
export const ALTO_VALOR_FATOR_QUANTIDADE_MINIMA = 2;

// Limiar de preferencia por reputacao (mesma escala de Avaliacao.rating/
// Fornecedor.reputationScore, 1 a 5) -- usado no desempate GERAL entre
// candidatos disputando a capacidade do mesmo hub (CasamentoService.
// ordenarPorPrioridade), nao so pra ALTO_VALOR. Nunca um gate que
// rejeita um fornecedor sozinho -- so decide quem entra primeiro quando
// nao ha espaco pra todo mundo.
export const REPUTACAO_PREFERENCIAL_MINIMA = 4;
