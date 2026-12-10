import { fetchApi } from "./api";
import type { HubLogistico, Paginado } from "./types";

// GET /hubs e publico (ver apps/backend/src/catalogo/hubs.controller.ts)
// -- sem accessToken aqui. pageSize alto: tabela de referencia pequena,
// usada pra popular selects de formulario (intencao/disponibilidade).
export async function listarHubs(): Promise<Paginado<HubLogistico>> {
  return fetchApi<Paginado<HubLogistico>>("/hubs?pageSize=100");
}
