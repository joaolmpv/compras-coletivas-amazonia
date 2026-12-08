/**
 * OE4 -- script standalone (nao NestJS) de geracao de dados simulados.
 *
 * Gera N fornecedores, cada um com um parametro OCULTO de qualidade real
 * `thetaF` (uniforme entre 0 e 1) que NUNCA entra em nenhuma formula de
 * score (nem em metricas.service.ts, nem em reputacao.service.ts) --
 * so e usado aqui, pra gerar com RUIDO os dados OBSERVAVEIS (lotes,
 * despachos, cancelamentos, avaliacoes) que a aplicacao de fato ve.
 * `analisar-correlacao.ts` depois testa se o indice composto (calculado
 * so a partir do observavel) recupera esse sinal oculto -- e assim que
 * se valida uma metodologia de score contra uma "verdade" que, numa
 * situacao real, nao estaria disponivel (ver docs/oe4-parametros.md).
 *
 * RNG seedado (mulberry32, seed fixo) para reprodutibilidade -- nenhum
 * parametro de geracao foi reajustado depois de ver o resultado da
 * correlacao (regra #9 do CLAUDE.md).
 *
 * Roda com DIRECT_URL (superuser postgres, bypassa RLS) -- mesmo padrao
 * das fixtures diretas usadas nos testes e2e deste projeto.
 */
import { PrismaClient, type MotivoCancelamento, type StatusLote } from '@prisma/client';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SEED = 20261208;
const N_FORNECEDORES = 50;
const LOTES_POR_FORNECEDOR = 40;
const MINIMO_AVALIACOES = 20;
const PRAZO_MAXIMO_ESPERA_DIAS = 7;
const PREFIXO = 'OE4-SEED';

export function mulberry32(seed: number) {
  let estado = seed;
  return function (): number {
    estado |= 0;
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(SEED);

export function clamp(valor: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, valor));
}

const FRASES_POSITIVAS = [
  'Produto excelente, chegou rapido e bem embalado, recomendo!',
  'Atendimento otimo, entrega dentro do prazo, voltarei a comprar.',
  'Muito satisfeito, qualidade acima do esperado.',
  'Entrega rapida e produto exatamente como anunciado, nota 10.',
];
const FRASES_NEUTRAS = [
  'O pedido chegou dentro do prazo normal, sem problemas.',
  'Produto conforme descrito, nada de especial.',
  'Entrega ocorreu como esperado.',
];
const FRASES_NEGATIVAS = [
  'O produto chegou com defeito, muito insatisfeito.',
  'Atraso grande na entrega, nao recomendo.',
  'Qualidade ruim, nao correspondeu ao anunciado.',
  'Pessimo atendimento, demorou muito mais que o prometido.',
];

function escolher<T>(lista: T[]): T {
  return lista[Math.floor(rng() * lista.length)];
}

export function gerarComentarioERating(thetaF: number): { rating: number; comment: string } {
  const ratingBase = 1 + 4 * thetaF;
  const ruido = (rng() - 0.5) * 1.6;
  const rating = Math.round(clamp(ratingBase + ruido, 1, 5));
  const comment = rating <= 2 ? escolher(FRASES_NEGATIVAS) : rating === 3 ? escolher(FRASES_NEUTRAS) : escolher(FRASES_POSITIVAS);
  return { rating, comment };
}

type LoteSimulado = {
  status: StatusLote;
  motivoCancelamento: MotivoCancelamento | null;
  createdAt: Date;
  dispatchDate: Date | null;
  elegivelAvaliacao: boolean;
};

export function gerarLote(thetaF: number, createdAt: Date): LoteSimulado {
  // Fornecedor pior (thetaF baixo) entrega bem menos -- faixa 30%-95% de
  // proposito (contraste suficiente pra correlacao ter chance de
  // aparecer, mas sem ser determinístico/trivial).
  const limiarEntrega = 0.3 + 0.65 * thetaF;
  const rollEntrega = rng();

  if (rollEntrega < limiarEntrega) {
    // Despacho: melhor fornecedor despacha mais perto do prazo. atraso
    // base cai de ~8 dias (thetaF=0) pra ~0 dias (thetaF=1), + ruido.
    const atrasoBase = 8 * (1 - thetaF);
    const ruido = (rng() - 0.5) * 4;
    const diasDespacho = Math.max(1, Math.round(atrasoBase + ruido));
    const dispatchDate = new Date(createdAt.getTime() + diasDespacho * 86_400_000);
    return { status: 'ENTREGUE', motivoCancelamento: null, createdAt, dispatchDate, elegivelAvaliacao: true };
  }

  const rollFalha = rng();
  if (rollFalha < 0.4) {
    // Fechou mas nao despachou -- unico motivo de cancelamento que ainda
    // libera avaliacao (fn_avaliacao_requer_entregue).
    return {
      status: 'CANCELADO',
      motivoCancelamento: 'FORNECEDOR_NAO_DESPACHOU',
      createdAt,
      dispatchDate: null,
      elegivelAvaliacao: true,
    };
  }
  if (rollFalha < 0.7) {
    return {
      status: 'CANCELADO',
      motivoCancelamento: 'FORNECEDOR_RECUSOU',
      createdAt,
      dispatchDate: null,
      elegivelAvaliacao: false,
    };
  }
  // Ainda CANDIDATO -- fornecedor nunca respondeu (penaliza taxaResposta).
  return { status: 'CANDIDATO', motivoCancelamento: null, createdAt, dispatchDate: null, elegivelAvaliacao: false };
}

async function main() {
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

  console.log(`[seed-reputacao] limpando dados de rodadas anteriores (prefixo ${PREFIXO})...`);
  // Lote nao tem relacao direta "fornecedor" navegavel (so fornecedorId
  // escalar denormalizado + produtoFornecedor via FK composta) -- busca
  // os ids antes de limpar as tabelas dependentes.
  const fornecedoresAntigos = await prisma.fornecedor.findMany({
    where: { document: { startsWith: PREFIXO } },
    select: { id: true },
  });
  const idsAntigos = fornecedoresAntigos.map((f) => f.id);
  await prisma.avaliacao.deleteMany({ where: { fornecedorId: { in: idsAntigos } } });
  await prisma.pedidoLote.deleteMany({ where: { lote: { fornecedorId: { in: idsAntigos } } } });
  await prisma.lote.deleteMany({ where: { fornecedorId: { in: idsAntigos } } });
  await prisma.disponibilidadeFornecedor.deleteMany({ where: { fornecedorId: { in: idsAntigos } } });
  await prisma.produto.deleteMany({ where: { fornecedorId: { in: idsAntigos } } });
  await prisma.fornecedor.deleteMany({ where: { id: { in: idsAntigos } } });
  await prisma.comprador.deleteMany({ where: { document: { startsWith: PREFIXO } } });
  await prisma.hubLogistico.deleteMany({ where: { name: { startsWith: PREFIXO } } });

  const hub = await prisma.hubLogistico.create({
    data: { name: `${PREFIXO} Hub`, city: 'Manaus', fixedDispatchCost: 100, variableCostPerM3: 10, capacityM3: 100_000 },
  });

  // Pool pequeno de compradores reusado entre fornecedores -- cada
  // PedidoLote e de um lote distinto, @@unique([loteId, compradorId])
  // nunca colide.
  const compradores = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      prisma.comprador.create({
        data: {
          name: `${PREFIXO} Comprador ${i}`,
          document: `${PREFIXO}-COMPRADOR-${i}`,
          email: `${PREFIXO.toLowerCase()}-comprador-${i}@example.com`,
        },
      }),
    ),
  );

  const resultado: Array<{ fornecedorId: string; thetaF: number }> = [];

  for (let f = 0; f < N_FORNECEDORES; f++) {
    const thetaF = rng();

    const fornecedor = await prisma.fornecedor.create({
      data: { name: `${PREFIXO} Fornecedor ${f}`, document: `${PREFIXO}-FORN-${f}` },
    });

    const produto = await prisma.produto.create({
      data: {
        name: `${PREFIXO} Produto ${f}`,
        precoPorUnidade: 10,
        unidadeComercial: 'unidade',
        pesoPorUnidadeKg: 20,
        volumePorUnidadeM3: 0.05,
        fornecedorId: fornecedor.id,
      },
    });

    // Vigencia cobrindo TODOS os lotes simulados (vigenciaInicio bem
    // anterior a qualquer createdAt gerado abaixo) -- simplifica a busca
    // de "disponibilidade vigente" em metricas.service.ts pra sempre
    // achar esta mesma linha.
    await prisma.disponibilidadeFornecedor.create({
      data: {
        produtoId: produto.id,
        fornecedorId: fornecedor.id,
        hubId: hub.id,
        quantidadeMinima: 1,
        quantidadeMaxima: 1000,
        prazoMaximoEsperaDias: PRAZO_MAXIMO_ESPERA_DIAS,
        vigenciaInicio: new Date(Date.now() - (LOTES_POR_FORNECEDOR + 10) * 86_400_000),
      },
    });

    const lotes: LoteSimulado[] = [];
    for (let i = 0; i < LOTES_POR_FORNECEDOR; i++) {
      const createdAt = new Date(Date.now() - (LOTES_POR_FORNECEDOR - i) * 86_400_000);
      lotes.push(gerarLote(thetaF, createdAt));
    }

    // Garantia estrutural (nao e "ajustar pra bater criterio" -- e um
    // requisito explicito do enunciado: minimo 20 avaliacoes por
    // fornecedor): se a geracao probabilistica deixou menos elegiveis
    // que o minimo, completa com lotes ENTREGUE extras na mesma logica
    // de ruido, SEM alterar os lotes ja gerados nem o resultado da
    // correlacao em si.
    let elegiveis = lotes.filter((l) => l.elegivelAvaliacao).length;
    while (elegiveis < MINIMO_AVALIACOES) {
      const createdAt = new Date(Date.now() - (LOTES_POR_FORNECEDOR + lotes.length) * 86_400_000);
      const atrasoBase = 8 * (1 - thetaF);
      const diasDespacho = Math.max(1, Math.round(atrasoBase + (rng() - 0.5) * 4));
      lotes.push({
        status: 'ENTREGUE',
        motivoCancelamento: null,
        createdAt,
        dispatchDate: new Date(createdAt.getTime() + diasDespacho * 86_400_000),
        elegivelAvaliacao: true,
      });
      elegiveis++;
    }

    let indiceComprador = 0;
    for (const loteSimulado of lotes) {
      const lote = await prisma.lote.create({
        data: {
          produtoId: produto.id,
          fornecedorId: fornecedor.id,
          hubId: hub.id,
          status: loteSimulado.status,
          motivoCancelamento: loteSimulado.motivoCancelamento,
          createdAt: loteSimulado.createdAt,
          dispatchDate: loteSimulado.dispatchDate,
          totalQuantidade: loteSimulado.elegivelAvaliacao ? 10 : 0,
        },
      });

      if (!loteSimulado.elegivelAvaliacao) continue;

      const comprador = compradores[indiceComprador % compradores.length];
      indiceComprador++;

      // trg_pedidolote_requer_lote_aberto exige lote ABERTO no INSERT --
      // estes lotes ja nascem em estado terminal (ENTREGUE/CANCELADO),
      // mesmo padrao de bypass usado em rls-isolation.sql e nos e2e de
      // avaliacoes (desabilita so pra este INSERT).
      await prisma.$executeRawUnsafe('ALTER TABLE "PedidoLote" DISABLE TRIGGER trg_pedidolote_requer_lote_aberto');
      const pedidoLote = await prisma.pedidoLote.create({
        data: { loteId: lote.id, compradorId: comprador.id, quantidade: 10, costShare: 50 },
      });
      await prisma.$executeRawUnsafe('ALTER TABLE "PedidoLote" ENABLE TRIGGER trg_pedidolote_requer_lote_aberto');

      const { rating, comment } = gerarComentarioERating(thetaF);
      await prisma.avaliacao.create({
        data: { fornecedorId: fornecedor.id, compradorId: comprador.id, pedidoLoteId: pedidoLote.id, rating, comment },
      });
    }

    resultado.push({ fornecedorId: fornecedor.id, thetaF });
    console.log(`[seed-reputacao] fornecedor ${f + 1}/${N_FORNECEDORES} (thetaF=${thetaF.toFixed(3)}) -- ${elegiveis} avaliacoes`);
  }

  const caminhoSaida = join(__dirname, 'seed-output.json');
  writeFileSync(caminhoSaida, JSON.stringify(resultado, null, 2));
  console.log(`[seed-reputacao] concluido -- ${resultado.length} fornecedores. Saida em ${caminhoSaida}`);

  await prisma.$disconnect();
}

// So dispara ao rodar como script -- nao quando importado (ex: pelos
// testes unitarios de gerarLote/gerarComentarioERating/mulberry32).
if (require.main === module) {
  main().catch(async (err) => {
    console.error('[seed-reputacao] erro fatal:', err);
    process.exit(1);
  });
}
