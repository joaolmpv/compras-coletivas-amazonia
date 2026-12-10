import { z } from 'zod';
import { PaginacaoQuerySchema } from '../../common/pagination';

export const CriarAvaliacaoSchema = z.object({
  pedidoLoteId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().optional(),
});
export type CriarAvaliacaoDto = z.infer<typeof CriarAvaliacaoSchema>;

export const ListarAvaliacoesQuerySchema = PaginacaoQuerySchema.extend({
  fornecedorId: z.string().min(1),
});
export type ListarAvaliacoesQuery = z.infer<typeof ListarAvaliacoesQuerySchema>;
