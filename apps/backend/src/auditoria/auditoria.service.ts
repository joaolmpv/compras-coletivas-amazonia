import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import type { Prisma, PrismaClient } from '@prisma/client';

// Mesmo valor usado dentro de fn_registrar_auditoria (migration
// 20261209120000) pra primeira linha da cadeia -- 64 zeros, mesmo
// tamanho hex de um sha256.
export const GENESIS_HASH = '0'.repeat(64);

export interface RegistrarAuditoriaParams {
  entidade: string;
  entidadeId: string;
  acao: string;
  /** null = job automatico/sistema (sem ator humano). */
  atorId: string | null;
  dadosDepois: Record<string, unknown>;
  versaoAlgoritmo?: string;
  hashEntrada?: string;
}

export interface ResultadoVerificacaoCadeia {
  totalLinhas: number;
  integra: boolean;
  primeiraQuebraId: string | null;
  detalhe: string | null;
}

type ClientePrisma = Pick<PrismaClient, '$queryRaw' | '$executeRawUnsafe'>;

type LinhaAuditoriaRaw = {
  id: string;
  entidade: string;
  entidadeId: string;
  acao: string;
  dadosDepoisTexto: string;
  hashAnterior: string;
  hashAtual: string;
  createdAtTexto: string;
};

/** E6 -- auditoria com hash encadeado. `registrar` chama
 * fn_registrar_auditoria (SECURITY DEFINER, dono app_definer -- ver
 * migration 20261209120000) pra calcular e gravar o proximo elo da
 * cadeia, dentro da MESMA transacao da mutacao de negocio que chamou
 * (se a mutacao faz rollback, a linha de auditoria tambem nao persiste
 * -- nao existe "auditoria de uma coisa que nao aconteceu",
 * docs/design-backend.md secao 6). `app_service`/`app_auth` so precisam
 * de GRANT EXECUTE na funcao, nunca SELECT/INSERT direto na tabela. */
@Injectable()
export class AuditoriaService {
  async registrar(tx: Prisma.TransactionClient, params: RegistrarAuditoriaParams): Promise<void> {
    await tx.$queryRaw`
      SELECT * FROM fn_registrar_auditoria(
        ${params.entidade},
        ${params.entidadeId},
        ${params.acao},
        ${params.atorId},
        ${JSON.stringify(params.dadosDepois)}::jsonb,
        ${params.versaoAlgoritmo ?? null},
        ${params.hashEntrada ?? null}
      )
    `;
  }

  /** Recalcula a cadeia do zero e compara com o que esta gravado --
   * detecta qualquer alteracao de uma linha historica (mesmo via acesso
   * direto ao banco, fora da aplicacao). Le "dadosDepois"::text e
   * "createdAt"::text diretamente no SQL (nao o valor ja desserializado
   * pelo Prisma) e fixa TimeZone=UTC na sessao antes do SELECT -- as
   * MESMAS representacoes textuais que fn_registrar_auditoria usou pra
   * calcular o hash original (migration 20261209121000); comparar contra
   * um JSON.stringify/Date.toISOString() do lado do Node produziria um
   * texto diferente (ordem de chaves do jsonb, formato de timestamptz) e
   * daria falso positivo de cadeia quebrada em toda linha. */
  async verificarCadeia(prisma: ClientePrisma): Promise<ResultadoVerificacaoCadeia> {
    await prisma.$executeRawUnsafe("SET LOCAL TIME ZONE 'UTC'");
    const linhas = await prisma.$queryRaw<LinhaAuditoriaRaw[]>`
      SELECT
        id,
        entidade,
        "entidadeId",
        acao,
        "dadosDepois"::text AS "dadosDepoisTexto",
        "hashAnterior",
        "hashAtual",
        "createdAt"::text AS "createdAtTexto"
      FROM "LogAuditoria"
      ORDER BY "createdAt" ASC, id ASC
    `;

    let hashEsperado = GENESIS_HASH;
    for (const linha of linhas) {
      if (linha.hashAnterior !== hashEsperado) {
        return {
          totalLinhas: linhas.length,
          integra: false,
          primeiraQuebraId: linha.id,
          detalhe: `hashAnterior da linha ${linha.id} nao corresponde ao hashAtual da linha anterior na cadeia`,
        };
      }

      const recalculado = createHash('sha256')
        .update(hashEsperado + linha.entidade + linha.entidadeId + linha.acao + linha.dadosDepoisTexto + linha.createdAtTexto)
        .digest('hex');

      if (recalculado !== linha.hashAtual) {
        return {
          totalLinhas: linhas.length,
          integra: false,
          primeiraQuebraId: linha.id,
          detalhe: `hashAtual da linha ${linha.id} nao corresponde ao conteudo gravado (adulteracao ou bug)`,
        };
      }

      hashEsperado = linha.hashAtual;
    }

    return { totalLinhas: linhas.length, integra: true, primeiraQuebraId: null, detalhe: null };
  }
}
