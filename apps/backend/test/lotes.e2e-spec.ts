import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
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
    // Avaliacao_pedidoLoteId_fkey, Pagamento_pedidoLoteId_fkey e
    // Repasse_loteId_fkey tambem sao ON DELETE RESTRICT -- mesma razao do
    // PedidoLote abaixo, precisam sumir primeiro (F3: fluxo de fechamento
    // cria Avaliacao de verdade agora).
    await admin.avaliacao.deleteMany({ where: { pedidoLote: { lote: { hubId } } } });
    await admin.pagamento.deleteMany({ where: { pedidoLote: { lote: { hubId } } } });
    await admin.repasse.deleteMany({ where: { lote: { hubId } } });
    // PedidoLote_loteId_fkey e ON DELETE RESTRICT -- precisa sumir antes
    // do Lote, senao o deleteMany abaixo falha com violacao de FK.
    await admin.pedidoLote.deleteMany({ where: { lote: { hubId } } });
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

  // Sem /auth/cadastro/admin (admin nao e auto-cadastro) -- fixture
  // direto via admin (DIRECT_URL), mesmo padrao de HubLogistico/Lote
  // CANDIDATO ("sem escrita via API").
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

  describe('Adesao e rateio (passo 4.5)', () => {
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

    async function criarLoteAberto(
      produtoId: string,
      fornecedorId: string,
      overrides: Record<string, unknown> = {},
    ) {
      const lote = await admin.lote.create({
        data: { produtoId, fornecedorId, hubId, status: 'ABERTO', ...overrides },
      });
      return lote.id as string;
    }

    it('POST /lotes/:id/aderir sem token -> 401 NAO_AUTENTICADO', async () => {
      const resposta = await request(app.getHttpServer())
        .post('/lotes/qualquer-id/aderir')
        .send({ quantidade: 10 })
        .expect(401);
      expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
    });

    it('FORNECEDOR autenticado nao pode aderir -> 403 SEM_PERMISSAO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('aderir-sem-permissao');
      const resposta = await request(app.getHttpServer())
        .post('/lotes/qualquer-id/aderir')
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .send({ quantidade: 10 })
        .expect(403);
      expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
    });

    it('comprador adere a lote ABERTO -- 201, PedidoLote criado', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('aderir-a-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('aderir-a-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto aderir A');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);
      expect(resposta.body.quantidade).toBe(10);
      expect(resposta.body.loteId).toBe(loteId);
    });

    it('payload invalido (quantidade negativa) -> 400 VALIDACAO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('aderir-validacao-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('aderir-validacao-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto aderir validacao');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: -5 })
        .expect(400);
      expect(resposta.body.error.code).toBe('VALIDACAO');
    });

    it('aderir duas vezes ao mesmo lote -- segunda tentativa 409 COMPRADOR_JA_ADERIU', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('aderir-b-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('aderir-b-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto aderir B');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 5 })
        .expect(409);
      expect(resposta.body.error.code).toBe('COMPRADOR_JA_ADERIU');
    });

    it('aderir a lote que nao esta ABERTO (CANDIDATO) -- 409 LOTE_JA_FECHADO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('aderir-c-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('aderir-c-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto aderir C');
      const loteId = await admin.lote
        .create({ data: { produtoId: produto, fornecedorId: fornecedor.fornecedorId, hubId, status: 'CANDIDATO' } })
        .then((l) => l.id);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 10 })
        .expect(409);
      expect(resposta.body.error.code).toBe('LOTE_JA_FECHADO');
    });

    it('GET /lotes/:id/breakdown -- comprador participante ve a propria linha identificada, demais anonimizadas, soma = totalCost', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('breakdown-a');
      const compradorX = await cadastrarCompradorEFazerLogin('breakdown-a-x');
      const compradorY = await cadastrarCompradorEFazerLogin('breakdown-a-y');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto breakdown A');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId, { totalCost: 90 });

      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .send({ quantidade: 20 })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorY.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      const resposta = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/breakdown`)
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .expect(200);

      expect(resposta.body.minhaLinha).toEqual({ quantidade: 20, volumeM3: 0.8, costShare: 60 });
      expect(resposta.body.outrosParticipantes).toEqual([{ quantidade: 10, volumeM3: 0.4, costShare: 30 }]);
      const somaCostShare =
        resposta.body.minhaLinha.costShare +
        resposta.body.outrosParticipantes.reduce((acc: number, p: { costShare: number }) => acc + p.costShare, 0);
      expect(somaCostShare).toBeCloseTo(90);
    });

    it('GET /lotes/:id/breakdown -- comprador que nao participa -- 404 RECURSO_NAO_ENCONTRADO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('breakdown-b');
      const participante = await cadastrarCompradorEFazerLogin('breakdown-b-participante');
      const estranho = await cadastrarCompradorEFazerLogin('breakdown-b-estranho');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto breakdown B');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId, { totalCost: 50 });

      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${participante.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      const resposta = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/breakdown`)
        .set('Authorization', `Bearer ${estranho.accessToken}`)
        .expect(404);
      expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
    });

    it('GET /admin/lotes/:id/breakdown -- admin ve todos os participantes identificados, soma = totalCost', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('breakdown-admin');
      const compradorX = await cadastrarCompradorEFazerLogin('breakdown-admin-x');
      const compradorY = await cadastrarCompradorEFazerLogin('breakdown-admin-y');
      const adminUsuario = await cadastrarAdminEFazerLogin('breakdown-admin-raiz');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto breakdown admin');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId, { totalCost: 90 });

      const pedidoX = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .send({ quantidade: 20 })
        .expect(201);
      const pedidoY = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorY.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      const resposta = await request(app.getHttpServer())
        .get(`/admin/lotes/${loteId}/breakdown`)
        .set('Authorization', `Bearer ${adminUsuario.accessToken}`)
        .expect(200);

      expect(resposta.body.participantes).toEqual(
        expect.arrayContaining([
          { compradorId: pedidoX.body.compradorId, quantidade: 20, volumeM3: 0.8, costShare: 60 },
          { compradorId: pedidoY.body.compradorId, quantidade: 10, volumeM3: 0.4, costShare: 30 },
        ]),
      );
      const somaCostShare = resposta.body.participantes.reduce(
        (acc: number, p: { costShare: number }) => acc + p.costShare,
        0,
      );
      expect(somaCostShare).toBeCloseTo(90);
    });

    it('COMPRADOR autenticado nao pode acessar rota de admin -- 403 SEM_PERMISSAO', async () => {
      const comprador = await cadastrarCompradorEFazerLogin('breakdown-admin-sem-permissao');
      const resposta = await request(app.getHttpServer())
        .get('/admin/lotes/qualquer-id/breakdown')
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .expect(403);
      expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
    });
  });

  describe('Pagamento e Repasse -- RLS e leitura (passo 4.6)', () => {
    // Sem endpoint de criacao nesta etapa (escopo reduzido, aprovado em
    // 26/11/2026 -- ver CLAUDE.md secao 10): Pagamento/Repasse de verdade
    // dependem de FECHADO/DESPACHADO/ENTREGUE em Lote, que ainda nao
    // existe. Fixture direto via admin, mesmo padrao de Lote CANDIDATO.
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

    async function criarLoteAberto(produtoId: string, fornecedorId: string) {
      const lote = await admin.lote.create({ data: { produtoId, fornecedorId, hubId, status: 'ABERTO' } });
      return lote.id as string;
    }

    it('comprador ve o proprio pagamento -- GET /lotes/:id/pagamento', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('pagamento-a-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('pagamento-a-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto pagamento A');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const pedido = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      await admin.pagamento.create({
        data: { pedidoLoteId: pedido.body.id, status: 'RETIDO', valor: 50 },
      });

      const resposta = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/pagamento`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .expect(200);
      expect(resposta.body).toMatchObject({ status: 'RETIDO', valor: 50 });
    });

    it('GET /lotes/:id/pagamento -- comprador que nao participa ou sem Pagamento ainda -- 404', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('pagamento-b-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('pagamento-b-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto pagamento B');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const resposta = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/pagamento`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .expect(404);
      expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
    });

    it('FORNECEDOR autenticado nao pode acessar GET /lotes/:id/pagamento -- 403 SEM_PERMISSAO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('pagamento-c-fornecedor');
      const resposta = await request(app.getHttpServer())
        .get('/lotes/qualquer-id/pagamento')
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(403);
      expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
    });

    it('fornecedor ve o proprio repasse -- GET /lotes/:id/repasse', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('repasse-a');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto repasse A');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      await admin.repasse.create({
        data: { loteId, fornecedorId: fornecedor.fornecedorId, valorTotal: 90 },
      });

      const resposta = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/repasse`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(200);
      expect(resposta.body).toMatchObject({ valorTotal: 90, status: 'AGUARDANDO' });
    });

    it('GET /lotes/:id/repasse -- ainda sem Repasse -- 404', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('repasse-b');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto repasse B');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const resposta = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/repasse`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(404);
      expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
    });

    it('fornecedor nao ve o repasse de OUTRO fornecedor -- 404 (RLS)', async () => {
      const dono = await cadastrarFornecedorEFazerLogin('repasse-c-dono');
      const intruso = await cadastrarFornecedorEFazerLogin('repasse-c-intruso');
      const produto = await criarProdutoDoFornecedor(dono, 'Produto repasse C');
      const loteId = await criarLoteAberto(produto, dono.fornecedorId);

      await admin.repasse.create({ data: { loteId, fornecedorId: dono.fornecedorId, valorTotal: 77 } });

      const resposta = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/repasse`)
        .set('Authorization', `Bearer ${intruso.accessToken}`)
        .expect(404);
      expect(resposta.body.error.code).toBe('RECURSO_NAO_ENCONTRADO');
    });

    it('admin ve pagamentos e repasse de qualquer lote -- GET /admin/lotes/:id/pagamento e /repasse', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('admin-pr-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('admin-pr-comprador');
      const adminUsuario = await cadastrarAdminEFazerLogin('admin-pr-raiz');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto admin PR');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const pedido = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);
      await admin.pagamento.create({
        data: { pedidoLoteId: pedido.body.id, status: 'RETIDO', valor: 40 },
      });
      await admin.repasse.create({
        data: { loteId, fornecedorId: fornecedor.fornecedorId, valorTotal: 40 },
      });

      const pagamentos = await request(app.getHttpServer())
        .get(`/admin/lotes/${loteId}/pagamento`)
        .set('Authorization', `Bearer ${adminUsuario.accessToken}`)
        .expect(200);
      expect(pagamentos.body).toEqual(
        expect.arrayContaining([expect.objectContaining({ status: 'RETIDO', valor: 40 })]),
      );

      const repasse = await request(app.getHttpServer())
        .get(`/admin/lotes/${loteId}/repasse`)
        .set('Authorization', `Bearer ${adminUsuario.accessToken}`)
        .expect(200);
      expect(repasse.body).toMatchObject({ valorTotal: 40 });
    });

    it('COMPRADOR autenticado nao pode acessar GET /admin/lotes/:id/pagamento -- 403 SEM_PERMISSAO', async () => {
      const comprador = await cadastrarCompradorEFazerLogin('admin-pr-sem-permissao');
      const resposta = await request(app.getHttpServer())
        .get('/admin/lotes/qualquer-id/pagamento')
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .expect(403);
      expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
    });
  });

  describe('Descoberta de lotes e historico de pedidos (F2)', () => {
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

    async function criarLote(produtoId: string, fornecedorId: string, status: string) {
      const lote = await admin.lote.create({ data: { produtoId, fornecedorId, hubId, status: status as never } });
      return lote.id as string;
    }

    it('GET /lotes-abertos sem token -> 401 NAO_AUTENTICADO', async () => {
      const resposta = await request(app.getHttpServer()).get('/lotes-abertos').expect(401);
      expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
    });

    it('FORNECEDOR autenticado nao pode acessar GET /lotes-abertos -- 403 SEM_PERMISSAO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('lotes-abertos-sem-permissao');
      const resposta = await request(app.getHttpServer())
        .get('/lotes-abertos')
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(403);
      expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
    });

    it('GET /lotes-abertos devolve so lotes ABERTO, com produto/hub incluidos', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('lotes-abertos-a');
      const comprador = await cadastrarCompradorEFazerLogin('lotes-abertos-a-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto lotes-abertos A');
      const loteAberto = await criarLote(produto, fornecedor.fornecedorId, 'ABERTO');
      await criarLote(produto, fornecedor.fornecedorId, 'CANDIDATO');

      const resposta = await request(app.getHttpServer())
        .get('/lotes-abertos')
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .expect(200);

      expect(resposta.body.items.every((l: { status: string }) => l.status === 'ABERTO')).toBe(true);
      const encontrado = resposta.body.items.find((l: { id: string }) => l.id === loteAberto);
      expect(encontrado).toMatchObject({
        produto: { name: 'Produto lotes-abertos A' },
        hub: { name: `Hub ${PREFIXO_TESTE}` },
      });
    });

    it('GET /pedidos sem token -> 401 NAO_AUTENTICADO', async () => {
      const resposta = await request(app.getHttpServer()).get('/pedidos').expect(401);
      expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
    });

    it('FORNECEDOR autenticado nao pode acessar GET /pedidos -- 403 SEM_PERMISSAO', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('pedidos-sem-permissao');
      const resposta = await request(app.getHttpServer())
        .get('/pedidos')
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(403);
      expect(resposta.body.error.code).toBe('SEM_PERMISSAO');
    });

    it('GET /pedidos isola por comprador (RLS, nao WHERE) e inclui dados do lote', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('pedidos-a-fornecedor');
      const compradorX = await cadastrarCompradorEFazerLogin('pedidos-a-x');
      const compradorY = await cadastrarCompradorEFazerLogin('pedidos-a-y');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto pedidos A');
      const loteId = await criarLote(produto, fornecedor.fornecedorId, 'ABERTO');

      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorY.accessToken}`)
        .send({ quantidade: 5 })
        .expect(201);

      const listaX = await request(app.getHttpServer())
        .get('/pedidos')
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .expect(200);

      expect(listaX.body.items.length).toBe(1);
      expect(listaX.body.items[0]).toMatchObject({
        quantidade: 10,
        avaliacao: null,
        lote: { status: 'ABERTO', motivoCancelamento: null, produto: { name: 'Produto pedidos A' } },
      });
    });
  });

  describe('Fechamento de lote (F3) -- ABERTO->FECHADO->DESPACHADO->ENTREGUE', () => {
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

    async function criarLoteAberto(produtoId: string, fornecedorId: string) {
      const lote = await admin.lote.create({ data: { produtoId, fornecedorId, hubId, status: 'ABERTO' } });
      return lote.id as string;
    }

    it('POST /lotes/:id/fechar sem token -> 401 NAO_AUTENTICADO', async () => {
      const resposta = await request(app.getHttpServer()).post('/lotes/qualquer-id/fechar').expect(401);
      expect(resposta.body.error.code).toBe('NAO_AUTENTICADO');
    });

    it('fechar lote que nao esta ABERTO -- 409 TRANSICAO_INVALIDA', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('fechar-a-fornecedor');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto fechar A');
      const loteId = await admin.lote
        .create({ data: { produtoId: produto, fornecedorId: fornecedor.fornecedorId, hubId, status: 'CANDIDATO' } })
        .then((l) => l.id);

      const resposta = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/fechar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(409);
      expect(resposta.body.error.code).toBe('TRANSICAO_INVALIDA');
    });

    it('fluxo completo: fechar -> despachar -> entregar -> avaliar, com costShare/Pagamento/Repasse calculados', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('fluxo-fornecedor');
      const compradorX = await cadastrarCompradorEFazerLogin('fluxo-x');
      const compradorY = await cadastrarCompradorEFazerLogin('fluxo-y');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto fluxo completo');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const pedidoX = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .send({ quantidade: 20 })
        .expect(201);
      const pedidoY = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${compradorY.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      // Hub fixture (beforeAll): fixedDispatchCost=100, variableCostPerM3=10.
      // volume = (20+10) * 0.04 = 1.2 m3 -> totalCost = 100 + 10*1.2 = 112.
      const fechado = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/fechar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);
      expect(fechado.body.status).toBe('FECHADO');
      expect(fechado.body.totalCost).toBeCloseTo(112);

      const despachado = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/despachar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);
      expect(despachado.body.status).toBe('DESPACHADO');
      expect(despachado.body.dispatchDate).not.toBeNull();

      const entregue = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/entregar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);
      expect(entregue.body.status).toBe('ENTREGUE');

      const pagamentoX = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/pagamento`)
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .expect(200);
      // pedidoX: volume 0.8 m3 de 1.2 totais -> 2/3 * 112 = 74.666...
      expect(pagamentoX.body.status).toBe('LIBERADO');
      expect(pagamentoX.body.valor).toBeCloseTo(74.67, 1);

      const repasse = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/repasse`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(200);
      expect(repasse.body.status).toBe('AGUARDANDO');
      expect(repasse.body.valorTotal).toBeCloseTo(112);

      const avaliacao = await request(app.getHttpServer())
        .post('/avaliacoes')
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .send({ pedidoLoteId: pedidoX.body.id, rating: 5, comment: 'chegou rapido' })
        .expect(201);
      expect(avaliacao.body.rating).toBe(5);

      const segundaTentativa = await request(app.getHttpServer())
        .post('/avaliacoes')
        .set('Authorization', `Bearer ${compradorX.accessToken}`)
        .send({ pedidoLoteId: pedidoX.body.id, rating: 1 })
        .expect(409);
      expect(segundaTentativa.body.error.code).toBe('AVALIACAO_JA_EXISTE');

      const avaliacaoDeY = await request(app.getHttpServer())
        .post('/avaliacoes')
        .set('Authorization', `Bearer ${compradorY.accessToken}`)
        .send({ pedidoLoteId: pedidoY.body.id, rating: 3 })
        .expect(201);

      const publicas = await request(app.getHttpServer())
        .get(`/avaliacoes?fornecedorId=${fornecedor.fornecedorId}`)
        .expect(200);
      expect(publicas.body.items.length).toBeGreaterThanOrEqual(2);
      expect(publicas.body.items[0]).not.toHaveProperty('compradorId');
      expect(publicas.body.mediaRating).toBeCloseTo((5 + 3) / 2, 1);

      void avaliacaoDeY;
    });

    it('avaliar pedido de lote ainda ABERTO -- 409 AVALIACAO_NAO_PERMITIDA', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('nao-permitida-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('nao-permitida-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto nao permitida');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const pedido = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      const resposta = await request(app.getHttpServer())
        .post('/avaliacoes')
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ pedidoLoteId: pedido.body.id, rating: 4 })
        .expect(409);
      expect(resposta.body.error.code).toBe('AVALIACAO_NAO_PERMITIDA');
    });

    it('fechar -> marcar nao despachado: reembolsa Pagamento e ainda libera avaliacao', async () => {
      const fornecedor = await cadastrarFornecedorEFazerLogin('nao-despachou-fornecedor');
      const comprador = await cadastrarCompradorEFazerLogin('nao-despachou-comprador');
      const produto = await criarProdutoDoFornecedor(fornecedor, 'Produto nao despachou');
      const loteId = await criarLoteAberto(produto, fornecedor.fornecedorId);

      const pedido = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/aderir`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ quantidade: 10 })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/lotes/${loteId}/fechar`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);

      const cancelado = await request(app.getHttpServer())
        .post(`/lotes/${loteId}/marcar-nao-despachado`)
        .set('Authorization', `Bearer ${fornecedor.accessToken}`)
        .expect(201);
      expect(cancelado.body.status).toBe('CANCELADO');
      expect(cancelado.body.motivoCancelamento).toBe('FORNECEDOR_NAO_DESPACHOU');

      const pagamento = await request(app.getHttpServer())
        .get(`/lotes/${loteId}/pagamento`)
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .expect(200);
      expect(pagamento.body.status).toBe('REEMBOLSADO');

      const avaliacao = await request(app.getHttpServer())
        .post('/avaliacoes')
        .set('Authorization', `Bearer ${comprador.accessToken}`)
        .send({ pedidoLoteId: pedido.body.id, rating: 2, comment: 'fornecedor nao despachou' })
        .expect(201);
      expect(avaliacao.body.rating).toBe(2);
    });
  });
});
