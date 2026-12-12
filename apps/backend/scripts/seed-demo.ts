/**
 * Seed de DEMONSTRAÇÃO (PARTE 3) -- separado de OE1 (services/optimizer)
 * e OE4 (src/reputacao/seed-reputacao.ts): aquele dois são dados
 * SINTÉTICOS pra validar um experimento (nunca em produção, documentado
 * em docs/deploy-supabase.md seção 6). Este aqui é o oposto: dados
 * FICTÍCIOS mas REAIS no sentido de passar pelos mesmos caminhos que um
 * usuário de verdade passaria -- cadastro, login, criação de produto,
 * disponibilidade, intenção, o job de casamento de verdade, e as
 * transições de Lote via HTTP, exatamente como o app realmente funciona.
 * Isso é o que a tarefa pediu ("rodar o seed... passando pelos caminhos
 * que respeitam RLS e auditoria") -- qualquer linha de Lote/PedidoLote/
 * Pagamento/Repasse/LogAuditoria criada aqui foi criada pela MESMA
 * `RlsInterceptor`/`fn_registrar_auditoria` que protege o app inteiro,
 * não por um INSERT direto que pulasse a RLS.
 *
 * Duas excecões, documentadas, porque não existe (por desenho) nenhum
 * endpoint HTTP pra elas:
 *   1. HubLogistico — catálogo público, "sem escrita via API" (CLAUDE.md
 *      seção 5/E4 passo 4.2) — criado direto via Prisma (DIRECT_URL).
 *   2. Usuario ADMIN — não existe auto-cadastro de admin (decisão de
 *      produto, D-E) — criado direto via Prisma, mesmo padrão que os
 *      testes e2e já usam pra fixture de admin.
 *   3. O índice de reputação (OE4) também não tem endpoint HTTP ainda
 *      (ReputacaoService "sem controller ainda", decisão documentada) --
 *      chamado aqui do mesmo jeito que o script de experimento chama,
 *      direto, só pra popular um valor real pra demonstração (sem isso,
 *      o perfil do fornecedor sempre mostraria "ainda não calculado").
 *
 * IDEMPOTENTE: todo e-mail/document usa o prefixo DEMO_PREFIXO -- a
 * primeira coisa que o script faz é apagar (em cascata segura, FK-aware)
 * qualquer dado com esse prefixo antes de recriar. Rodar de novo não
 * duplica nada.
 *
 * Uso:
 *   1. Suba o backend de verdade apontando pro banco que quiser popular
 *      (local ou Supabase, conforme o .env):
 *        cd apps/backend && npm run start:dev
 *   2. Em outro terminal, rode o seed (aponta pro backend rodando):
 *        npx ts-node scripts/seed-demo.ts
 *      (ou SEED_API_URL=https://seu-backend se não for localhost:3000)
 *
 * Credenciais de demonstração — CLARAMENTE FICTÍCIAS (repositório é
 * público, ver docs/roteiro-demo.md para a lista completa com papéis):
 *   e-mail: <papel><n>.demo@example.com   senha: DemoTcc2026!
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { calcularReputacao } from '../src/reputacao/reputacao.service';

const API_URL = process.env.SEED_API_URL ?? 'http://localhost:3000';
const SENHA_DEMO = 'DemoTcc2026!';
const PREFIXO = 'DEMO';

function emailDemo(papel: string, n: number): string {
  return `${papel}${n}.demo@example.com`;
}
function documentoDemo(papel: string, n: number): string {
  return `${PREFIXO}-DOC-${papel.toUpperCase()}-${n}`;
}

type Resposta<T> = { status: number; body: T };

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Achado real (rodando o seed duas vezes seguidas): login/cadastro tem o
// limite ESTRITO do E7 (THROTTLE_AUTH_LIMIT, default 10/60s em produção
// -- este script nao afrouxa isso, de proposito, pra exercitar a API
// exatamente como ela e de verdade). Cadastrar 5 atores (3 compradores +
// 2 fornecedores), cada um com cadastro+login, fica perto do limite --
// rodar duas vezes em sequencia rapida passa dele. Retry com espera fixa
// (nao tenta ler Retry-After -- o backend nao envia esse header hoje,
// ThrottlerModule sem setHeaders) cobre o caso de reexecucao.
const TENTATIVAS_429 = 3;
const ESPERA_429_MS = 65_000; // janela padrao do throttle estrito (60s) + margem

async function chamar<T = unknown>(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {},
): Promise<Resposta<T>> {
  for (let tentativa = 1; tentativa <= TENTATIVAS_429; tentativa++) {
    const resposta = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    });
    if (resposta.status === 429 && tentativa < TENTATIVAS_429) {
      console.log(`[seed-demo] 429 em ${method} ${path} -- aguardando ${ESPERA_429_MS / 1000}s e tentando de novo (tentativa ${tentativa}/${TENTATIVAS_429})`);
      await esperar(ESPERA_429_MS);
      continue;
    }
    const texto = await resposta.text();
    const body = texto ? JSON.parse(texto) : undefined;
    if (!resposta.ok) {
      throw new Error(`${method} ${path} -> ${resposta.status}: ${texto}`);
    }
    return { status: resposta.status, body: body as T };
  }
  throw new Error(`${method} ${path} -> 429 persistente depois de ${TENTATIVAS_429} tentativas`);
}

async function cadastrarEFazerLogin(
  papel: 'comprador' | 'fornecedor',
  n: number,
): Promise<{ accessToken: string; perfilId: string; email: string }> {
  const email = emailDemo(papel, n);
  const document = documentoDemo(papel, n);
  const cadastro = await chamar<{ id: string }>('POST', `/auth/cadastro/${papel}`, {
    body: { name: `${papel === 'comprador' ? 'Comprador' : 'Fornecedor'} Demo ${n}`, document, email, senha: SENHA_DEMO },
  });
  const login = await chamar<{ accessToken: string }>('POST', '/auth/login', {
    body: { email, senha: SENHA_DEMO },
  });
  return { accessToken: login.body.accessToken, perfilId: cadastro.body.id, email };
}

/** Limpeza idempotente -- so remove linhas com o prefixo DEMO, em ordem
 * segura de FK (igual ao afterAll dos testes e2e). Roda ANTES de criar
 * qualquer coisa nova. */
async function limpar(prisma: PrismaClient): Promise<void> {
  const fornecedoresDemo = await prisma.fornecedor.findMany({ where: { document: { startsWith: PREFIXO } } });
  const compradoresDemo = await prisma.comprador.findMany({ where: { document: { startsWith: PREFIXO } } });
  const hubsDemo = await prisma.hubLogistico.findMany({ where: { name: { startsWith: `${PREFIXO} ` } } });
  const fornecedorIds = fornecedoresDemo.map((f) => f.id);
  const compradorIds = compradoresDemo.map((c) => c.id);
  const hubIds = hubsDemo.map((h) => h.id);

  await prisma.avaliacao.deleteMany({ where: { fornecedorId: { in: fornecedorIds } } });
  await prisma.pagamento.deleteMany({ where: { pedidoLote: { lote: { fornecedorId: { in: fornecedorIds } } } } });
  await prisma.repasse.deleteMany({ where: { fornecedorId: { in: fornecedorIds } } });
  await prisma.documentoSimulado.deleteMany({ where: { lote: { fornecedorId: { in: fornecedorIds } } } });
  await prisma.pedidoLote.deleteMany({ where: { lote: { fornecedorId: { in: fornecedorIds } } } });
  await prisma.intencaoCompra.deleteMany({ where: { compradorId: { in: compradorIds } } });
  await prisma.lote.deleteMany({ where: { fornecedorId: { in: fornecedorIds } } });
  await prisma.disponibilidadeFornecedor.deleteMany({ where: { fornecedorId: { in: fornecedorIds } } });
  await prisma.produto.deleteMany({ where: { fornecedorId: { in: fornecedorIds } } });
  await prisma.sessaoRefreshToken.deleteMany({
    where: { usuario: { email: { endsWith: '.demo@example.com' } } },
  });
  await prisma.usuario.deleteMany({ where: { email: { endsWith: '.demo@example.com' } } });
  await prisma.fornecedor.deleteMany({ where: { id: { in: fornecedorIds } } });
  await prisma.comprador.deleteMany({ where: { id: { in: compradorIds } } });
  await prisma.hubLogistico.deleteMany({ where: { id: { in: hubIds } } });

  console.log('[seed-demo] limpeza concluída (dados antigos com prefixo DEMO removidos, se existiam)');
}

async function main() {
  // DIRECT_URL (postgres, bypassa RLS) -- so pra hub/admin (sem endpoint
  // HTTP, ver cabeçalho), limpeza de fixtures, busca de lote por
  // produtoId (sem depender de visibilidade de role) e a chamada direta
  // de calcularReputacao. TUDO o resto (compradores, fornecedores,
  // produtos, disponibilidades, intenções, casamento, transições,
  // avaliação) passa pela API HTTP de verdade, nunca por este client.
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

  await limpar(prisma);

  // --- Hubs (sem endpoint HTTP -- ver cabeçalho) -----------------------
  // 4 hubs (nao so 1): mesmas 3 cidades do experimento OE1
  // (Manaus/Santarém/Belém, ver services/optimizer/) + um hub industrial/
  // urbano (Polo Industrial de Manaus -- citado no referencial teórico do
  // TCC) pra dar lugar pros produtos "não regionais" abaixo, voltados a
  // empresas/pequenos comerciantes, não só matéria-prima extrativista.
  const hub = await prisma.hubLogistico.create({
    data: {
      name: `${PREFIXO} Hub Manaus`,
      city: 'Manaus - AM',
      fixedDispatchCost: 150,
      variableCostPerM3: 12,
      capacityM3: 10_000, // generoso -- a demo nao precisa testar rejeicao por capacidade
    },
  });
  const hubBelem = await prisma.hubLogistico.create({
    data: {
      name: `${PREFIXO} Hub Belém`,
      city: 'Belém - PA',
      fixedDispatchCost: 180,
      variableCostPerM3: 14,
      capacityM3: 8_000,
    },
  });
  const hubSantarem = await prisma.hubLogistico.create({
    data: {
      name: `${PREFIXO} Hub Santarém`,
      city: 'Santarém - PA',
      fixedDispatchCost: 160,
      variableCostPerM3: 13,
      capacityM3: 6_000,
    },
  });
  const hubPim = await prisma.hubLogistico.create({
    data: {
      name: `${PREFIXO} Polo Industrial de Manaus`,
      city: 'Manaus - AM',
      fixedDispatchCost: 200,
      variableCostPerM3: 10,
      capacityM3: 15_000,
    },
  });
  console.log(`[seed-demo] 4 hubs criados (Manaus, Belém, Santarém, Polo Industrial de Manaus)`);

  // --- Admin (sem auto-cadastro -- ver cabeçalho) ----------------------
  const emailAdmin = 'admin.demo@example.com';
  await prisma.usuario.create({
    data: { email: emailAdmin, passwordHash: await argon2.hash(SENHA_DEMO), role: 'ADMIN' },
  });
  console.log(`[seed-demo] admin criado: ${emailAdmin}`);

  // --- Compradores e fornecedores (via HTTP -- RLS de verdade) --------
  // Sequencial, nao Promise.all -- cadastro+login tem o limite ESTRITO
  // do E7 (ver nota em chamar()); disparar os 5 de uma vez de proposito
  // bateria nele com mais facilidade ainda.
  const compradores: Array<{ accessToken: string; perfilId: string; email: string }> = [];
  for (const n of [1, 2, 3]) {
    compradores.push(await cadastrarEFazerLogin('comprador', n));
  }
  const fornecedores: Array<{ accessToken: string; perfilId: string; email: string }> = [];
  for (const n of [1, 2]) {
    fornecedores.push(await cadastrarEFazerLogin('fornecedor', n));
  }
  console.log(`[seed-demo] ${compradores.length} compradores + ${fornecedores.length} fornecedores cadastrados`);

  // --- Produtos (um por lote-alvo, pra cada ficar num par produto+hub
  // proprio -- CasamentoService casa por produtoId+hubId, entao produtos
  // diferentes = lotes independentes) -------------------------------
  const DEFINICAO_PRODUTOS = [
    { fornecedor: fornecedores[0], nome: `${PREFIXO} Farinha (candidato)` },
    { fornecedor: fornecedores[0], nome: `${PREFIXO} Castanha (aberto)` },
    { fornecedor: fornecedores[0], nome: `${PREFIXO} Açaí (fechado)` },
    { fornecedor: fornecedores[1], nome: `${PREFIXO} Peixe seco (despachado)` },
    { fornecedor: fornecedores[1], nome: `${PREFIXO} Óleo de copaíba (entregue)` },
    { fornecedor: fornecedores[1], nome: `${PREFIXO} Guaraná (cancelado)` },
  ];

  // Sequencial -- ver nota grande em chamar() e no cadastro dos atores:
  // DATABASE_URL usa connection_limit=1 (pooler-safe, decisao do D1)
  // nesta mesma transacao-por-requisicao do RlsInterceptor. Mais de uma
  // requisicao concorrente faz a(s) outra(s) esperar por essa UNICA
  // conexao, e o Prisma desiste depois do maxWait padrao (2s) --
  // "Transaction API error: Unable to start a transaction in the given
  // time" (achado real, rodando este script contra o Supabase de
  // verdade). Isso vale pra QUALQUER chamada HTTP concorrente nesta app,
  // nao so auth -- por isso TODO o resto do seed tambem e sequencial.
  const produtos: Array<{ id: string; fornecedor: (typeof fornecedores)[number]; nome: string }> = [];
  for (const { fornecedor, nome } of DEFINICAO_PRODUTOS) {
    const resposta = await chamar<{ id: string }>('POST', '/produtos', {
      token: fornecedor.accessToken,
      body: {
        name: nome,
        precoPorUnidade: 25,
        unidadeComercial: 'saco 25kg',
        pesoPorUnidadeKg: 25,
        volumePorUnidadeM3: 0.03,
      },
    });
    produtos.push({ id: resposta.body.id, fornecedor, nome });
  }
  console.log(`[seed-demo] ${produtos.length} produtos criados`);

  // --- Disponibilidade (fornecedor) + Intenção (comprador) por produto,
  // sempre no mesmo hub -- minimo baixo pra garantir match ------------
  for (const produto of produtos) {
    await chamar('POST', '/disponibilidades', {
      token: produto.fornecedor.accessToken,
      body: { produtoId: produto.id, hubId: hub.id, quantidadeMinima: 5, quantidadeMaxima: 500, prazoMaximoEsperaDias: 10 },
    });
  }
  const vigenciaFim = new Date(Date.now() + 30 * 86_400_000).toISOString();
  for (const produto of produtos) {
    await chamar('POST', '/intencoes', {
      token: compradores[0].accessToken,
      body: { produtoId: produto.id, hubId: hub.id, quantidade: 20, vigenciaFim },
    });
  }
  console.log('[seed-demo] disponibilidades e intenções criadas (1 por produto)');

  // --- Catálogo extra -- produtos "não regionais" (empresas e pequenos
  // comerciantes, não só matéria-prima extrativista), mais hubs, pra
  // paginação de verdade ter o que paginar e a tela de catálogo não ficar
  // monótona (6 produtos cabiam tudo numa página só). Não entram na
  // máquina de 6-estados acima -- são catálogo/disponibilidade de
  // verdade, mas sem forçar nenhuma transição específica. ----------------
  const DEFINICAO_CATALOGO_EXTRA = [
    {
      fornecedor: fornecedores[0],
      hub: hubBelem,
      nome: `${PREFIXO} Papel A4 (resma 500fl)`,
      categoria: 'GERAL' as const,
      unidadeComercial: 'resma',
      precoPorUnidade: 24,
      pesoPorUnidadeKg: 2.5,
      volumePorUnidadeM3: 0.004,
    },
    {
      fornecedor: fornecedores[0],
      hub: hubBelem,
      nome: `${PREFIXO} Material de limpeza (kit)`,
      categoria: 'GERAL' as const,
      unidadeComercial: 'kit',
      precoPorUnidade: 45,
      pesoPorUnidadeKg: 4,
      volumePorUnidadeM3: 0.015,
    },
    {
      fornecedor: fornecedores[1],
      hub: hubPim,
      nome: `${PREFIXO} Componentes eletrônicos (kit PIM)`,
      categoria: 'ALTO_VALOR' as const,
      unidadeComercial: 'kit',
      precoPorUnidade: 350,
      pesoPorUnidadeKg: 1.2,
      volumePorUnidadeM3: 0.01,
    },
    {
      fornecedor: fornecedores[1],
      hub: hubPim,
      nome: `${PREFIXO} Embalagens de papelão (fardo)`,
      categoria: 'GERAL' as const,
      unidadeComercial: 'fardo',
      precoPorUnidade: 60,
      pesoPorUnidadeKg: 8,
      volumePorUnidadeM3: 0.08,
    },
    {
      fornecedor: fornecedores[0],
      hub: hubSantarem,
      nome: `${PREFIXO} Tecido para confecção (rolo 50m)`,
      categoria: 'GERAL' as const,
      unidadeComercial: 'rolo',
      precoPorUnidade: 180,
      pesoPorUnidadeKg: 15,
      volumePorUnidadeM3: 0.05,
    },
    {
      fornecedor: fornecedores[1],
      hub: hubSantarem,
      nome: `${PREFIXO} Ferragens e parafusos (caixa)`,
      categoria: 'GERAL' as const,
      unidadeComercial: 'caixa',
      precoPorUnidade: 32,
      pesoPorUnidadeKg: 5,
      volumePorUnidadeM3: 0.01,
    },
    // Mais 2 pra passar de 12 produtos no total (6 + 6 + estes 2 = 14) --
    // com o pageSize default (12), 12 produtos ficavam numa página só e a
    // paginação nunca tinha uma segunda página pra clicar de verdade.
    {
      fornecedor: fornecedores[0],
      hub: hubPim,
      nome: `${PREFIXO} Copos descartáveis (fardo 1000un)`,
      categoria: 'GERAL' as const,
      unidadeComercial: 'fardo',
      precoPorUnidade: 38,
      pesoPorUnidadeKg: 6,
      volumePorUnidadeM3: 0.06,
    },
    {
      fornecedor: fornecedores[1],
      hub: hubBelem,
      nome: `${PREFIXO} Luvas de proteção (caixa 100un)`,
      categoria: 'GERAL' as const,
      unidadeComercial: 'caixa',
      precoPorUnidade: 22,
      pesoPorUnidadeKg: 1.5,
      volumePorUnidadeM3: 0.006,
    },
  ];

  const produtosExtra: Array<{ id: string; fornecedor: (typeof fornecedores)[number]; hub: { id: string } }> = [];
  for (const def of DEFINICAO_CATALOGO_EXTRA) {
    const resposta = await chamar<{ id: string }>('POST', '/produtos', {
      token: def.fornecedor.accessToken,
      body: {
        name: def.nome,
        precoPorUnidade: def.precoPorUnidade,
        unidadeComercial: def.unidadeComercial,
        pesoPorUnidadeKg: def.pesoPorUnidadeKg,
        volumePorUnidadeM3: def.volumePorUnidadeM3,
        categoria: def.categoria,
      },
    });
    produtosExtra.push({ id: resposta.body.id, fornecedor: def.fornecedor, hub: def.hub });
    await chamar('POST', '/disponibilidades', {
      token: def.fornecedor.accessToken,
      body: {
        produtoId: resposta.body.id,
        hubId: def.hub.id,
        quantidadeMinima: 5,
        quantidadeMaxima: 500,
        prazoMaximoEsperaDias: 10,
      },
    });
  }
  console.log(`[seed-demo] ${produtosExtra.length} produtos extra criados (catálogo mais variado, não regional)`);

  // Duas intenções extra pra demonstrar os dois estados possíveis de
  // "compatibilidade" na tela /intencoes (ver intencao-card.tsx):
  //  - produtosExtra[0] (papel A4, hub Belém) tem disponibilidade no MESMO
  //    hub -- casa no job de casamento abaixo, igual os 6 principais, e
  //    fica como CANDIDATO extra (comprador 2 pode ver "casou!").
  //  - produtosExtra[2] (componentes eletrônicos) com intenção no hub
  //    Santarém, mas a disponibilidade dele é no Polo Industrial -- hub
  //    diferente, NUNCA casa (fn de casamento exige mesmo produtoId x
  //    mesmo hubId) -- fica ATIVA "aguardando compatibilidade" pra sempre,
  //    de propósito, pra mostrar esse estado também.
  await chamar('POST', '/intencoes', {
    token: compradores[1].accessToken,
    body: { produtoId: produtosExtra[0].id, hubId: produtosExtra[0].hub.id, quantidade: 15, vigenciaFim },
  });
  await chamar('POST', '/intencoes', {
    token: compradores[2].accessToken,
    body: { produtoId: produtosExtra[2].id, hubId: hubSantarem.id, quantidade: 10, vigenciaFim },
  });
  console.log('[seed-demo] 2 intenções extra criadas (uma compatível, uma aguardando -- demonstra os 2 estados)');

  // --- Job de casamento de verdade (admin) -- cria os 6 Lote CANDIDATO
  // "alvo" (um por estado) + mais 1 extra (produtosExtra[0], ver acima) --
  const admin = await chamar<{ accessToken: string }>('POST', '/auth/login', {
    body: { email: emailAdmin, senha: SENHA_DEMO },
  });
  const casamento = await chamar<{ lotesCriados: string[] }>('POST', '/admin/casamento/executar', {
    token: admin.body.accessToken,
  });
  console.log(`[seed-demo] job de casamento: ${casamento.body.lotesCriados.length} lote(s) CANDIDATO criado(s)`);

  // Os lotes criados saem na mesma ordem que os produtos foram
  // processados em montarCandidatos -- mas pra nao depender de ordem
  // implicita, busca cada lote pelo produtoId de verdade.
  async function loteDoProduto(produtoId: string): Promise<string> {
    const lote = await prisma.lote.findFirstOrThrow({ where: { produtoId }, orderBy: { createdAt: 'desc' } });
    return lote.id;
  }
  const [lCandidato, lAberto, lFechado, lDespachado, lEntregue, lCancelado] = await Promise.all(
    produtos.map((p) => loteDoProduto(p.id)),
  );

  // --- Transições reais, uma por lote-alvo ----------------------------
  const f1 = fornecedores[0].accessToken; // dono de candidato/aberto/fechado
  const f2 = fornecedores[1].accessToken; // dono de despachado/entregue/cancelado
  const c2 = compradores[1].accessToken;
  const c3 = compradores[2].accessToken;

  // lCandidato: fica como está (nunca confirmado).

  // lAberto: so confirma.
  await chamar('POST', `/lotes/${lAberto}/confirmar`, { token: f1 });

  // lFechado: confirma -> comprador adere -> fecha.
  await chamar('POST', `/lotes/${lFechado}/confirmar`, { token: f1 });
  await chamar('POST', `/lotes/${lFechado}/aderir`, { token: c2, body: { quantidade: 10 } });
  await chamar('POST', `/lotes/${lFechado}/fechar`, { token: f1 });

  // lDespachado: confirma -> adere -> fecha -> despacha.
  await chamar('POST', `/lotes/${lDespachado}/confirmar`, { token: f2 });
  await chamar('POST', `/lotes/${lDespachado}/aderir`, { token: c2, body: { quantidade: 10 } });
  await chamar('POST', `/lotes/${lDespachado}/fechar`, { token: f2 });
  await chamar('POST', `/lotes/${lDespachado}/despachar`, { token: f2 });

  // lEntregue: confirma -> c3 adere -> fecha -> despacha -> entrega -> c3 avalia.
  await chamar('POST', `/lotes/${lEntregue}/confirmar`, { token: f2 });
  const pedidoEntregue = await chamar<{ id: string }>('POST', `/lotes/${lEntregue}/aderir`, {
    token: c3,
    body: { quantidade: 15 },
  });
  await chamar('POST', `/lotes/${lEntregue}/fechar`, { token: f2 });
  await chamar('POST', `/lotes/${lEntregue}/despachar`, { token: f2 });
  await chamar('POST', `/lotes/${lEntregue}/entregar`, { token: f2 });
  await chamar('POST', '/avaliacoes', {
    token: c3,
    body: {
      pedidoLoteId: pedidoEntregue.body.id,
      rating: 5,
      comment: 'Entrega rápida e produto de ótima qualidade -- dados de demonstração.',
    },
  });

  // lCancelado: confirma -> c3 adere -> fecha -> fornecedor nao despacha.
  await chamar('POST', `/lotes/${lCancelado}/confirmar`, { token: f2 });
  await chamar('POST', `/lotes/${lCancelado}/aderir`, { token: c3, body: { quantidade: 8 } });
  await chamar('POST', `/lotes/${lCancelado}/fechar`, { token: f2 });
  await chamar('POST', `/lotes/${lCancelado}/marcar-nao-despachado`, { token: f2 });

  console.log('[seed-demo] transições aplicadas: CANDIDATO, ABERTO, FECHADO, DESPACHADO, ENTREGUE, CANCELADO');

  // --- Reputação (OE4) -- sem endpoint HTTP, chamada direta (ver cabeçalho)
  for (const fornecedor of fornecedores) {
    await calcularReputacao(fornecedor.perfilId, prisma);
  }
  console.log('[seed-demo] reputação (OE4) calculada pros 2 fornecedores de demonstração');

  console.log('\n=== Credenciais de demonstração (FICTÍCIAS) ===');
  console.log(`Admin:        ${emailAdmin} / ${SENHA_DEMO}`);
  compradores.forEach((c, i) => console.log(`Comprador ${i + 1}:  ${c.email} / ${SENHA_DEMO}`));
  fornecedores.forEach((f, i) => console.log(`Fornecedor ${i + 1}: ${f.email} / ${SENHA_DEMO}`));
  console.log('\n=== Lotes criados (por estado) ===');
  console.log(`CANDIDATO:  ${lCandidato}`);
  console.log(`ABERTO:     ${lAberto}`);
  console.log(`FECHADO:    ${lFechado}`);
  console.log(`DESPACHADO: ${lDespachado}`);
  console.log(`ENTREGUE:   ${lEntregue}`);
  console.log(`CANCELADO:  ${lCancelado}`);
  console.log(
    `\n(+ ${casamento.body.lotesCriados.length - 6} lote(s) CANDIDATO extra do catálogo mais variado -- ver /fornecedor/lotes)`,
  );
  console.log(
    `\n=== Catálogo extra (4 hubs, ${produtosExtra.length} produtos não regionais p/ empresas/comerciantes) ===\n` +
      'Comprador 2 tem uma intenção CASADA (compatível) em "Minhas intenções";\n' +
      'Comprador 3 tem uma intenção ATIVA (aguardando) no mesmo lugar.',
  );

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('[seed-demo] falhou:', err);
  process.exitCode = 1;
});
