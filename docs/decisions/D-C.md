# D-C — Unidades Comerciais

**Data:** 23/11/2026  
**Aprovado por:** João de Lima Paiva

## Decisão

O sistema opera em **unidades comerciais** do produto (caixa, saca, fardo, etc.), não em m³. O volume em m³ é sempre calculado quando necessário, nunca armazenado.

## Mudanças no schema

### Produto
| Campo | Situação | Tipo | Restrição |
|-------|----------|------|-----------|
| `unidadeComercial` | novo | String | NOT NULL |
| `pesoPorUnidadeKg` | novo | Decimal | NOT NULL, CHECK > 0 |
| `volumePorUnidadeM3` | novo | Decimal | NOT NULL, CHECK > 0 |
| `precoPorUnidade` | renomeado de `unitPrice` | Decimal | NOT NULL, CHECK > 0 |

### DisponibilidadeFornecedor
| Campo antigo | Campo novo | Semântica |
|-------------|-----------|-----------|
| `quantidadeMinimaM3` | `quantidadeMinima` | contagem em unidade comercial |
| `quantidadeMaximaM3` | `quantidadeMaxima` | contagem em unidade comercial |

### PedidoLote
| Campo antigo | Campo novo | Semântica |
|-------------|-----------|-----------|
| `volumeM3` | `quantidade` | contagem em unidade comercial |

## Cálculo de volume

```
volume_total_m3 = quantidade * produto.volumePorUnidadeM3
```

Este cálculo ocorre:
- Na camada de serviço do backend (NestJS), não no banco
- No OE1 (Python), para cálculo de capacidade de veículo

## Motivação

Empreendedores da Amazônia comercializam por unidade natural do produto (caixa de 24 unidades, saca de 50kg, etc.). Exibir m³ na interface é contra-intuitivo e propenso a erros de entrada.

## Referência no TCC

Seção de Modelagem de Dados — entidade Produto.
