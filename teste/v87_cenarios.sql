-- Cenários do v87 (orçamento vira O.S. sem travas: o que bloqueava agora é aviso). Roda depois de montar_banco.sh (até v86) + v87.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.config (id, dados) values (1, '{"garantiaDias": 90}') on conflict (id) do update set dados = excluded.dados;
insert into public.clientes (id, nome, telefone) values ('00000000-0000-0000-0000-0000000087c1', 'DONO DO TELEFONE', '27981235099');

-- A: o caso do ORC-00036: veículo novo com ano de 2 dígitos
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000087a1", "cliente": {"nome": "Ano Curto", "telefone": "(27) 98123-5001"},
  "veiculo": {"placa": "ABC1D23", "marca": "Fiat", "modelo": "Uno", "ano": "15"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000087b1", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 10}]}'::jsonb);
-- B: sem placa e sem marca/modelo
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000087a2", "cliente": {"nome": "Sem Dados", "telefone": "(27) 98123-5002"},
  "veiculo": {"placa": "", "marca": "", "modelo": ""}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000087b2", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 10}]}'::jsonb);
-- C: placa digitada errada
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000087a3", "cliente": {"nome": "Placa Errada", "telefone": "(27) 98123-5003"},
  "veiculo": {"placa": "ABC12", "marca": "Fiat", "modelo": "Uno", "ano": "2015"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000087b3", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 10}]}'::jsonb);
-- D: telefone sem DDD, telefone de outro cliente, item sem valor
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000087a4", "cliente": {"nome": "Sem DDD", "telefone": "9812"},
  "veiculo": {"placa": "DEF1D23", "marca": "VW", "modelo": "Gol", "ano": "2012"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000087b4", "tipo": "servico", "descricao": "SEM PRECO", "qtd": 1, "valor_unit": 0}]}'::jsonb);
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000087a5", "cliente": {"nome": "Outro Nome", "telefone": "(27) 98123-5099"},
  "veiculo": {"placa": "GHI1D23", "marca": "VW", "modelo": "Gol", "ano": "2012"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000087b5", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 50}]}'::jsonb);
-- E: cliente bloqueado
insert into public.clientes (id, nome, telefone, situacao, restricao) values ('00000000-0000-0000-0000-0000000087c2', 'BLOQUEADO', '27981230000', 'bloqueado', 'DEVE R$ 500');
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000087a6", "cliente_id": "00000000-0000-0000-0000-0000000087c2", "cliente": {"nome": "BLOQUEADO", "telefone": "27981230000"},
  "veiculo": {"placa": "JKL1D23", "marca": "VW", "modelo": "Gol", "ano": "2012"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000087b6", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 50}]}'::jsonb);

-- 1. ano de 2 dígitos: prévia SEM erro, com aviso; aprova; veículo cadastrado sem ano
do $$ declare r jsonb; os public.ordens; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a1', '{}', '', '', false);
  if not (r->>'pode_aprovar')::boolean or r ? 'erros' or r::text not like '%Ano do veículo fora do padrão%' then raise exception 'FALHOU 1: prévia (%)', r; end if;
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a1', '{}', '', '', true);
  if not (r->>'gravado')::boolean then raise exception 'FALHOU 1b: não gravou (%)', r; end if;
  select * into os from public.ordens where id = (r->>'ordem_id')::uuid;
  if os.veiculo_id is null or (select ano from public.veiculos where id = os.veiculo_id) <> '' then raise exception 'FALHOU 1c: veículo/ano'; end if;
end $$;

-- 2. sem placa e sem marca/modelo: agora abre, com aviso
do $$ declare r jsonb; os public.ordens; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a2', '{}', '', '', true);
  if not (r->>'gravado')::boolean or r::text not like '%Marca ou modelo em branco%' then raise exception 'FALHOU 2: (%)', r; end if;
  select * into os from public.ordens where id = (r->>'ordem_id')::uuid;
  if os.veiculo_id is not null then raise exception 'FALHOU 2b: devia ficar sem veículo'; end if;
end $$;

-- 3. placa errada: abre sem veículo no cadastro, a placa digitada fica na cópia da O.S.; nenhum veículo ABC12 criado
do $$ declare r jsonb; os public.ordens; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a3', '{}', '', '', true);
  if not (r->>'gravado')::boolean or r::text not like '%Placa fora do padrão%' then raise exception 'FALHOU 3: (%)', r; end if;
  select * into os from public.ordens where id = (r->>'ordem_id')::uuid;
  if os.veiculo_id is not null or os.veiculo->>'placa' <> 'ABC12' or exists (select 1 from public.veiculos where placa = 'ABC12') then raise exception 'FALHOU 3b: (%)', os.veiculo; end if;
end $$;

-- 4. telefone sem DDD + item sem valor: abre com avisos
do $$ declare r jsonb; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a4', '{}', '', '', true);
  if not (r->>'gravado')::boolean or r::text not like '%sem telefone com DDD%' or r::text not like '%Item sem valor%' then raise exception 'FALHOU 4: (%)', r; end if;
end $$;

-- 5. telefone de outro cliente com nome diferente: cadastra cliente novo e avisa (o cadastro do outro não muda)
do $$ declare r jsonb; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a5', '{}', '', '', true);
  if not (r->>'gravado')::boolean or r::text not like '%também é de DONO DO TELEFONE%' or not (r->>'cliente_novo')::boolean then raise exception 'FALHOU 5: (%)', r; end if;
  if (select nome from public.clientes where id = '00000000-0000-0000-0000-0000000087c1') <> 'DONO DO TELEFONE' then raise exception 'FALHOU 5b'; end if;
end $$;

-- 6. cliente bloqueado: abre com aviso
do $$ declare r jsonb; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a6', '{}', '', '', true);
  if not (r->>'gravado')::boolean or r::text not like '%cliente bloqueado%' then raise exception 'FALHOU 6: (%)', r; end if;
end $$;

-- 7. continua barrado: aprovar duas vezes
do $$ begin
  begin perform public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a1', '{}', '', '', true); raise exception 'FALHOU 7: aprovou duas vezes';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
end $$;

-- 8. orçamento sem nenhum item aprovado (todos fora): abre vazio, com aviso
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000087a7", "cliente": {"nome": "Tudo Fora", "telefone": "(27) 98123-5007"},
  "veiculo": {"placa": "MNO1D23", "marca": "VW", "modelo": "Gol", "ano": "2012"}, "reclamacao": "x", "validade": "2099-12-31", "situacao": "enviado",
  "itens": [{"id": "00000000-0000-0000-0000-0000000087b7", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 50}]}'::jsonb);
do $$ declare r jsonb; begin
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000087a7', array['00000000-0000-0000-0000-0000000087b7']::uuid[], '', '', true);
  if not (r->>'gravado')::boolean or r::text not like '%Nenhum item aprovado%' or (r->>'total')::numeric <> 0 then raise exception 'FALHOU 8: (%)', r; end if;
end $$;

select 'v87 OK';
