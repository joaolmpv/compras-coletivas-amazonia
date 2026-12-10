import { z } from 'zod';
import { StatusLote } from '@prisma/client';
import { PaginacaoQuerySchema } from '../../common/pagination';

export const ListarLotesQuerySchema = PaginacaoQuerySchema.extend({
  status: z.nativeEnum(StatusLote).optional(),
});
export type ListarLotesQuery = z.infer<typeof ListarLotesQuerySchema>;
