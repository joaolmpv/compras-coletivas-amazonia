# D-E — Role app_admin

**Data:** 23/11/2026  
**Aprovado por:** João de Lima Paiva

## Decisão

O papel administrativo (`ADMIN`) usa o role `app_admin` no banco, configurado com **políticas RLS explícitas** — sem `BYPASSRLS`, sem `SUPERUSER`.

## Perfil do role

```sql
CREATE ROLE app_admin
  NOLOGIN
  NOSUPERUSER
  NOBYPASSRLS
  NOINHERIT;
```

## Escopo de acesso inicial

| Tabela | SELECT | INSERT | UPDATE | DELETE |
|--------|--------|--------|--------|--------|
| `Lote` | ✅ todas as linhas | ❌ | ✅ colunas `status`, `motivoCancelamento` apenas | ❌ |
| `PedidoLote` | ✅ todas as linhas | ❌ | ❌ | ❌ |

## RlsInterceptor — mapeamento para app_admin

```typescript
const PAPEL_PERMITIDO: Record<string, string> = {
  COMPRADOR: 'app_comprador',
  FORNECEDOR: 'app_fornecedor',
  ADMIN: 'app_admin',       // ← este
};
```

## Por que não BYPASSRLS?

BYPASSRLS concede acesso irrestrito a todas as tabelas — viola o princípio de menor privilégio. Se o token de um admin for comprometido, o atacante não deve ver `SessaoRefreshToken`, `Avaliacao` privada, etc. Admin só vê o que o escopo explícito permite.

## Ampliação futura (fora do TCC)

Escopo admin pode crescer por migration com política adicional. A estrutura permite isso sem mudar a lógica do interceptor.

## Referência no TCC

Seção de Segurança — Row Level Security e princípio de menor privilégio.
