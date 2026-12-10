# D-B — Formação de Lote por Casamento

**Data:** 12/11/2026  
**Aprovado por:** João de Lima Paiva

## Decisão

O lote não é criado diretamente pelo comprador. Existe um ciclo em duas etapas:

1. **Comprador** registra `IntencaoCompra` (produto desejado, hub de destino, quantidade, validade)
2. **Fornecedor** declara `DisponibilidadeFornecedor` (produto × hub, quantidade min/max, vigência)
3. **Job de casamento** (E5) cruza intenções ativas × disponibilidades vigentes → cria `Lote` como `CANDIDATO`
4. **Fornecedor confirma** o lote candidato → status muda para `ABERTO`
5. Compradores aderem ao lote `ABERTO`

## Regras de DisponibilidadeFornecedor

- Apenas 1 disponibilidade vigente por vez, por `(produtoId, fornecedorId, hubLogisticoId)`
- Implementado via `@@unique` parcial `WHERE "vigenciaFim" IS NULL`
- **Sem DELETE**: encerrar disponibilidade definindo `vigenciaFim` (histórico preservado)
- Leitura restrita: dono (fornecedor) + `app_service`

## Status do Lote

```
CANDIDATO → (fornecedor confirma) → ABERTO → (pagamento) → FECHADO
                                            ↘ (cancelamento) → CANCELADO
                                                               com MotivoCancelamento
FECHADO → (entrega) → ENTREGUE
```

## MotivoCancelamento (enum)

- `FORNECEDOR_NAO_DESPACHOU` — libera avaliação
- `DEMANDA_INSUFICIENTE`
- `EXPIRACAO_SEM_CONFIRMACAO`
- `ADMIN_OVERRIDE`

## Impacto no banco

- Nova tabela `IntencaoCompra`
- Status `CANDIDATO` adicionado ao enum de status de `Lote`
- Endpoint `POST /lotes/:id/confirmar` (fornecedor)
- Job E5 (serviço NestJS com cron)

## Referência no TCC

Seção de Arquitetura — Fluxo de formação de lote.
