-- D1 (deploy no Supabase, 09/12/2026): achado real ao verificar o projeto
-- apos o primeiro `migrate deploy` -- toda tabela criada pelas migrations
-- (rodando como "postgres") ganhou automaticamente REFERENCES/TRIGGER/
-- TRUNCATE para os roles "anon"/"authenticated" do Supabase. Origem:
-- `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public` ja vem
-- configurada pelo proprio Supabase na criacao do projeto (nao e algo
-- que este repositorio definiu) -- confirmado via pg_default_acl.
--
-- Este projeto nunca usa a Data API do Supabase (nenhum @supabase/
-- supabase-js, nenhuma leitura de SUPABASE_* no codigo -- so a conexao
-- Postgres direta via Prisma) -- anon/authenticated sao roles do
-- PostgREST que este backend nao usa, entao esses GRANTs sao pura
-- superficie de exposicao desnecessaria (anon/authenticated tem NOLOGIN,
-- so acessiveis via o Data API REST do proprio Supabase -- mas e exatamente
-- essa API que nao queremos expor aqui).
--
-- 2 partes: revoga o que ja foi concedido nas tabelas existentes, E a
-- regra de ACL padrao -- sem a segunda parte, a PROXIMA migration que
-- criar uma tabela nova reintroduziria o mesmo problema.
--
-- Condicional (DO block + IF EXISTS): "anon"/"authenticated" so existem
-- no Supabase, nao no Postgres local (Docker, tcc_db) -- esta mesma
-- migration precisa rodar sem erro nos dois ambientes (ambiente local
-- continua recebendo `migrate deploy` normalmente).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public '
      || 'REVOKE ALL PRIVILEGES ON TABLES FROM anon, authenticated';
  END IF;
END
$$;
