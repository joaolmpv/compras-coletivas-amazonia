import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

// E7 (rate limiting) -- test/jest.setup.ts afrouxa THROTTLE_LIMIT e
// THROTTLE_AUTH_LIMIT pro resto do e2e (muitas contas criadas via
// /auth/* em sequencia rapida nao devem receber 429 por acidente). Este
// arquivo e o UNICO que reaperta os dois de proposito, exatamente pra
// testar o 429 de verdade -- os valores sao lidos do .env a cada
// requisicao (Resolvable<number> como funcao em AppModule/AuthController),
// entao sobrescrever process.env aqui, mesmo depois do modulo compilado,
// funciona.
describe('Rate limiting (e2e)', () => {
  let app: INestApplication<App>;
  const originais = {
    THROTTLE_LIMIT: process.env.THROTTLE_LIMIT,
    THROTTLE_TTL_MS: process.env.THROTTLE_TTL_MS,
    THROTTLE_AUTH_LIMIT: process.env.THROTTLE_AUTH_LIMIT,
    THROTTLE_AUTH_TTL_MS: process.env.THROTTLE_AUTH_TTL_MS,
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    process.env.THROTTLE_LIMIT = originais.THROTTLE_LIMIT;
    process.env.THROTTLE_TTL_MS = originais.THROTTLE_TTL_MS;
    process.env.THROTTLE_AUTH_LIMIT = originais.THROTTLE_AUTH_LIMIT;
    process.env.THROTTLE_AUTH_TTL_MS = originais.THROTTLE_AUTH_TTL_MS;
    await app.close();
  });

  it('limite ESTRITO em /auth/login: a Nª+1 tentativa dentro da janela recebe 429, nao a credencial invalida normal', async () => {
    process.env.THROTTLE_AUTH_LIMIT = '3';
    process.env.THROTTLE_AUTH_TTL_MS = '10000';

    const corpo = { email: 'nao-existe@example.com', senha: 'qualquer12345' };
    const respostas: number[] = [];
    for (let i = 0; i < 4; i++) {
      const resposta = await request(app.getHttpServer()).post('/auth/login').send(corpo);
      respostas.push(resposta.status);
    }

    expect(respostas.slice(0, 3)).toEqual([401, 401, 401]); // CREDENCIAIS_INVALIDAS, normal
    expect(respostas[3]).toBe(429); // 4a tentativa dentro da mesma janela de 10s
  });

  it('limite GLOBAL (rota publica sem @Throttle especifico): a Nª+1 requisicao na janela recebe 429 -- e o limite estrito de /auth/login (ja esgotado no teste anterior) nao bloqueia esta rota diferente', async () => {
    process.env.THROTTLE_LIMIT = '3';
    process.env.THROTTLE_TTL_MS = '10000';

    const respostas: number[] = [];
    for (let i = 0; i < 4; i++) {
      const resposta = await request(app.getHttpServer()).get('/produtos');
      respostas.push(resposta.status);
    }

    expect(respostas.slice(0, 3)).toEqual([200, 200, 200]);
    expect(respostas[3]).toBe(429);
  });
});
