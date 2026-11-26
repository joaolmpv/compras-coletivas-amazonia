import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';

const PREFIXO_TESTE = `e2e-lotes-${Date.now()}`;

function emailDe(sufixo: string) {
  return `${PREFIXO_TESTE}-${sufixo}@example.com`;
}

describe('LotesModule (e2e)', () => {
  let app: INestApplication<App>;
  const admin = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_URL } },
  });

  let hubId: string;
  let produtoId: string;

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
        capacityM3: 50,
      },
    });
    hubId = hub.id;

    const fornecedor = await cadastrarFornecedorEFazerLogin('fornecedor-fixture');
    const produto = await request(app.getHttpServer())
      .post('/produtos')
      .set('Authorization', `Bearer ${fornecedor.accessToken}`)
      .send({
        name: 'Produto fixture',
        precoPorUnidade: 10,
        unidadeComercial: 'saco 50kg',
        pesoPorUnidadeKg: 50,
        volumePorUnidadeM3: 0.04,
      })
      .expect(201);
    produtoId = produto.body.id;
  });

  afterAll(async () => {
    await admin.lote.deleteMany({ where: { hubId } });
    await admin.intencaoCompra.deleteMany({
      where: { comprador: { email: { contains: PREFIXO_TESTE } } },
    });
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

    const payload = JSON.parse(
      Buffer.from(login.body.accessToken.split('.')[1], 'base64url').toString(),
    );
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

  function payloadValido(overrides: Record<string, unknown> = {}) {
    return {
      produtoId,
      hubId,
      quantidade: 10,
      vigenciaFim: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      ...overrides,
    };
  }

  it('POST /intencoes sem token -> 401 NAO_AUTENTICADO', async () => {
    const resposta = await request(app.getHttpServer())
      .post('/intencoes')
      .send(payloadValido())
      .expect(401);
    expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
  });

  it('FORNECEDOR autenticado nao pode criar intencao -> 403 SEM_PERMISSAO', async () => {
    const fornecedor = await cadastrarFornecedorEFazerLogin('fornecedor-sem-permissao');
    const resposta = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${fornecedor.accessToken}`)
      .send(payloadValido())
      .expect(403);
    expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
  });

  it('comprador cria intencao -> 201, aparece no GET /intencoes/:id', async () => {
    const comprador = await cadastrarCompradorEFazerLogin('a');

    const criada = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send(payloadValido())
      .expect(201);

    expect(criada.body.status).toBe('ATIVA');

    const buscada = await request(app.getHttpServer())
      .get(`/intencoes/${criada.body.id}`)
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .expect(200);
    expect(buscada.body.quantidade).toBe(10);
  });

  it('payload invalido (quantidade negativa) -> 400 VALIDACAO', async () => {
    const comprador = await cadastrarCompradorEFazerLogin('b');
    const resposta = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send(payloadValido({ quantidade: -5 }))
      .expect(400);
    expect(resposta.body.error.code).toBe('VALIDACAO');
  });

  it('payload invalido (vigenciaFim no passado) -> 400 VALIDACAO', async () => {
    const comprador = await cadastrarCompradorEFazerLogin('c');
    const resposta = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send(payloadValido({ vigenciaFim: '2020-01-01' }))
      .expect(400);
    expect(resposta.body.error.code).toBe('VALIDACAO');
  });

  it('produtoId inexistente -> 404 RECURSO_NAO_ENCONTRADO', async () => {
    const comprador = await cadastrarCompradorEFazerLogin('d');
    const resposta = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send(payloadValido({ produtoId: 'produto-que-nao-existe' }))
      .expect(404);
    expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
  });

  it('GET /intencoes isola por comprador (RLS, nao WHERE)', async () => {
    const compradorE = await cadastrarCompradorEFazerLogin('e');
    const compradorF = await cadastrarCompradorEFazerLogin('f');

    await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${compradorE.accessToken}`)
      .send(payloadValido())
      .expect(201);
    await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${compradorF.accessToken}`)
      .send(payloadValido())
      .expect(201);

    const listaE = await request(app.getHttpServer())
      .get('/intencoes')
      .set('Authorization', `Bearer ${compradorE.accessToken}`)
      .expect(200);

    expect(listaE.body.items.length).toBe(1);
  });

  it('comprador B nao ve a intencao do comprador A via :id -- 404 (RLS)', async () => {
    const compradorA = await cadastrarCompradorEFazerLogin('g-a');
    const compradorB = await cadastrarCompradorEFazerLogin('g-b');

    const criada = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${compradorA.accessToken}`)
      .send(payloadValido())
      .expect(201);

    const resposta = await request(app.getHttpServer())
      .get(`/intencoes/${criada.body.id}`)
      .set('Authorization', `Bearer ${compradorB.accessToken}`)
      .expect(404);
    expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
  });

  it('comprador cancela a propria intencao -- 204, some do GET', async () => {
    const comprador = await cadastrarCompradorEFazerLogin('h');
    const criada = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .send(payloadValido())
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/intencoes/${criada.body.id}`)
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .expect(204);

    const resposta = await request(app.getHttpServer())
      .get(`/intencoes/${criada.body.id}`)
      .set('Authorization', `Bearer ${comprador.accessToken}`)
      .expect(404);
    expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
  });

  it('comprador nao pode cancelar intencao de outro comprador -- 404 (RLS)', async () => {
    const compradorA = await cadastrarCompradorEFazerLogin('i-a');
    const compradorB = await cadastrarCompradorEFazerLogin('i-b');

    const criada = await request(app.getHttpServer())
      .post('/intencoes')
      .set('Authorization', `Bearer ${compradorA.accessToken}`)
      .send(payloadValido())
      .expect(201);

    const resposta = await request(app.getHttpServer())
      .delete(`/intencoes/${criada.body.id}`)
      .set('Authorization', `Bearer ${compradorB.accessToken}`)
      .expect(404);
    expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');

    // Confirma que a intencao de A sobreviveu a tentativa de B.
    await request(app.getHttpServer())
      .get(`/intencoes/${criada.body.id}`)
      .set('Authorization', `Bearer ${compradorA.accessToken}`)
      .expect(200);
  });

  describe('Lote -- CANDIDATO, confirmacao e recusa (passo 4.4)', () => {
    // Sem endpoint de criacao -- o job de casamento (E5) e quem cria um
    // Lote CANDIDATO de verdade; ainda nao implementado. Fixture direto
    // via admin (DIRECT_URL), mesmo padrao de HubLogistico ("sem escrita
    // via API").
    async function criarProdutoDoFornecedor(fornecedor: { accessToken: string }, nome: string) {
      const resposta = await request(app.getHttpServer())
        .post('/produtos')
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .send({
          name: nome,
          precoPorUnidade: 10,
          unidadeComercial: 'saco 50kg',
          pesoPorUnidadeKg: 50,
          volumePorUnidadeM3: 0.04,
        })
        .expect(201);
      return resposta.body.id as string;
    }

    async function criarLoteCandidato(produtoId: string, fornecedorId: string) {
      const lote = await admin.lote.create({
        data: { produtoId, fornecedorId, hubId, status: 'CANDIDATO' },
      });
      return lote.id;
    }

    it('POST /lotes/:id/confirmar sem token -> 401 NAO_AUTENTICADO', async () => {
      const resposta = await request(app.getHttpServer())
        .post('/lotes/qualquer-id/confirmar')
        .expect(401);
      expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
    });

    it('COMPRADOR autenticado nao pode confirmar lote -> 403 SEM_PERMISSAO', async () => {
      const comprador = await cadastrarCompradorEFazerLogin('comprador-sem-permissao-lote');
      const resposta = await request(app.getHttpServer())
        .post('/lotes/qualquer-id/confirmar')
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .expect(403);
      expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
    });

    it('fornecedor confirma o proprio lote CANDIDATO -- 200, status ABERTO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('lote-a');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto lote A');
      const loteId = await criarLoteCandidato(produto, fornecedor.fornecedorId);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/confirmar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);
      expect(resposta.body.status).toBe('ABERTO');
    });

    it('fornecedor recusa o proprio lote CANDIDATO -- 200, CANCELADO/FORNECEDOR_RECUSOU', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('lote-b');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto lote B');
      const loteId = await criarLoteCandidato(produto, fornecedor.fornecedorId);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/recusar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);
      expect(resposta.body.status).toBe('CANCELADO');
      expect(resposta.body.motivoCancelamento).toBe('FORNECEDOR_RECUSOU');
    });

    it('fornecedor nao pode confirmar lote de OUTRO fornecedor -- 404 (RLS)', async () => {
      const dono = await cadastrarFornecedorEFazerLogin('lote-c-dono');
      const intruso = await cadastrarFornecedorEFazerLogin('lote-c-intruso');
      const produto = await criarProdutoDoFornecedor(dono, 'Produto lote C');
      const loteId = await criarLoteCandidato(produto, dono.fornecedorId);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/confirmar`)
        .set('Authorization', `Bearer ${intruso.accessToken}`)
        .expect(404);
      expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');

      // Confirma que o lote do dono nao foi afetado pela tentativa.
      const aindaCandidato = await request(app.getHttpServer())
        .get(`/lotes/${loteId}`)
        .set('Authorization', `Bearer ${dono.accessToken}`)
        .expect(200);
      expect(aindaCandidato.body.status).toBe('CANDIDATO');
    });

    it('confirmar um lote que ja esta ABERTO -- 409 TRANSICAO_INVALIDA (trigger)', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('lote-d');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto lote D');
      const loteId = await criarLoteCandidato(produto, fornecedor.fornecedorId);

      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/confirmar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/confirmar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(409);
      expect(resposta.body.error.code).toBe('TRANSICAO_INVALIDA');
    });

    it('GET /lotes isola por fornecedor (RLS, nao WHERE)', async () => {
      const fornecedorE = await cadastrarFornecedorEFazerLogin('lote-e');
      const fornecedorF = await cadastrarFornecedorEFazerLogin('lote-f');
      const produtoE = await criarProdutoDoFornecedor(fornecedorE, 'Produto lote E');
      const produtoF = await criarProdutoDoFornecedor(fornecedorF, 'Produto lote F');
      await criarLoteCandidato(produtoE, fornecedorE.fornecedorId);
      await criarLoteCandidato(produtoF, fornecedorF.fornecedorId);

      const listaE = await request(app.getHttpServer())
        .get('/lotes')
        .set('Authorization', `Bearer ${fornecedorE.accessToken}`)
        .expect(200);

      expect(listaE.body.items.length).toBeGreaterThanOrEqual(1);
      expect(
        listaE.body.items.every((l: { id: string }) => l.id !== undefined),
      ).toBe(true);
      // Nenhum item retornado pertence ao fornecedor F (RLS, nao o WHERE).
      const idsDeF = await admin.lote.findMany({ where: { fornecedorId: fornecedorF.fornecedorId } });
      const idsDeFSet = new Set(idsDeF.map((l) => l.id));
      expect(listaE.body.items.some((l: { id: string }) => idsDeFSet.has(l.id))).toBe(false);
    });
  });
});
