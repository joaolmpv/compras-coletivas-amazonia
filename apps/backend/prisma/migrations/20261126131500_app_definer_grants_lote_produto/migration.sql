-- Bug encontrado pelo proprio test:rls (nao em producao): a correcao de
-- fn_breakdown_lote (migration anterior, 20261126130611) passou a fazer
-- JOIN com "Lote" e "Produto" pra calcular volume_m3, mas a funcao roda
-- SECURITY DEFINER com os privilegios do DONO (app_definer), nao de quem
-- chama -- e app_definer so tinha GRANT SELECT em "PedidoLote" desde a
-- criacao original da funcao (E1). Faltava Lote/Produto.
GRANT SELECT ON "Lote" TO app_definer;
GRANT SELECT ON "Produto" TO app_definer;
