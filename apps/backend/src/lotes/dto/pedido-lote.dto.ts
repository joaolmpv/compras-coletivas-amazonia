import { z } from 'zod';

// D-C: quantidade em unidadeComercial do Produto do lote (mesmo raciocinio
// de PedidoLote.quantidade no schema) -- nunca m3 direto no payload.
export const AderirLoteSchema = z.object({
  quantidade: z.number().positive(),
});
export type AderirLoteDto = z.infer<typeof AderirLoteSchema>;
