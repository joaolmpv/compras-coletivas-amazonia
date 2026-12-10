/**
 * OE4 -- script standalone (nao NestJS) de validacao do indice composto.
 *
 * Le seed-output.json (fornecedorId + thetaF oculto, gerado por
 * seed-reputacao.ts), chama calcularReputacao pra cada fornecedor (que
 * so ve dados observaveis -- nunca thetaF) e calcula a correlacao de
 * Pearson entre o reputationScore resultante e o thetaF oculto. Critério
 * do OE4 (CLAUDE.md secao 6): Pearson >= 0,6.
 *
 * Resultado honesto -- nenhum parametro de geracao ou peso do indice foi
 * reajustado depois de rodar isto (regra #9 do CLAUDE.md).
 */
import { PrismaClient } from '@prisma/client';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { calcularReputacao } from './reputacao.service';

type SeedEntrada = { fornecedorId: string; thetaF: number };

export function pearson(x: number[], y: number[]): number {
  const n = x.length;
  const mediaX = x.reduce((a, b) => a + b, 0) / n;
  const mediaY = y.reduce((a, b) => a + b, 0) / n;
  let numerador = 0;
  let somaQuadX = 0;
  let somaQuadY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mediaX;
    const dy = y[i] - mediaY;
    numerador += dx * dy;
    somaQuadX += dx * dx;
    somaQuadY += dy * dy;
  }
  const denominador = Math.sqrt(somaQuadX * somaQuadY);
  return denominador === 0 ? 0 : numerador / denominador;
}

export function interpretar(r: number): string {
  const abs = Math.abs(r);
  if (abs > 0.7) return 'forte';
  if (abs >= 0.4) return 'moderada';
  return 'fraca';
}

async function main() {
  const caminhoEntrada = join(__dirname, 'seed-output.json');
  const entradas: SeedEntrada[] = JSON.parse(readFileSync(caminhoEntrada, 'utf-8'));

  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

  const scores: number[] = [];
  const thetas: number[] = [];

  for (const [i, entrada] of entradas.entries()) {
    await calcularReputacao(entrada.fornecedorId, prisma);
    const fornecedor = await prisma.fornecedor.findUniqueOrThrow({
      where: { id: entrada.fornecedorId },
      select: { reputationScore: true },
    });
    scores.push(fornecedor.reputationScore!);
    thetas.push(entrada.thetaF);
    console.log(
      `[analisar-correlacao] ${i + 1}/${entradas.length} -- thetaF=${entrada.thetaF.toFixed(3)} reputationScore=${fornecedor.reputationScore!.toFixed(3)}`,
    );
  }

  const r = pearson(scores, thetas);
  const n = entradas.length;
  const interpretacao = interpretar(r);
  const criterioAtingido = Math.abs(r) >= 0.6;

  console.log('');
  console.log(`Correlacao de Pearson (reputationScore x thetaF oculto): r = ${r.toFixed(4)}`);
  console.log(`n = ${n} fornecedores`);
  console.log(`Interpretacao: correlacao ${interpretacao}`);
  console.log(`Criterio do OE4 (|r| >= 0,6): ${criterioAtingido ? 'ATINGIDO' : 'NAO ATINGIDO'}`);

  const caminhoSaida = join(__dirname, 'resultado-correlacao.json');
  writeFileSync(
    caminhoSaida,
    JSON.stringify({ r, n, interpretacao, criterioAtingido, scores, thetas }, null, 2),
  );
  console.log(`Resultado salvo em ${caminhoSaida}`);

  await prisma.$disconnect();
}

// So dispara ao rodar como script (`ts-node .../analisar-correlacao.ts`) --
// nao quando importado (ex: pelos testes unitarios de pearson/interpretar).
if (require.main === module) {
  main().catch(async (err) => {
    console.error('[analisar-correlacao] erro fatal:', err);
    process.exit(1);
  });
}
