import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';

const PREFIXO_TESTE = `e2e-avaliacoes-${Date.now()}`;

function emailDe(sufixo: string) {
  return `${PREFIXO_TESTE}-${sufixo}@example.com`;
}

describe('AvaliacoesModule (e2e)', () => {
  let app: INestApplication<App>;
  const admin = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_URL } },
  });

  let hubId: string;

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
        fixedDispatchCost: 50,
        variableCostPerM3: 5,
        capacityM3: 50,
      },
    });
    hubId = hub.id;
  });

  afterAll(async () => {
    await admin.avaliacao.deleteMany({ where: { pedidoLote: { lote: { hubId } } } });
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
    return { ...(login.body as { accessToken: string }), fornecedorId: payload.perfilId as string };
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
    const payload = JSON.parse(Buffer.from(login.body.accessToken.split('.')[1], 'base64url').toString());
    return { ...(login.body as { accessToken: string }), compradorId: payload.perfilId as string };
  }

  // Lote ENTREGUE + PedidoLote criados direto via admin (sem passar pelo
  // fluxo real fechar/despachar/entregar) -- so pra testar validacao e
  // isolamento, nao o calculo de escrow (ja coberto em lotes.e2e-spec.ts).
  // fn_pedidolote_requer_lote_aberto (exige lote ABERTO no INSERT) precisa
  // ser desabilitada pra este INSERT direto, mesmo padrao de
  // rls-isolation.sql.
  async function criarPedidoEmLoteEntregue(fornecedorId: string, compradorId: string) {
    const produto = await admin.produto.create({
      data: {
        name: `Produto ${PREFIXO_TESTE}`,
        precoPorUnidade: 10,
        unidadeComercial: 'saco 50kg',
        pesoPorUnidadeKg: 50,
        volumePorUnidadeM3: 0.04,
        fornecedorId,
      },
    });
    const lote = await admin.lote.create({
      data: { produtoId: produto.id, fornecedorId, hubId, status: 'ENTREGUE', totalCost: 100 },
    });
    await admin.$executeRawUnsafe('ALTER TABLE "PedidoLote" DISABLE TRIGGER trg_pedidolote_requer_lote_aberto');
    const pedido = await admin.pedidoLote.create({
      data: { loteId: lote.id, compradorId, quantidade: 10, costShare: 100 },
    });
    await admin.$executeRawUnsafe('ALTER TABLE "PedidoLote" ENABLE TRIGGER trg_pedidolote_requer_lote_aberto');
    return pedido.id;
  }

  it('POST /avaliacoes sem token -> 401 NAO_AUTENTICADO', async () => {
    const resposta = await request(app.getHttpServer())
      .post('/avaliacoes')
      .send({ pedidoLoteId: 'qualquer-id', rating: 5 })
      .expect(401);
    expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
  });

  it('FORNECEDOR autenticado nao pode criar avaliacao -> 403 SEM_PERMISSAO', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('sem-permissao');
    const resposta = await request(app.getHttpServer())
      .post('/avaliacoes')
      .set('Authorization', `Bearer ${fornecedor.accessToken}`)
      .send({ pedidoLoteId: 'qualquer-id', rating: 5 })
      .expect(403);
    expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
  });

  it('rating fora de 1-5 -> 400 VALIDACAO', async () => {
    const comprador = await cadastrarCompradorEFazerLogin('validacao');
    const resposta = await request(app.getHttpServer())
      .post('/avaliacoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send({ pedidoLoteId: 'qualquer-id', rating: 6 })
      .expect(400);
    expect(resposta.body.error.code).toBe('VALIDACAO');
  });

  it('pedidoLoteId de outro comprador -- 404 RECURSO_NAO_ENCONTRADO (RLS)', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('isolamento-fornecedor');
    const compradorDono = await cadastrarCompradorEFazerLogin('isolamento-dono');
    const estranho = await cadastrarCompradorEFazerLogin('isolamento-estranho');
    const pedidoId = await criarPedidoEmLoteEntregue(fornecedor.fornecedorId, compradorDono.compradorId);

    const resposta = await request(app.getHttpServer())
      .post('/avaliacoes')
      .set('Authorization', `Bearer ${estranho.accessToken}`)
      .send({ pedidoLoteId: pedidoId, rating: 5 })
      .expect(404);
    expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
  });

  it('GET /avaliacoes sem fornecedorId -- 400 VALIDACAO', async () => {
    const resposta = await request(app.getHttpServer()).get('/avaliacoes').expect(400);
    expect(resposta.body.error.code).toBe('VALIDACAO');
  });

  it('GET /avaliacoes para fornecedor sem nenhuma avaliacao -- lista vazia, mediaRating null', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('sem-avaliacoes');
    const resposta = await request(app.getHttpServer())
      .get(`/avaliacoes?fornecedorId=${fornecedor.fornecedorId}`)
      .expect(200);
    expect(resposta.body).toMatchObject({ items: [], total: 0, mediaRating: null });
  });

  it('comprador avalia o proprio pedido de lote ENTREGUE -- 201, aparece em GET /avaliacoes publico sem compradorId', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('fluxo-direto-fornecedor');
    const comprador = await cadastrarCompradorEFazerLogin('fluxo-direto-comprador');
    const pedidoId = await criarPedidoEmLoteEntregue(fornecedor.fornecedorId, comprador.compradorId);

    const criada = await request(app.getHttpServer())
      .post('/avaliacoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send({ pedidoLoteId: pedidoId, rating: 4, comment: 'bom atendimento' })
      .expect(201);
    expect(criada.body).toMatchObject({ rating: 4, comment: 'bom atendimento' });

    const publicas = await request(app.getHttpServer())
      .get(`/avaliacoes?fornecedorId=${fornecedor.fornecedorId}`)
      .expect(200);
    expect(publicas.body.items).toEqual([expect.objectContaining({ rating: 4, comment: 'bom atendimento' })]);
    expect(publicas.body.items[0]).not.toHaveProperty('compradorId');
    expect(publicas.body.mediaRating).toBeCloseTo(4);
  });
});
