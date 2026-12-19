#!/usr/bin/env bash
# Testa o supabase/v91.sql (fotos dos carros fora da config: tabela veiculo_figuras) no banco INTEIRO da oficina num Postgres local:
# monta schema.sql + v3…v90, põe 3 fotos em config.dados.figurasVeiculo (uma já na tabela com outra foto), roda o v91 DUAS vezes e confere.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v91.sh
set -euo pipefail
cd "$(dirname "$0")/.."
B=dtcar_teste_v91
export PGOPTIONS="-c client_min_messages=warning"
bash teste/montar_banco.sh $B 90 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
q() { psql -qtA -d $B -v ON_ERROR_STOP=1 -c "$1"; }
falhou=0
confere() { if [ "$2" = "$3" ]; then echo "ok  $1"; else echo "FALHOU $1: esperado [$3], veio [$2]"; falhou=1; fi; }

# config como em produção: fotos por placa + outros ajustes que não podem sumir; uma entrada inválida (número) que não é copiada
q "insert into public.config (id, dados) values (1, '{}') on conflict (id) do nothing"
q "update public.config set dados = coalesce(dados, '{}') || jsonb_build_object('nome', 'DTCAR', 'valorHora', 150,
   'figurasVeiculo', jsonb_build_object('ABC1D23', 'data:image/jpeg;base64,AAA', 'XYZ9K88', 'data:image/jpeg;base64,BBB', 'QQQ1Q11', 'data:image/jpeg;base64,CCC', 'RUIM000', 7)) where id = 1"
psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v91.sql >/dev/null
# o site antigo (sem atualizar) grava de novo a chave na config, com uma foto nova: rodar outra vez copia e tira
q "update public.config set dados = dados || jsonb_build_object('figurasVeiculo', jsonb_build_object('ABC1D23', 'data:image/jpeg;base64,VELHA', 'NOV0A00', 'data:image/jpeg;base64,NNN')) where id = 1"
psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v91.sql >/dev/null   # pode rodar 2 vezes
antes=$(q "select count(*)||'/'||string_agg(placa||'='||foto, ',' order by placa) from public.veiculo_figuras")
psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v91.sql >/dev/null   # 3ª vez: nada muda
depois=$(q "select count(*)||'/'||string_agg(placa||'='||foto, ',' order by placa) from public.veiculo_figuras")

confere "fotos copiadas para a tabela (a da tabela não é trocada pela velha da config)" "$antes" \
  "4/ABC1D23=data:image/jpeg;base64,AAA,NOV0A00=data:image/jpeg;base64,NNN,QQQ1Q11=data:image/jpeg;base64,CCC,XYZ9K88=data:image/jpeg;base64,BBB"
confere "rodar de novo não muda nada" "$depois" "$antes"
confere "config sem a chave figurasVeiculo" "$(q "select (dados ? 'figurasVeiculo')::text from public.config where id = 1")" "false"
confere "outros ajustes da config continuam" "$(q "select dados->>'nome'||'/'||(dados->>'valorHora') from public.config where id = 1")" "DTCAR/150"

# estrutura
confere "placa única" "$(q "select count(*) from pg_indexes where tablename='veiculo_figuras' and indexdef like '%UNIQUE%(placa)%'")" "1"
confere "gatilhos toca e exclusão" "$(q "select count(*) from pg_trigger where tgrelid='public.veiculo_figuras'::regclass and tgname in ('veiculo_figuras_toca','veiculo_figuras_exclusao')")" "2"
confere "RLS ligada" "$(q "select relrowsecurity::text from pg_class where oid='public.veiculo_figuras'::regclass")" "true"
confere "anon sem acesso" "$(q "select has_table_privilege('anon','public.veiculo_figuras','select')::text")" "false"
confere "restaurar_tabela aceita veiculo_figuras" "$(q "select (pg_get_functiondef('public.restaurar_tabela'::regproc) like '%''veiculo_figuras''%')::text")" "true"
confere "restaurar_tabela continua aceitando obd_leituras" "$(q "select (pg_get_functiondef('public.restaurar_tabela'::regproc) like '%''obd_leituras''%')::text")" "true"

# alteração atualiza a data; exclusão vai para a tabela exclusoes (banco do PC)
q "update public.veiculo_figuras set atualizado_em = '2026-01-01' where placa = 'XYZ9K88'"
q "update public.veiculo_figuras set foto = 'data:image/jpeg;base64,DDD' where placa = 'XYZ9K88'"
confere "alterar atualiza atualizado_em" "$(q "select (atualizado_em > '2026-06-01')::text from public.veiculo_figuras where placa = 'XYZ9K88'")" "true"
q "delete from public.veiculo_figuras where placa = 'QQQ1Q11'"
confere "exclusão registrada" "$(q "select count(*) from public.exclusoes where tabela = 'veiculo_figuras'")" "1"

# permissões pelo login: mecânico lê e não grava; administrador grava (upsert pela placa, como a tela)
q "insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'adm@x.test'), ('22222222-2222-2222-2222-222222222222', 'mec@x.test') on conflict do nothing"
q "set session_replication_role = replica; insert into public.perfis (id, nome, papel) values ('11111111-1111-1111-1111-111111111111', 'ADM', 'admin'), ('22222222-2222-2222-2222-222222222222', 'MEC', 'mecanico')
   on conflict (id) do update set papel = excluded.papel, ativo = true"
como() { psql -qtA -d $B -v ON_ERROR_STOP=1 -c "select set_config('request.jwt.claim.sub', '$1', false); set role authenticated; $2" 2>&1 | tail -1; }
confere "mecânico lê as fotos" "$(como 22222222-2222-2222-2222-222222222222 "select count(*) from public.veiculo_figuras")" "3"
confere "mecânico não grava" "$(como 22222222-2222-2222-2222-222222222222 "insert into public.veiculo_figuras (placa, foto) values ('MEC0000', 'x')" | grep -c 'row-level security')" "1"
confere "administrador grava (upsert pela placa)" "$(como 11111111-1111-1111-1111-111111111111 "insert into public.veiculo_figuras (placa, foto) values ('ABC1D23', 'data:image/jpeg;base64,EEE') on conflict (placa) do update set foto = excluded.foto returning foto")" "data:image/jpeg;base64,EEE"

# trava da etapa final: se uma placa da config não estiver na tabela, para e não apaga nada da config
q "update public.config set dados = dados || '{\"figurasVeiculo\": {\"ZZZ0Z00\": \"data:image/jpeg;base64,ZZZ\"}}' where id = 1"
q "create or replace rule sem_copia as on insert to public.veiculo_figuras do instead nothing"
saida=$(psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v91.sql 2>&1 || true)
q "drop rule sem_copia on public.veiculo_figuras"
confere "etapa final para quando falta foto na tabela" "$(echo "$saida" | grep -c 'não chegaram à tabela')" "1"
confere "e a config continua com a chave" "$(q "select (dados ? 'figurasVeiculo')::text from public.config where id = 1")" "true"

[ $falhou = 0 ] && echo "v91 OK" || { echo "v91 FALHOU"; exit 1; }
