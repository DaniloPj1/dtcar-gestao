-- Cenários do v70 (orçamento de carro SEM PLACA vira O.S.). Roda depois de montar_banco.sh (até v69) + v70. Qualquer falha para o psql.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.config (id, dados) values (1, '{"garantiaDias": 90}') on conflict (id) do update set dados = excluded.dados;

-- A: sem placa, com marca e modelo (o caso do ORC-00008: Hilux do Franco)
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000070a1", "cliente": {"nome": "Franco", "telefone": "(27) 98123-5000"},
  "veiculo": {"placa": "", "marca": "Toyota", "modelo": "HILUX 2.5", "ano": "2013"}, "reclamacao": "Revisão de freios", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000070b1", "tipo": "servico", "descricao": "SUBST. SAPATA E TAMBOR", "qtd": 2, "valor_unit": 150}]}'::jsonb);
-- B: sem placa e sem marca/modelo -> continua barrado
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000070a2", "cliente": {"nome": "Sem Dados", "telefone": "(27) 98123-5001"},
  "veiculo": {"placa": "", "marca": "", "modelo": ""}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000070b2", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 10}]}'::jsonb);
-- C: placa digitada errada -> continua barrado (não vira "sem placa" por engano)
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000070a3", "cliente": {"nome": "Placa Errada", "telefone": "(27) 98123-5002"},
  "veiculo": {"placa": "ABC12", "marca": "Fiat", "modelo": "Uno", "ano": "2015"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000070b3", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 10}]}'::jsonb);
-- D: com placa válida (nada mudou para quem tem placa)
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000070a4", "cliente": {"nome": "Com Placa", "telefone": "(27) 98123-5003"},
  "veiculo": {"placa": "ABC1D23", "marca": "Fiat", "modelo": "Uno", "ano": "2015"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000070b4", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 10}]}'::jsonb);
create temp table antes as select (select count(*) from public.veiculos) veiculos, (select count(*) from public.ordens) ordens;

-- 1. prévia do sem placa: pode aprovar, avisa, não grava nada
do $$ declare r jsonb; a record; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000070a1', '{}', '', '', false);
  if not (r->>'pode_aprovar')::boolean or (r->>'gravado')::boolean or (r->>'total')::numeric <> 300 then raise exception 'FALHOU 1: prévia (%)', r; end if;
  if r::text not like '%Veículo sem placa%' then raise exception 'FALHOU 1b: faltou o aviso (%)', r; end if;
  if r ? 'erros' then raise exception 'FALHOU 1c: não devia ter erro (%)', r; end if;
  select * into a from antes;
  if (select count(*) from public.ordens) <> a.ordens or (select count(*) from public.veiculos) <> a.veiculos then raise exception 'FALHOU 1d: a prévia gravou'; end if;
end $$;

-- 2. aprovação do sem placa: O.S. sem veículo no cadastro, com marca/modelo na cópia; nenhum veículo criado
do $$ declare r jsonb; os public.ordens; a record; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000070a1', '{}', 'Franco', 'Telefone', true);
  if not (r->>'gravado')::boolean then raise exception 'FALHOU 2: não gravou (%)', r; end if;
  select * into os from public.ordens where id = (r->>'ordem_id')::uuid;
  select * into a from antes;
  if os.veiculo_id is not null then raise exception 'FALHOU 2a: devia ficar sem veiculo_id'; end if;
  if os.veiculo->>'placa' <> '' or os.veiculo->>'marca' <> 'Toyota' or os.veiculo->>'modelo' <> 'HILUX 2.5' or os.veiculo->>'ano' <> '2013' then raise exception 'FALHOU 2b: cópia do veículo (%)', os.veiculo; end if;
  if (select count(*) from public.veiculos) <> a.veiculos then raise exception 'FALHOU 2c: criou veículo com placa vazia'; end if;
  if os.status <> 'execucao' or os.total <> 300 or os.cliente->>'nome' <> 'Franco' then raise exception 'FALHOU 2d: O.S. (% % %)', os.status, os.total, os.cliente; end if;
  if (select situacao from public.orcamentos where id = '00000000-0000-0000-0000-0000000070a1') <> 'aprovado'
     or (select os_numero from public.orcamentos where id = '00000000-0000-0000-0000-0000000070a1') <> os.numero then raise exception 'FALHOU 2e: vínculo'; end if;
  if (select count(*) from public.os_itens where ordem_id = os.id and aprovado) <> 1 then raise exception 'FALHOU 2f: itens'; end if;
end $$;

-- 3. não aprova duas vezes (sem placa também)
do $$ begin
  begin perform public.orcamento_aprovar('00000000-0000-0000-0000-0000000070a1', '{}', '', '', true); raise exception 'FALHOU 3: aprovou duas vezes';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
end $$;

-- 4. sem placa e sem marca/modelo: barrado, com a orientação certa
do $$ declare r jsonb; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000070a2', '{}', '', '', false);
  if (r->>'pode_aprovar')::boolean or r->>'erros' not like '%marca e o modelo%' then raise exception 'FALHOU 4: (%)', r; end if;
end $$;

-- 5. placa digitada inválida: barrado (não vira sem placa)
do $$ declare r jsonb; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000070a3', '{}', '', '', false);
  if (r->>'pode_aprovar')::boolean or r->>'erros' not like '%Placa inválida%' then raise exception 'FALHOU 5: (%)', r; end if;
end $$;

-- 6. com placa válida: igual a antes (veículo cadastrado, O.S. com o veículo)
do $$ declare r jsonb; os public.ordens; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000070a4', '{}', '', '', true);
  select * into os from public.ordens where id = (r->>'ordem_id')::uuid;
  if os.veiculo_id is null or os.veiculo->>'placa' <> 'ABC1D23' or not exists (select 1 from public.veiculos where placa = 'ABC1D23') then raise exception 'FALHOU 6: com placa'; end if;
end $$;

select 'v70 OK';
