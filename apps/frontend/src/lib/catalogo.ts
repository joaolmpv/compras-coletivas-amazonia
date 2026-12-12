import { fetchApi } from "./api";
import type { Fornecedor, Paginado, Produto } from "./types";

// GET /produtos e publico (ver apps/backend/src/catalogo/produtos.controller.ts)
// -- sem accessToken aqui. fornecedorId (F2): filtro de negocio aceito pelo
// proprio endpoint publico (ListarProdutosQuerySchema), usado pelas paginas
// do fornecedor pra listar so os proprios produtos (ex: popular um select).
export async function listarProdutos(
  page: number,
  pageSize = 12,
  fornecedorId?: string,
): Promise<Paginado<Produto>> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (fornecedorId) params.set("fornecedorId", fornecedorId);
  return fetchApi<Paginado<Produto>>(`/produtos?${params.toString()}`);
}

// GET /fornecedores/:id e publico (ver apps/backend/src/catalogo/
// fornecedores.controller.ts) -- sem accessToken. F3: perfil publico do
// fornecedor.
export async function buscarFornecedor(id: string): Promise<Fornecedor> {
  return fetchApi<Fornecedor>(`/fornecedores/${id}`);
}

// GET /fornecedores (lista paginada, tambem publica) -- PARTE 3: tela
// admin usa isto pra mostrar reputationScore de todos.
export async function listarFornecedores(page: number, pageSize = 20): Promise<Paginado<Fornecedor>> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return fetchApi<Paginado<Fornecedor>>(`/fornecedores?${params.toString()}`);
}
