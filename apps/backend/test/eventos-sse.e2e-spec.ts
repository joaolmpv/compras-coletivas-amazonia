import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as http from 'http';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';

// E7 (SSE) -- teste REAL (conexao HTTP de verdade, servidor de verdade
// escutando numa porta, nao supertest.buffer() que so resolve quando a
// resposta TERMINA -- uma conexao SSE nunca termina sozinha). Prova o
// requisito de isolamento: um comprador que NAO participa de um lote
// (nem tem intencao casada pra ele) nunca recebe o evento desse lote no
// proprio stream, mesmo que o evento exista e tenha sido emitido de
// verdade no mesmo instante pra outro comprador.
const PREFIXO_TESTE = `e2e-sse-${Date.now()}`;

function emailDe(sufixo: string) {
  return `${PREFIXO_TESTE}-${sufixo}@example.com`;
}

function abrirSse(porta: number, path: string, token: string): { chunks: string[]; destruir: () => void } {
  const chunks: string[] = [];
  const req = http.request(
    { host: '127.0.0.1', port: porta, path, method: 'GET', headers: { Authorization: `Bearer ${token}` } },
    (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => chunks.push(chunk));
    },
  );
  req.end();
  return { chunks, destruir: () => req.destroy() };
}

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('EventosModule -- SSE de status de Lote (e2e, isolamento real)', () => {
  let app: INestApplication<App>;
  let porta: number;
  const admin = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

  let hubId: string;
  let produtoId: string;
  let fornecedorToken: string;
  let fornecedorId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    await app.listen(0); // porta real -- SSE precisa de um socket de verdade, nao in-process
    const servidor = app.getHttpServer() as unknown as http.Server;
    const endereco = servidor.address();
    porta = typeof endereco === 'object' && endereco ? endereco.port : 0;

    const hub = await admin.hubLogistico.create({
      data: { name: `Hub ${PREFIXO_TESTE}`, city: 'Manaus', fixedDispatchCost: 100, variableCostPerM3: 10, capacityM3: 1000 },
    });
    hubId = hub.id;

    const fornecedor = await cadastrarFornecedorEFazerLogin('fornecedor');
    fornecedorToken = fornecedor.accessToken;
    fornecedorId = fornecedor.fornecedorId;
    const produto = await request(app.getHttpServer())
      .post('/produtos')
      .set('Authorization', `Bearer ${fornecedorToken}`)
      .send({ name: 'Produto SSE', precoPorUnidade: 10, unidadeComercial: 'saco', pesoPorUnidadeKg: 50, volumePorUnidadeM3: 0.04 })
      .expect(201);
    produtoId = produto.body.id;
  });

  afterAll(async () => {
    await admin.pedidoLote.deleteMany({ where: { lote: { hubId } } });
    // IntencaoCompra.loteId -> Lote (ON DELETE RESTRICT) -- precisa sumir
    // ANTES do Lote (o teste ja apaga a sua propria no final do `it`, mas
    // isso aqui e defensivo -- se um teste futuro falhar antes de chegar
    // la, esta linha ainda limpa sem derrubar o lote.deleteMany abaixo).
    await admin.intencaoCompra.deleteMany({ where: { comprador: { email: { contains: PREFIXO_TESTE } } } });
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
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email, senha: 'senha12345' }).expect(201);
    const payload = JSON.parse(Buffer.from((login.body as { accessToken: string }).accessToken.split('.')[1], 'base64url').toString());
    return { accessToken: (login.body as { accessToken: string }).accessToken, fornecedorId: payload.perfilId as string };
  }

  async function cadastrarCompradorEFazerLogin(sufixo: string) {
    const email = emailDe(sufixo);
    const cadastro = await request(app.getHttpServer())
      .post('/auth/cadastro/comprador')
      .send({ name: `Comprador ${sufixo}`, document: `doc-${PREFIXO_TESTE}-${sufixo}`, email, senha: 'senha12345' })
      .expect(201);
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email, senha: 'senha12345' }).expect(201);
    return { accessToken: (login.body as { accessToken: string }).accessToken, compradorId: cadastro.body.id as string };
  }

  it('comprador que NAO tem intencao casada pro lote nunca recebe o evento -- comprador que tem, recebe', async () => {
    const compradorEnvolvido = await cadastrarCompradorEFazerLogin('envolvido');
    const compradorDeFora = await cadastrarCompradorEFazerLogin('de-fora');

    // Fixture direta (mesmo padrao de criarLoteCandidato em
    // lotes.e2e-spec.ts) -- simula o que CasamentoService.criarLoteCandidato
    // teria feito: Lote CANDIDATO + a IntencaoCompra do comprador
    // ENVOLVIDO (so dele) com loteId setado.
    const lote = await admin.lote.create({
      data: { produtoId, fornecedorId, hubId, status: 'CANDIDATO' },
    });
    const intencao = await admin.intencaoCompra.create({
      data: {
        compradorId: compradorEnvolvido.compradorId,
        produtoId,
        hubId,
        quantidade: 10,
        vigenciaFim: new Date(Date.now() + 86_400_000),
        status: 'CASADA',
        loteId: lote.id,
      },
    });

    const streamEnvolvido = abrirSse(porta, '/eventos/lotes/comprador', compradorEnvolvido.accessToken);
    const streamDeFora = abrirSse(porta, '/eventos/lotes/comprador', compradorDeFora.accessToken);
    await esperar(200); // tempo pra conexao SSE abrir e o header ':ok' chegar

    // Dispara o evento de verdade: fornecedor confirma o lote (CANDIDATO
    // -> ABERTO) -- LotesService.confirmar emite com compradorIds = quem
    // tem IntencaoCompra.loteId = este lote (so compradorEnvolvido).
    await request(app.getHttpServer())
      .post(`/lotes/${lote.id}/confirmar`)
      .set('Authorization', `Bearer ${fornecedorToken}`)
      .expect(201);

    await esperar(300); // tempo pro evento propagar pelo SSE

    streamEnvolvido.destruir();
    streamDeFora.destruir();

    const recebidoEnvolvido = streamEnvolvido.chunks.join('');
    const recebidoDeFora = streamDeFora.chunks.join('');

    expect(recebidoEnvolvido).toContain('event: lote-status');
    expect(recebidoEnvolvido).toContain(lote.id);
    expect(recebidoEnvolvido).toContain('"status":"ABERTO"');

    // Isolamento real: o comprador de fora recebeu SO o comentario inicial
    // (":ok"), nunca o evento deste lote.
    expect(recebidoDeFora).not.toContain(lote.id);
    expect(recebidoDeFora).not.toContain('event: lote-status');

    await admin.intencaoCompra.delete({ where: { id: intencao.id } });
  }, 15_000);
});
