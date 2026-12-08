-- Achado ao implementar o OE4: GRANT UPDATE ON "Fornecedor" TO app_fornecedor
-- (migration 20261111152103) era SEM lista de colunas -- ou seja, todas,
-- incluindo "reputationScore". A unica defesa contra o proprio fornecedor
-- escrever o proprio indice de reputacao era a camada de aplicacao
-- (AtualizarFornecedorSchema so aceita "name", ver src/catalogo/dto/
-- fornecedor.dto.ts) -- inconsistente com o padrao que este projeto usa
-- pra toda outra coluna calculada pelo backend (PedidoLote.costShare,
-- Avaliacao.sentimentScore): GRANT restrito por coluna, nao so o DTO.
-- A politica de linha (fornecedor_self_update) continua igual -- isto so
-- aperta QUAIS colunas, nao QUAL linha.
REVOKE UPDATE ON "Fornecedor" FROM app_fornecedor;
GRANT UPDATE ("name") ON "Fornecedor" TO app_fornecedor;
