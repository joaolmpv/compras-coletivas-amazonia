<h1 align="center">Compra Coletiva B2B — Logística Amazônica</h1>
<p align="center">TCC2 (UFJ) — João de Lima Paiva · Orientador: Prof. Me. Thomaz F. S. Arnizant · Defesa: dezembro/2026</p>

> Plataforma full-stack funcional (não um produto em produção) para defesa de TCC:
> compra coletiva B2B para empreendedores da Amazônia Legal, com otimização de rotas
> de frete, banco de dados multi-ator auditável e reputação por análise de sentimento.
> Dados e cenários são simulados; os experimentos (OE1/OE4) são reproduzíveis — ver
> seção [Experimentos](#experimentos-oe1-e-oe4).

## O problema

A Região Norte do Brasil sofre com o chamado **"Custo Norte"**: isolamento geográfico
e fragmentação logística (forte dependência de transporte fluvial e aéreo) encarecem
o frete de pequenos empreendedores, que não têm escala para negociar condições
melhores sozinhos. Soluções informais de rateio de frete existem, mas sem otimização,
transparência ou um histórico de reputação confiável entre as partes.

## A solução

Compradores registram intenção de compra por produto × hub; fornecedores declaram
disponibilidade. Um job de casamento consolida essas intenções em lotes compartilhados
de frete; o fornecedor confirma; os compradores aderem; o rateio do custo é calculado
de forma transparente e auditável; ao final, avaliações alimentam um índice de
reputação do fornecedor.

## Objetivos específicos (OEs) — critério e resultado

| OE | O que foi implementado | Critério | Resultado |
|---|---|---|---|
| **OE1** | K-Means + Algoritmo Genético (Python/DEAP) pra decidir a composição dos lotes | Redução ≥15% no frete médio vs. `greedy_volume` calibrado (instâncias de 10/50/200 compradores) | **Não atingido** (honesto, não ajustado — ver [`docs/oe1-analise-v4_1.md`](./docs/oe1-analise-v4_1.md)). Atingido vs. `greedy_temporal` nas 3 instâncias |
| **OE2** | PostgreSQL + Prisma com RLS multi-ator (comprador/fornecedor/service/admin) | Tolerância zero a inconsistência de rateio; `test:rls` 100% | **Atingido** — 103/103 casos (local e Supabase), inclusive sob concorrência real (ver [`docs/e4-concorrencia.md`](./docs/e4-concorrencia.md)) |
| **OE3** | Next.js SSR com breakdown de rateio reproduzível pelo usuário | 2 de 3 usuários reproduzem o cálculo sem ajuda | **Atingido** |
| **OE4** | Análise de sentimento local (ONNX) + 4 métricas operacionais → índice de reputação | Correlação de Pearson ≥0,6 com qualidade real simulada | **Atingido** — r = 0,9428 (ver [`docs/oe4-parametros.md`](./docs/oe4-parametros.md)) |

O OE1 é reportado como resultado **honesto-negativo**: duas tentativas de tornar o
limiar de fechamento adaptativo (decisão D-A) pioraram o custo em relação à versão de
referência, e isso é documentado em vez de ajustado para bater o critério (ver
[`services/optimizer/PARAMETROS.md`](./services/optimizer/PARAMETROS.md)).

## Arquitetura — o que roda de verdade

```mermaid
flowchart LR
    User["Comprador / Fornecedor / Admin"] --> Web["apps/frontend — Next.js 16<br/>SSR, cookies httpOnly"]
    Web -->|"Server Actions / Route Handlers<br/>(JWT nunca chega no navegador)"| API["apps/backend — NestJS<br/>monolito modular"]
    API --> DB[("PostgreSQL 16<br/>RLS por ator + Prisma")]
    API -.->|"analise local, sem rede em runtime"| NLP["transformers.js (ONNX)<br/>sentimento (OE4)"]
```

**O que roda em runtime:** Next.js (frontend) → NestJS (backend, monolito modular) →
PostgreSQL com RLS (um role de banco por ator: `app_comprador`, `app_fornecedor`,
`app_service`, `app_admin`, `app_auth`) → análise de sentimento local (ONNX, sem
chamada de rede). Deploy real num projeto Supabase (ver
[`docs/deploy-supabase.md`](./docs/deploy-supabase.md)).

**O que NÃO roda em runtime** (honestidade de arquitetura, não lacuna a esconder):
- O algoritmo genético do OE1 (`services/optimizer/`) é um **experimento Python
  reproduzível**, executado isoladamente para gerar os resultados citados no TCC —
  o backend **nunca chama** esse código. `CasamentoService` (a lógica de formação de
  lote que roda na aplicação) é uma heurística TypeScript independente, verificada
  como **não equivalente** ao AG do OE1 (ver
  [`docs/oe1-vs-casamento-producao.md`](./docs/oe1-vs-casamento-producao.md)).
- **RabbitMQ não é usado** — nenhum serviço do repositório publica ou consome fila
  alguma. Não há `docker-compose` de RabbitMQ neste repositório.
- A API de linguagem natural do enunciado original (Google Cloud NL) foi trocada por
  um modelo ONNX local (`@huggingface/transformers`) — sem custo e sem dependência de
  rede em tempo de execução (ver histórico em
  [`docs/oe4-parametros.md`](./docs/oe4-parametros.md)).

## Como rodar — passo a passo

### Pré-requisitos

- Node.js 20+ e npm
- Docker (ou um PostgreSQL 16+ acessível de outra forma)
- Python 3.10+ (só pra reproduzir o experimento OE1 — não é necessário pra rodar a
  aplicação)

### 1. Clonar e instalar

```bash
git clone <este repositório>
cd compras-coletivas-amazonia
cd apps/backend && npm install
cd ../frontend && npm install
```

### 2. Banco de dados local

```bash
docker compose up -d   # sobe o Postgres local (tcc_postgres, porta 5433)
```

### 3. Variáveis de ambiente

Cada app tem seu próprio `.env.example` — **não há `.env` compartilhado na raiz**.

```bash
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env.local
```

Edite `apps/backend/.env` (os valores locais já vêm comentados, prontos pra
descomentar — ver [`apps/backend/README.md`](./apps/backend/README.md) pros detalhes
de cada variável, incluindo as novas de rate limiting (E7) e as credenciais
pra apontar pro Supabase em vez do Docker local).

### 4. Migrations e papel do banco

```bash
cd apps/backend
npx prisma migrate dev
APP_BACKEND_PASSWORD='escolha-uma-senha' DIRECT_URL="$(grep ^DIRECT_URL .env | cut -d= -f2- | tr -d '"')" \
  bash scripts/provision-roles.sh
```

(a migration cria o role `app_backend` sem senha de propósito — o script acima é o
que torna o login no Postgres possível; sem ele, o backend não consegue abrir
conexão nenhuma)

### 5. Dados de demonstração

```bash
npm run start:dev &          # backend em localhost:3000
npm run seed:demo            # compradores, fornecedores, 1 lote em cada estado, admin
```

Credenciais e IDs gerados aparecem no final da saída do script — ver
[`apps/backend/README.md`](./apps/backend/README.md#seed-de-demonstração) e
[`docs/roteiro-demo.md`](./docs/roteiro-demo.md) pro passo a passo completo de uma
demonstração.

### 6. Frontend

```bash
cd apps/frontend
npm run dev    # localhost:3001
```

### 7. Testes

```bash
cd apps/backend
npm run test          # unit
npm run test:rls      # isolamento por role (precisa do Docker local rodando)
npm run test:e2e      # integração ponta-a-ponta
npm run lint && npx tsc --noEmit && npm run build

cd ../frontend
npm run lint && npx tsc --noEmit && npm run build
```

Detalhes de cada comando, variáveis de ambiente completas e como apontar pro
Supabase em vez do Docker local: [`apps/backend/README.md`](./apps/backend/README.md)
e [`apps/frontend/README.md`](./apps/frontend/README.md).

## Experimentos (OE1 e OE4)

**OE1 — otimização genética de lotes** (não roda na aplicação, só gera os resultados
citados no TCC):

```bash
cd services/optimizer
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python experimento_v4_1.py   # versão de referência mais recente (v4.1)
```

Parâmetros, premissas e o histórico causal de cada versão (v1 a v4.1, incluindo os
dois resultados negativos de D-A): [`services/optimizer/PARAMETROS.md`](./services/optimizer/PARAMETROS.md).

**OE4 — reputação por sentimento + métricas operacionais** (roda dados simulados
contra o banco real, local):

```bash
cd apps/backend
npm run oe4:seed          # gera 50 fornecedores simulados com parametro oculto de qualidade
npm run oe4:correlacao    # calcula a correlacao de Pearson entre o indice e a qualidade oculta
```

Detalhes e histórico de decisões (troca de API de sentimento, pesos do índice
composto): [`docs/oe4-parametros.md`](./docs/oe4-parametros.md).

## Estrutura do repositório

```
apps/
  backend/            # NestJS — API, Prisma, RLS, migrations, testes (ver README próprio)
  frontend/            # Next.js 16 (App Router), SSR (ver README próprio)
services/
  optimizer/           # OE1 -- experimento Python (K-Means + AG/DEAP), NAO chamado pelo backend
    PARAMETROS.md       # fonte/premissa de cada parâmetro, histórico v1-v4.1
    resultados/
docker-compose.yml      # Postgres local (tcc_postgres) -- unico servico de infra usado
docs/
  decisions/            # D-A.md ... D-E.md -- decisoes de design imutaveis
  deploy-supabase.md, e4-concorrencia.md, e6-auditoria.md, oe1-*.md, oe4-parametros.md
  oe1-vs-casamento-producao.md  # honestidade: o AG do OE1 != a heuristica em produção
  roteiro-demo.md       # passo a passo pra ensaiar a demonstracao da defesa
CLAUDE.md, DEVELOPMENT.md, AMBIENTE.md, ESTRUTURA.md  # historico do processo de desenvolvimento
```

## Documentação adicional

- [`CLAUDE.md`](./CLAUDE.md) — guia completo de regras, decisões de design e estado de
  implementação (a fonte mais atualizada do que já foi feito).
- [`DEVELOPMENT.md`](./DEVELOPMENT.md), [`AMBIENTE.md`](./AMBIENTE.md),
  [`ESTRUTURA.md`](./ESTRUTURA.md) — histórico do processo (roteiro original,
  preparação de ambiente, evolução da estrutura de pastas).
- [`docs/estado-final.md`](./docs/estado-final.md) — snapshot do estado final do
  projeto.

## Licença

MIT — veja [LICENSE](./LICENSE). Trabalho acadêmico desenvolvido para o TCC do curso
de Ciência da Computação (UFJ).
