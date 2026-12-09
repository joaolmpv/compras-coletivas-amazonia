import { AuditoriaService, GENESIS_HASH } from './auditoria.service';
import { createHash } from 'crypto';

function hash(hashAnterior: string, entidade: string, entidadeId: string, acao: string, dadosDepois: string, createdAt: string): string {
  return createHash('sha256')
    .update(hashAnterior + entidade + entidadeId + acao + dadosDepois + createdAt)
    .digest('hex');
}

function buildTxMock() {
  return { $queryRaw: jest.fn() };
}

function buildPrismaMock() {
  return { $queryRaw: jest.fn(), $executeRawUnsafe: jest.fn() };
}

describe('AuditoriaService', () => {
  let service: AuditoriaService;

  beforeEach(() => {
    service = new AuditoriaService();
  });

  describe('registrar', () => {
    it('chama fn_registrar_auditoria via $queryRaw na transacao recebida (nunca abre uma propria)', async () => {
      const tx = buildTxMock();
      tx.$queryRaw.mockResolvedValue([{}]);

      await service.registrar(tx as never, {
        entidade: 'Lote',
        entidadeId: 'l1',
        acao: 'FECHAR',
        atorId: 'usr-1',
        dadosDepois: { status: 'FECHADO' },
      });

      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('serializa dadosDepois como JSON (pro ::jsonb da funcao) e aceita atorId null (job automatico)', async () => {
      const tx = buildTxMock();
      tx.$queryRaw.mockResolvedValue([{}]);

      await service.registrar(tx as never, {
        entidade: 'Lote',
        entidadeId: 'l1',
        acao: 'CRIAR',
        atorId: null,
        dadosDepois: { status: 'CANDIDATO' },
      });

      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    });
  });

  describe('verificarCadeia', () => {
    it('fixa TimeZone=UTC na sessao antes de ler a cadeia', async () => {
      const prisma = buildPrismaMock();
      prisma.$queryRaw.mockResolvedValue([]);

      await service.verificarCadeia(prisma as never);

      expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith("SET LOCAL TIME ZONE 'UTC'");
    });

    it('cadeia vazia: integra, totalLinhas 0', async () => {
      const prisma = buildPrismaMock();
      prisma.$queryRaw.mockResolvedValue([]);

      const resultado = await service.verificarCadeia(prisma as never);

      expect(resultado).toEqual({ totalLinhas: 0, integra: true, primeiraQuebraId: null, detalhe: null });
    });

    it('cadeia com 2 linhas, nenhuma adulterada: integra', async () => {
      const prisma = buildPrismaMock();
      const dadosDepois1 = '{"status":"ABERTO"}';
      const createdAt1 = '2026-12-09 10:00:00+00';
      const hash1 = hash(GENESIS_HASH, 'Lote', 'l1', 'CRIAR', dadosDepois1, createdAt1);

      const dadosDepois2 = '{"status":"FECHADO"}';
      const createdAt2 = '2026-12-09 11:00:00+00';
      const hash2 = hash(hash1, 'Lote', 'l1', 'FECHAR', dadosDepois2, createdAt2);

      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'log1',
          entidade: 'Lote',
          entidadeId: 'l1',
          acao: 'CRIAR',
          dadosDepoisTexto: dadosDepois1,
          hashAnterior: GENESIS_HASH,
          hashAtual: hash1,
          createdAtTexto: createdAt1,
        },
        {
          id: 'log2',
          entidade: 'Lote',
          entidadeId: 'l1',
          acao: 'FECHAR',
          dadosDepoisTexto: dadosDepois2,
          hashAnterior: hash1,
          hashAtual: hash2,
          createdAtTexto: createdAt2,
        },
      ]);

      const resultado = await service.verificarCadeia(prisma as never);

      expect(resultado).toEqual({ totalLinhas: 2, integra: true, primeiraQuebraId: null, detalhe: null });
    });

    it('detecta hashAtual adulterado (conteudo da linha mudou, mas hashAnterior da proxima nao foi recalculado)', async () => {
      const prisma = buildPrismaMock();
      const dadosDepois1 = '{"status":"ABERTO"}';
      const createdAt1 = '2026-12-09 10:00:00+00';
      const hash1 = hash(GENESIS_HASH, 'Lote', 'l1', 'CRIAR', dadosDepois1, createdAt1);

      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'log1',
          entidade: 'Lote',
          entidadeId: 'l1',
          acao: 'CRIAR',
          // dadosDepois adulterado DEPOIS do hash ter sido calculado --
          // hashAtual gravado continua sendo o de "ABERTO".
          dadosDepoisTexto: '{"status":"ADULTERADO"}',
          hashAnterior: GENESIS_HASH,
          hashAtual: hash1,
          createdAtTexto: createdAt1,
        },
      ]);

      const resultado = await service.verificarCadeia(prisma as never);

      expect(resultado.integra).toBe(false);
      expect(resultado.primeiraQuebraId).toBe('log1');
      expect(resultado.detalhe).toContain('hashAtual');
    });

    it('detecta cadeia bifurcada (hashAnterior da linha nao bate com o hashAtual anterior)', async () => {
      const prisma = buildPrismaMock();
      prisma.$queryRaw.mockResolvedValue([
        {
          id: 'log1',
          entidade: 'Lote',
          entidadeId: 'l1',
          acao: 'CRIAR',
          dadosDepoisTexto: '{}',
          hashAnterior: 'nao-e-o-genesis-nem-um-hash-anterior-real',
          hashAtual: 'qualquer-coisa',
          createdAtTexto: '2026-12-09 10:00:00+00',
        },
      ]);

      const resultado = await service.verificarCadeia(prisma as never);

      expect(resultado.integra).toBe(false);
      expect(resultado.primeiraQuebraId).toBe('log1');
      expect(resultado.detalhe).toContain('hashAnterior');
    });
  });
});
