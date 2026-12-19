-- Cenários do v88 (arquivo de orçamentos). Roda depois de montar_banco.sh (até v87) + v88. Qualquer falha para o psql.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888', 'mec@oficina.test', '{"nome": "Mecanico"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.perfis (id, nome, papel, ativo) values ('88888888-8888-8888-8888-888888888888', 'Mecanico', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;
insert into public.config (id, dados) values (1, '{"garantiaDias": 90}') on conflict (id) do update set dados = excluded.dados;

-- seis orçamentos: elaboração, enviado, vencido (enviado com validade passada), aprovado, recusado e um extra em elaboração
select public.orcamento_salvar(format('{"id": "00000000-0000-0000-0000-0000000088a%s", "cliente": {"nome": "Cliente %s", "telefone": "(27) 98123-880%s"},
  "veiculo": {"placa": "ABC1D2%s", "marca": "Fiat", "modelo": "Uno", "ano": "2015"}, "reclamacao": "pedido %s", "validade": "%s", "situacao": "%s",
  "itens": [{"id": "00000000-0000-0000-0000-0000000088b%s", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 100}]}', n, n, n, n, n, val, sit, n)::jsonb)
  from (values (1, '2099-12-31', 'elaboracao'), (2, '2099-12-31', 'enviado'), (3, '2020-01-01', 'enviado'), (4, '2099-12-31', 'enviado'), (5, '2099-12-31', 'enviado'), (6, '2099-12-31', 'elaboracao')) v(n, val, sit);
select public.orcamento_aprovar('00000000-0000-0000-0000-0000000088a4', '{}', '', '', true);
select public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000088a5", "cliente": {"nome": "Cliente 5"}, "situacao": "recusado", "motivo": "caro", "itens": [{"id": "00000000-0000-0000-0000-0000000088b5", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 100}]}'::jsonb);

-- 1. a situação nova existe; nada existente foi arquivado; marca do v88
do $$ begin
  if (select count(*) from public.orcamentos where situacao = 'arquivado') <> 0 then raise exception 'FALHOU 1: algo já nasceu arquivado'; end if;
  if not public.orcamento_tem_arquivo() then raise exception 'FALHOU 1b: marca'; end if;
end $$;

-- 2. arquivar um (em elaboração) e vários (enviado + vencido) de uma vez
do $$ declare r jsonb; o public.orcamentos; begin
  r := public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088a1']::uuid[]);
  if (r->>'arquivados')::int <> 1 then raise exception 'FALHOU 2: (%)', r; end if;
  select * into o from public.orcamentos where id = '00000000-0000-0000-0000-0000000088a1';
  if o.situacao <> 'arquivado' or o.situacao_antes <> 'elaboracao' or o.arquivado_em is null then raise exception 'FALHOU 2b: campos (%)', to_jsonb(o); end if;
  r := public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088a2', '00000000-0000-0000-0000-0000000088a3', '00000000-0000-0000-0000-0000000088a2']::uuid[]);
  if (r->>'arquivados')::int <> 2 then raise exception 'FALHOU 2c: lote (%)', r; end if;
  if (select count(*) from public.orcamentos where situacao = 'arquivado') <> 3 then raise exception 'FALHOU 2d: contagem'; end if;
  if (select situacao_antes from public.orcamentos where id = '00000000-0000-0000-0000-0000000088a3') <> 'enviado' then raise exception 'FALHOU 2e: situacao_antes do vencido'; end if;
end $$;

-- 3. recusa aprovado, recusado e já arquivado; o lote é tudo ou nada
do $$ declare n int := 0; begin
  begin perform public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088a4']::uuid[]); exception when others then n := n + 1; if sqlerrm not like '%ORC-%já virou O.S.%' then raise exception 'FALHOU 3a: msg (%)', sqlerrm; end if; end;
  begin perform public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088a5']::uuid[]); exception when others then n := n + 1; if sqlerrm not like '%recusado%' then raise exception 'FALHOU 3b: msg (%)', sqlerrm; end if; end;
  begin perform public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088a1']::uuid[]); exception when others then n := n + 1; if sqlerrm not like '%já está arquivado%' then raise exception 'FALHOU 3c: msg (%)', sqlerrm; end if; end;
  begin perform public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088a6', '00000000-0000-0000-0000-0000000088a5']::uuid[]); exception when others then n := n + 1; end;
  if n <> 4 then raise exception 'FALHOU 3: devia recusar 4, recusou %', n; end if;
  if (select situacao from public.orcamentos where id = '00000000-0000-0000-0000-0000000088a6') <> 'elaboracao' then raise exception 'FALHOU 3d: o lote não foi tudo ou nada'; end if;
  begin perform public.orcamento_arquivar('{}'::uuid[]); raise exception 'FALHOU 3e: lista vazia passou'; exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088ff']::uuid[]); raise exception 'FALHOU 3f: inexistente passou'; exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
end $$;

-- 4. arquivado fora do "em aberto" (como o conector e o app filtram: elaboracao/enviado) e nas buscas por situação
do $$ begin
  if (select count(*) from public.orcamentos where situacao in ('elaboracao', 'enviado')) <> 1 then raise exception 'FALHOU 4: em aberto devia ter só o ORC 6'; end if;
  if (select count(*) from public.orcamentos where situacao = 'arquivado' and cliente->>'nome' ilike '%Cliente 3%') <> 1 then raise exception 'FALHOU 4b: busca no arquivo'; end if;
end $$;

-- 5. arquivado não aprova e não muda de situação pelo salvar, mas o salvar o preserva
do $$ declare r jsonb; begin
  begin perform public.orcamento_aprovar('00000000-0000-0000-0000-0000000088a1', '{}', '', '', false); raise exception 'FALHOU 5: aprovou arquivado';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; if sqlerrm not like '%arquivado%Desarquive%' then raise exception 'FALHOU 5a: msg (%)', sqlerrm; end if; end;
  begin perform public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000088a1", "cliente": {"nome": "Cliente 1"}, "situacao": "enviado", "itens": []}'::jsonb); raise exception 'FALHOU 5b: salvar tirou do arquivo';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; if sqlerrm not like '%arquivado%' then raise exception 'FALHOU 5c: msg (%)', sqlerrm; end if; end;
  r := public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000088a1", "cliente": {"nome": "Cliente 1"}, "reclamacao": "texto novo", "itens": [{"id": "00000000-0000-0000-0000-0000000088b1", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 100}]}'::jsonb);
  if r->>'situacao' <> 'arquivado' or r->>'situacao_antes' <> 'elaboracao' or r->>'arquivado_em' is null then raise exception 'FALHOU 5d: salvar não preservou (%)', r; end if;
  r := public.orcamento_salvar('{"id": "00000000-0000-0000-0000-0000000088a1", "cliente": {"nome": "Cliente 1"}, "situacao": "arquivado", "itens": [{"id": "00000000-0000-0000-0000-0000000088b1", "tipo": "servico", "descricao": "X", "qtd": 1, "valor_unit": 100}]}'::jsonb);
  if r->>'situacao' <> 'arquivado' then raise exception 'FALHOU 5e: (%)', r; end if;
  begin perform public.orcamento_salvar('{"cliente": {"nome": "Novo"}, "situacao": "arquivado", "itens": []}'::jsonb); raise exception 'FALHOU 5f: criou já arquivado';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
end $$;

-- 6. desarquivar: volta para elaboração com a nova validade; histórico fica; recusa o que não está arquivado e data passada
do $$ declare r jsonb; hoje date := (now() at time zone 'America/Sao_Paulo')::date; begin
  r := public.orcamento_desarquivar('00000000-0000-0000-0000-0000000088a3', hoje + 15);
  if r->>'situacao' <> 'elaboracao' or (r->>'validade')::date <> hoje + 15 then raise exception 'FALHOU 6: (%)', r; end if;
  if r->>'situacao_antes' <> 'enviado' or r->>'arquivado_em' is null then raise exception 'FALHOU 6b: histórico (%)', r; end if;
  r := public.orcamento_desarquivar('00000000-0000-0000-0000-0000000088a2');
  if (r->>'validade')::date <> hoje + 10 then raise exception 'FALHOU 6c: validade padrão (%)', r; end if;
  begin perform public.orcamento_desarquivar('00000000-0000-0000-0000-0000000088a3', hoje + 5); raise exception 'FALHOU 6d: desarquivou o que não estava arquivado';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; if sqlerrm not like '%não está arquivado%' then raise exception 'FALHOU 6e: msg (%)', sqlerrm; end if; end;
  begin perform public.orcamento_desarquivar('00000000-0000-0000-0000-0000000088a1', hoje - 1); raise exception 'FALHOU 6f: validade passada';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  if (select situacao from public.orcamentos where id = '00000000-0000-0000-0000-0000000088a1') <> 'arquivado' then raise exception 'FALHOU 6g'; end if;
  -- volta ao normal: pode enviar e aprovar
  r := public.orcamento_aprovar('00000000-0000-0000-0000-0000000088a3', '{}', '', '', true);
  if not (r->>'gravado')::boolean then raise exception 'FALHOU 6h: aprovar o desarquivado (%)', r; end if;
end $$;

-- 7. quem não é administrador/consultor não arquiva nem desarquiva; anônimo nem executa
select null from set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
do $$ declare n int := 0; begin
  begin perform public.orcamento_arquivar(array['00000000-0000-0000-0000-0000000088a6']::uuid[]); exception when others then n := n + 1; if sqlerrm not like '%administrador ou consultor%' then raise exception 'FALHOU 7a: msg (%)', sqlerrm; end if; end;
  begin perform public.orcamento_desarquivar('00000000-0000-0000-0000-0000000088a1', current_date + 5); exception when others then n := n + 1; if sqlerrm not like '%administrador ou consultor%' then raise exception 'FALHOU 7b: msg (%)', sqlerrm; end if; end;
  if n <> 2 then raise exception 'FALHOU 7: o mecânico conseguiu'; end if;
  if has_function_privilege('anon', 'public.orcamento_arquivar(uuid[])', 'execute') or has_function_privilege('anon', 'public.orcamento_desarquivar(uuid, date)', 'execute') then raise exception 'FALHOU 7c: anon executa'; end if;
  if not has_function_privilege('authenticated', 'public.orcamento_arquivar(uuid[])', 'execute') then raise exception 'FALHOU 7d: authenticated não executa'; end if;
end $$;
select 'v88 OK';
