# D-D — Avaliação Verificada

**Data:** 23/11/2026  
**Aprovado por:** João de Lima Paiva

## Decisão

A avaliação do fornecedor é **verificada** — só é possível avaliar um fornecedor se existe um `PedidoLote` concluído que justifica a avaliação. Isso evita avaliações falsas.

## Mudanças no schema

### Avaliacao
- `pedidoLoteId`: FK única para `PedidoLote` (uma avaliação por pedido)
- Trigger `fn_avaliacao_requer_entregue` (BEFORE INSERT OR UPDATE)

### Trigger fn_avaliacao_requer_entregue
```sql
-- search_path = public, pg_temp (proteção contra tabelas temporárias maliciosas)
-- Permite avaliação APENAS quando o lote do pedido está em:
--   ENTREGUE ou FORNECEDOR_NAO_DESPACHOU
-- Caso contrário: RAISE EXCEPTION
```

## Enum MotivoCancelamento

```sql
CREATE TYPE "MotivoCancelamento" AS ENUM (
  'FORNECEDOR_NAO_DESPACHOU',    -- único que libera avaliação
  'DEMANDA_INSUFICIENTE',
  'EXPIRACAO_SEM_CONFIRMACAO',
  'ADMIN_OVERRIDE'
);
```

## Fluxo de avaliação

```
Lote ENTREGUE → comprador pode avaliar fornecedor
Lote CANCELADO (motivo = FORNECEDOR_NAO_DESPACHOU) → comprador pode avaliar fornecedor
Qualquer outro status → trigger bloqueia INSERT em Avaliacao
```

## Motivação

Reputação sem verificação é suscetível a manipulação. O vínculo `pedidoLoteId UNIQUE` garante:
1. Apenas participantes de um pedido real podem avaliar
2. Cada pedido gera no máximo uma avaliação
3. Avaliações negativas por não-entrega são legítimas e rastreáveis

## Referência no TCC

Seção OE4 — Sistema de Reputação.
