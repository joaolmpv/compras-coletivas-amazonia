import { z } from 'zod';
import { PaginacaoQuerySchema } from '../../common/pagination';

export const CriarIntencaoSchema = z.object({
  produtoId: z.string().min(1),
  hubId: z.string().min(1),
  // Em Produto.unidadeComercial, nao m3/kg -- mesmo padrao de
  // DisponibilidadeFornecedor/PedidoLote.
  quantidade: z.number().positive(),
  vigenciaFim: z.coerce.date().refine((d) => d > new Date(), {
    message: 'vigenciaFim precisa ser no futuro',
  }),
});
export type CriarIntencaoDto = z.infer<typeof CriarIntencaoSchema>;

export const ListarIntencoesQuerySchema = PaginacaoQuerySchema;
export type ListarIntencoesQuery = z.infer<typeof ListarIntencoesQuerySchema>;
