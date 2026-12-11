import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppModule } from '../src/app.module';

const PREFIXO_TESTE = `e2e-casamento-${Date.now()}`;

function emailDe(sufixo: string) {
  return `${PREFIXO_TESTE}-${sufixo}@example.com`;
}

describe('CasamentoModule (e2e)', () => {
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
        fixedDispatchCost: 100,
        variableCostPerM3: 10,
        capacityM3: 1000,
      },
    });
    hubId = hub.id;
  });

  afterAll(async () => {
    await admin.documentoSimulado.deleteMany({ where: { lote: { hubId } } });
    await admin.pedidoLote.deleteMany({ where: { lote: { hubId } } });
    // E7 (SSE): IntencaoCompra.loteId -> Lote (ON DELETE RESTRICT) --
    // precisa sumir ANTES do Lote, senao o deleteMany abaixo falha com
    // violacao de FK (mesma razao de PedidoLote/DocumentoSimulado acima).
    await admin.intencaoCompra.deleteMany({
      where: { comprador: { email: { contains: PREFIXO_TESTE } } },
    });
    await admin.lote.deleteMany({ where: { hubId } });
    await admin.disponibilidadeFornecedor.deleteMany({ where: { hubId } });
    await admin.produto.deleteMany({
      where: { fornecedor: { document: { contains: PREFIXO_TESTE } } },
    });
    await admin.hubLogistico.deleteMany({ where: { id: hubId } });
    await admin.sessaoRefreshToken.deleteMany({
      where: { usuario: { email: { contains: PREFIXO_TESTE } } },
    });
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
    return {
      ...(login.body as { accessToken: string; refreshToken: string }),
      fornecedorId: payload.perfilId as string,
    };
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

  async function cadastrarAdminEFazerLogin(sufixo: string) {
    const email = emailDe(sufixo);
    await admin.usuario.create({
      data: { email, passwordHash: await argon2.hash('senha12345'), role: 'ADMIN' },
    });

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, senha: 'senha12345' })
      .expect(201);

    return login.body as { accessToken: string; refreshToken: string };
  }

  async function criarProduto(
    fornecedor: { accessToken: string },
    nome: string,
    overrides: Record<string, unknown> = {},
  ) {
    const resposta = await request(app.getHttpServer())
      .post('/produtos')
      .set('Authorization', `Bearer ${fornecedor.accessToken}`)
      .send({
        name: nome,
        precoPorUnidade: 10,
        unidadeComercial: 'saco 50kg',
        pesoPorUnidadeKg: 50,
        volumePorUnidadeM3: 0.1,
        ...overrides,
      })
      .expect(201);
    return resposta.body.id as string;
  }

  async function criarDisponibilidade(
    fornecedor: { accessToken: string },
    produtoId: string,
    overrides: Record<string, unknown> = {},
  ) {
    await request(app.getHttpServer())
      .post('/disponibilidades')
      .set('Authorization', `Bearer ${fornecedor.accessToken}`)
      .send({
        produtoId,
        hubId,
        quantidadeMinima: 10,
        quantidadeMaxima: 1000,
        prazoMaximoEsperaDias: 5,
        ...overrides,
      })
      .expect(201);
  }

  async function criarIntencao(
    comprador: { accessToken: string },
    produtoId: string,
    quantidade: number,
  ) {
    const resposta = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send({
        produtoId,
        hubId,
        quantidade,
        vigenciaFim: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      })
      .expect(201);
    return resposta.body.id as string;
  }

  it('POST /admin/casamento/executar sem token -- 401 NAO_AUTENTICADO', async () => {
    const resposta = await request(app.getHttpServer()).post('/admin/casamento/executar').expect(401);
    expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
  });

  it('COMPRADOR autenticado nao pode disparar o job -- 403 SEM_PERMISSAO', async () => {
    const comprador = await cadastrarCompradorEFazerLogin('sem-permissao');
    const resposta = await request(app.getHttpServer())
      .post('/admin/casamento/executar')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .expect(403);
    expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
  });

  it('match perfeito (GERAL): intencoes somam o suficiente -- cria Lote CANDIDATO', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('geral-fornecedor');
    const compradorA = await cadastrarCompradorEFazerLogin('geral-a');
    const compradorB = await cadastrarCompradorEFazerLogin('geral-b');
    const admUsuario = await cadastrarAdminEFazerLogin('geral-admin');

    const produtoId = await criarProduto(fornecedor, 'Produto geral');
    await criarDisponibilidade(fornecedor, produtoId, { quantidadeMinima: 10 });
    const intencaoAId = await criarIntencao(compradorA, produtoId, 6);
    const intencaoBId = await criarIntencao(compradorB, produtoId, 5);

    const resposta = await request(app.getHttpServer())
      .post('/admin/casamento/executar')
      .set('Authorization', `Bearer ${admUsuario.accessToken}`)
      .expect(200);

    expect(resposta.body.lotesCriados.length).toBeGreaterThanOrEqual(1);

    const lote = await admin.lote.findFirst({ where: { produtoId, status: 'CANDIDATO' } });
    expect(lote).not.toBeNull();
    expect(Number(lote!.totalQuantidade)).toBe(11);

    const intencaoA = await admin.intencaoCompra.findUnique({ where: { id: intencaoAId } });
    const intencaoB = await admin.intencaoCompra.findUnique({ where: { id: intencaoBId } });
    expect(intencaoA!.status).toBe('CASADA');
    expect(intencaoB!.status).toBe('CASADA');
  });

  it('match parcial: soma nao bate a quantidadeMinima -- nao cria lote, intencao continua ATIVA', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('parcial-fornecedor');
    const comprador = await cadastrarCompradorEFazerLogin('parcial-comprador');
    const admUsuario = await cadastrarAdminEFazerLogin('parcial-admin');

    const produtoId = await criarProduto(fornecedor, 'Produto parcial');
    await criarDisponibilidade(fornecedor, produtoId, { quantidadeMinima: 50 });
    const intencaoId = await criarIntencao(comprador, produtoId, 5);

    await request(app.getHttpServer())
      .post('/admin/casamento/executar')
      .set('Authorization', `Bearer ${admUsuario.accessToken}`)
      .expect(200);

    const lote = await admin.lote.findFirst({ where: { produtoId } });
    expect(lote).toBeNull();

    const intencao = await admin.intencaoCompra.findUnique({ where: { id: intencaoId } });
    expect(intencao!.status).toBe('ATIVA');
  });

  it('sem match: produto sem nenhuma intencao -- nao cria lote', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('semmatch-fornecedor');
    const admUsuario = await cadastrarAdminEFazerLogin('semmatch-admin');

    const produtoId = await criarProduto(fornecedor, 'Produto sem match');
    await criarDisponibilidade(fornecedor, produtoId, { quantidadeMinima: 10 });

    await request(app.getHttpServer())
      .post('/admin/casamento/executar')
      .set('Authorization', `Bearer ${admUsuario.accessToken}`)
      .expect(200);

    const lote = await admin.lote.findFirst({ where: { produtoId } });
    expect(lote).toBeNull();
  });

  it('categoria SENSIVEL: lote nasce com documentacaoSimulada=true e DocumentoSimulado associado', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('sensivel-fornecedor');
    const comprador = await cadastrarCompradorEFazerLogin('sensivel-comprador');
    const admUsuario = await cadastrarAdminEFazerLogin('sensivel-admin');

    const produtoId = await criarProduto(fornecedor, 'Produto sensivel', { categoria: 'SENSIVEL' });
    await criarDisponibilidade(fornecedor, produtoId, { quantidadeMinima: 10 });
    await criarIntencao(comprador, produtoId, 15);

    await request(app.getHttpServer())
      .post('/admin/casamento/executar')
      .set('Authorization', `Bearer ${admUsuario.accessToken}`)
      .expect(200);

    const lote = await admin.lote.findFirst({ where: { produtoId }, include: { documentoSimulado: true } });
    expect(lote).not.toBeNull();
    expect(lote!.documentacaoSimulada).toBe(true);
    expect(lote!.documentoSimulado).not.toBeNull();
  });

  it('categoria ALTO_VALOR: so forma lote quando a soma bate o dobro da quantidadeMinima', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('altovalor-fornecedor');
    const comprador = await cadastrarCompradorEFazerLogin('altovalor-comprador');
    const admUsuario = await cadastrarAdminEFazerLogin('altovalor-admin');

    const produtoId = await criarProduto(fornecedor, 'Produto alto valor', { categoria: 'ALTO_VALOR' });
    await criarDisponibilidade(fornecedor, produtoId, { quantidadeMinima: 10 });
    // 15 > quantidadeMinima (10), mas < o dobro exigido (20) -- nao forma lote ainda.
    const intencaoId = await criarIntencao(comprador, produtoId, 15);

    await request(app.getHttpServer())
      .post('/admin/casamento/executar')
      .set('Authorization', `Bearer ${admUsuario.accessToken}`)
      .expect(200);

    expect(await admin.lote.findFirst({ where: { produtoId } })).toBeNull();

    // Comprador B completa o dobro -- agora forma lote.
    const compradorB = await cadastrarCompradorEFazerLogin('altovalor-comprador-b');
    await criarIntencao(compradorB, produtoId, 10); // soma = 25 >= 20

    await request(app.getHttpServer())
      .post('/admin/casamento/executar')
      .set('Authorization', `Bearer ${admUsuario.accessToken}`)
      .expect(200);

    const lote = await admin.lote.findFirst({ where: { produtoId } });
    expect(lote).not.toBeNull();
    const intencao = await admin.intencaoCompra.findUnique({ where: { id: intencaoId } });
    expect(intencao!.status).toBe('CASADA');
  });
});
