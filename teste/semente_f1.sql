-- Semente mínima do banco "f1" dos testes teste_v24.py, teste_v25.py e teste_v32.py (só Postgres local, nunca produção).
-- semente mínima para os testes v24/v25/v32 (banco "f1")
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'teste@dtcar.local') on conflict do nothing;
insert into perfis (id, nome, email, papel, ativo) values ('00000000-0000-0000-0000-0000000000f1', 'TESTE', 'teste@dtcar.local', 'admin', true)
  on conflict (id) do update set papel = 'admin', ativo = true;
insert into clientes (nome, telefone) select 'CLIENTE TESTE', '27999990001' where not exists (select 1 from clientes where telefone = '27999990001');
do $$ begin execute format('alter database %I set request.jwt.claim.sub = %L', current_database(), '00000000-0000-0000-0000-0000000000f1'); end $$;
