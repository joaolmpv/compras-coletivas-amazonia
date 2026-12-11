import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';

// Fase final (consolidacao pre-defesa, 10-11/12/2026): teste de
// concorrencia real que nao existia -- os testes de rateio/adesao ate
// aqui (lotes.e2e-spec.ts, adesao.service.spec.ts) sao sequenciais ou
// mockados; nenhum dispara requisicoes HTTP de verdade EM PARALELO
// contra o Postgres real pra provar a defesa estrutural (constraint +
// trigger + trava advisory) sob corrida de verdade, nao so o caminho de
// erro simulado. Historico completo (achado original + causa raiz + fix
// + numeros antes/depois) em docs/e4-concorrencia.md.
const PREFIXO_TESTE = `e2e-concorrencia-${Date.now()}`;

function emailDe(sufixo: string) {
  return `${PREFIXO_TESTE}-${sufixo}@example.com`;
}

describe('Concorrencia -- rateio e integridade transacional (E4)', () => {
  let app: INestApplication<App>;
  const admin = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

  let hubId: string;
  let produtoId: string;
  let fornecedor: { accessToken: string; fornecedorId: string };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();

    const hub = await admin.hubLogistico.create({
      data: {
        name: `Hub ${PREFIXO_TESTE}`,
        city: 'Manaus',
        fixedDispatchCost: 100,
        variableCostPerM3: 10,
        capacityM3: 1000,
      },
    });
    hubId = hub.id;

    fornecedor = await cadastrarFornecedorEFazerLogin('fornecedor');
    const produto = await request(app.getHttpServer())
      .post('/produtos')
      .set('Authorization', `Bearer ${fornecedor.accessToken}`)
      .send({
        name: 'Produto fixture concorrencia',
        precoPorUnidade: 10,
        unidadeComercial: 'saco 50kg',
        pesoPorUnidadeKg: 50,
        volumePorUnidadeM3: 0.04,
      })
      .expect(201);
    produtoId = produto.body.id;
  });

  afterAll(async () => {
    await admin.avaliacao.deleteMany({ where: { pedidoLote: { lote: { hubId } } } });
    await admin.pagamento.deleteMany({ where: { pedidoLote: { lote: { hubId } } } });
    await admin.repasse.deleteMany({ where: { lote: { hubId } } });
    await admin.pedidoLote.deleteMany({ where: { lote: { hubId } } });
    await admin.lote.deleteMany({ where: { hubId } });
    await admin.produto.deleteMany({ where: { fornecedor: { document: { contains: PREFIXO_TESTE } } } });
    await admin.hubLogistico.deleteMany({ where: { id: hubId } });
    await admin.sessaoRefreshToken.deleteMany({ where: { usuario: { email: { contains: PREFIXO_TESTE } } } });
    await admin.usuario.deleteMany({ where: { email: { contains: PREFIXO_TESTE } } });
    await admin.fornecedor.deleteMany({ where: { document: { contains: PREFIXO_TESTE } } });
    await admin.comprador.deleteMany({ where: { email: { contains: PREFIXO_TESTE } } });
    await admin.$disconnect();
    await app.close();
  });

  async function cadastrarFornecedorEFazerLogin(sufixo: string) {
    const email = emailDe(sufixo);
    await request(app.getHttpServer())
      .post('/auth/cadastro/fornecedor')
      .send({ name: `Fornecedor ${sufixo}`, document: `doc-${PREFIXO_TESTE}-${sufixo}`, email, senha: 'senha12345' })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, senha: 'senha12345' })
      .expect(201);
    const payload = JSON.parse(Buffer.from(login.body.accessToken.split('.')[1], 'base64url').toString());
    return { ...(login.body as { accessToken: string; refreshToken: string }), fornecedorId: payload.perfilId as string };
  }

  async function cadastrarCompradorEFazerLogin(sufixo: string) {
    const email = emailDe(sufixo);
    await request(app.getHttpServer())
      .post('/auth/cadastro/comprador')
      .send({ name: `Comprador ${sufixo}`, document: `doc-${PREFIXO_TESTE}-${sufixo}`, email, senha: 'senha12345' })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, senha: 'senha12345' })
      .expect(201);
    return login.body as { accessToken: string; refreshToken: string };
  }

  async function criarLoteAberto() {
    const lote = await admin.lote.create({
      data: { produtoId, fornecedorId: fornecedor.fornecedorId, hubId, status: 'ABERTO' },
    });
    return lote.id;
  }

  it('caso A -- N requisicoes HTTP simultaneas do MESMO comprador pro MESMO lote: exatamente 1 sucede (constraint sob corrida real, nao mockada)', async () => {
    const loteId = await criarLoteAberto();
    const comprador = await cadastrarCompradorEFazerLogin('duplicado');
    const N = 8;

    const respostas = await Promise.all(
      Array.from({ length: N }, () =>
        request(app.getHttpServer())
          .post(`/lotes/${loteId}/aderir`)
          .set('Authorization', `Bearer ${comprador.accessToken}`)
          .send({ quantidade: 5 }),
      ),
    );

    const sucessos = respostas.filter((r) => r.status === 201);
    const conflitos = respostas.filter((r) => r.status === 409);
    const outros = respostas.filter((r) => r.status !== 201 && r.status !== 409);

    const pedidosDoComprador = await admin.pedidoLote.count({ where: { loteId } });

    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify({
        caso: 'A',
        N,
        sucessos: sucessos.length,
        conflitos: conflitos.length,
        outrosStatus: outros.map((r) => r.status),
        pedidosNoBancoParaOLote: pedidosDoComprador,
      }),
    );

    expect(sucessos).toHaveLength(1);
    expect(conflitos).toHaveLength(N - 1);
    expect(outros).toHaveLength(0);
    expect(pedidosDoComprador).toBe(1); // nunca 2 PedidoLote pro mesmo comprador+lote, mesmo sob corrida
  });

  // Achado real documentado em docs/e4-concorrencia.md, caso B: antes do
  // fix (pg_advisory_xact_lock por loteId em AdesaoService.aderir e
  // LotesService.fechar -- ver os dois services), 2-3 de 8 PedidoLote
  // ficavam com costShare null e sem Pagamento em TODAS as execucoes
  // manuais (4/4). Virou `it` normal (nao mais `it.failing`) depois do
  // fix -- roda o MESMO cenario de corrida 50 vezes (criterio pedido:
  // 0 orfaos em todas as execucoes) reusando os mesmos 8 compradores em
  // 50 lotes diferentes, pra nao pagar o custo de criar 400 contas.
  it('caso B (50 execucoes) -- adesoes concorrentes de compradores DIFERENTES, disparadas simultaneamente com o fechamento do lote: soma(costShare) sempre bate com totalCost, sem estado parcial, sem PedidoLote orfao', async () => {
    const N = 8;
    const EXECUCOES = 50;
    const compradores = await Promise.all(
      Array.from({ length: N }, (_, i) => cadastrarCompradorEFazerLogin(`race-${i}`)),
    );

    let totalOrfaos = 0;
    let totalAdesoesOk = 0;
    let totalFechamentosOk = 0;
    const diferencasMaximas: number[] = [];

    for (let execucao = 0; execucao < EXECUCOES; execucao++) {
      const loteId = await criarLoteAberto();

      // Todas as N adesoes + o fechamento disparados NO MESMO INSTANTE
      // (mesmo tick, Promise.all) -- ordem real de chegada ao Postgres
      // fica a cargo do scheduler do Node/driver, nao controlada pelo
      // teste.
      const [adesoes, fechamento] = await Promise.all([
        Promise.all(
          compradores.map((c) =>
            request(app.getHttpServer())
              .post(`/lotes/${loteId}/aderir`)
              .set('Authorization', `Bearer ${c.accessToken}`)
              .send({ quantidade: 10 }),
          ),
        ),
        request(app.getHttpServer())
          .post(`/lotes/${loteId}/fechar`)
          .set('Authorization', `Bearer ${fornecedor.accessToken}`)
          .send({}),
      ]);

      const adesoesOk = adesoes.filter((r) => r.status === 201).length;
      const adesoesOutroStatus = adesoes.filter((r) => r.status !== 201 && r.status !== 409);

      const loteFinal = await admin.lote.findUniqueOrThrow({ where: { id: loteId } });
      const pedidos = await admin.pedidoLote.findMany({ where: { loteId } });
      const pagamentos = await admin.pagamento.findMany({ where: { pedidoLote: { loteId } } });

      const somaCostShare = pedidos.reduce((acc, p) => acc + (p.costShare ?? 0), 0);
      const pedidosSemCostShare = pedidos.filter((p) => p.costShare === null).length;
      const todosTemPagamento = pedidos.every((p) => pagamentos.some((pg) => pg.pedidoLoteId === p.id));
      const diferenca = Math.abs((loteFinal.totalCost ?? 0) - somaCostShare);

      totalOrfaos += pedidosSemCostShare;
      totalAdesoesOk += adesoesOk;
      if (fechamento.status === 201) totalFechamentosOk++;
      diferencasMaximas.push(diferenca);

      // Falha IMEDIATA na execucao exata que violar a invariante, com o
      // numero da execucao no proprio assert -- nao so no agregado final.
      expect([execucao, adesoesOutroStatus]).toEqual([execucao, []]);
      expect([execucao, pedidos.length]).toEqual([execucao, adesoesOk]);
      expect([execucao, pedidosSemCostShare]).toEqual([execucao, 0]);
      expect([execucao, todosTemPagamento]).toEqual([execucao, true]);
      expect(diferenca).toBeLessThan(0.01);
    }

    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify({
        caso: 'B (pos-fix)',
        execucoes: EXECUCOES,
        N,
        totalAdesoesAceitas: totalAdesoesOk,
        totalFechamentosOk,
        totalOrfaos,
        diferencaMaxima: Math.max(...diferencasMaximas),
      }),
    );

    expect(totalFechamentosOk).toBe(EXECUCOES);
    expect(totalOrfaos).toBe(0);
  }, 120_000); // 50 execucoes com 9 requisicoes HTTP cada -- acima do timeout default de 5s do Jest
});
