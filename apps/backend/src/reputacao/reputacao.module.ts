import { Inject, Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { calcularReputacao } from './reputacao.service';

// Wrapper injetavel fino sobre a funcao pura calcularReputacao -- reusa o
// PrismaService (pool de conexao) ja gerenciado pelo NestJS em vez de
// abrir um segundo, diferente do modo standalone dos scripts de
// seed/analise (que nao tem um app Nest rodando).
@Injectable()
export class ReputacaoService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  calcularReputacao(fornecedorId: string): Promise<void> {
    return calcularReputacao(fornecedorId, this.prisma);
  }
}

// OE4 -- separado de avaliacoes/ (F3, so CRUD de Avaliacao). Sem
// controller ainda: nenhuma rota HTTP foi pedida pro calculo do indice
// composto nesta etapa (so os scripts de seed/analise o chamam); o
// ReputacaoService fica pronto pra quando um endpoint for necessario.
@Module({
  providers: [ReputacaoService],
  exports: [ReputacaoService],
})
export class ReputacaoModule {}
