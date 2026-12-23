-- cenários do v100: descrição de produto e serviço sempre em maiúsculas; nada além dela muda
begin;
do $$
declare v_p uuid; v_o uuid; v_i uuid := gen_random_uuid(); v_orc uuid; r record; t text; n int;
begin
  insert into public.produtos (tipo, descricao) values ('produto', '  Óleo   5w30 câmbio ç ') returning id into v_p;
  select descricao into t from public.produtos where id = v_p;
  if t <> 'ÓLEO 5W30 CÂMBIO Ç' then raise exception 'FALHOU produto novo: %', t; end if;
  update public.produtos set descricao = 'filtro de ar' where id = v_p;
  select descricao into t from public.produtos where id = v_p;
  if t <> 'FILTRO DE AR' then raise exception 'FALHOU produto alterado: %', t; end if;
  insert into public.ordens (status) values ('diagnostico') returning id into v_o;
  insert into public.os_itens (id, ordem_id, tipo, descricao, qtd, valor_unit, codigo) values (v_i, v_o, 'servico', 'Troca de óleo', 2, 150.5, 'abC1');
  select * into r from public.os_itens where id = v_i;
  if r.descricao <> 'TROCA DE ÓLEO' or r.qtd <> 2 or r.valor_unit <> 150.5 or r.codigo <> 'abC1' then raise exception 'FALHOU item da O.S.: %', r; end if;
  -- o caminho da tela (upsert)
  insert into public.os_itens (id, ordem_id, tipo, descricao, qtd, valor_unit) values (v_i, v_o, 'servico', 'limpeza do tbi', 1, 90)
    on conflict (id) do update set descricao = excluded.descricao, qtd = excluded.qtd, valor_unit = excluded.valor_unit;
  select * into r from public.os_itens where id = v_i;
  if r.descricao <> 'LIMPEZA DO TBI' or r.valor_unit <> 90 then raise exception 'FALHOU upsert: %', r; end if;
  -- item antigo em minúsculas: mexer em outra coluna não altera a descrição
  alter table public.os_itens disable trigger descricao_maiuscula;
  update public.os_itens set descricao = 'antigo minúsculo' where id = v_i;
  alter table public.os_itens enable trigger descricao_maiuscula;
  update public.os_itens set executado = true where id = v_i;
  select descricao into t from public.os_itens where id = v_i;
  if t <> 'antigo minúsculo' then raise exception 'FALHOU: mexeu em item antigo: %', t; end if;
  insert into public.orcamentos (numero) values (990001) returning id into v_orc;
  insert into public.orcamento_itens (orcamento_id, tipo, descricao) values (v_orc, 'peca', 'pastilha de freio');
  select descricao into t from public.orcamento_itens where orcamento_id = v_orc;
  if t <> 'PASTILHA DE FREIO' then raise exception 'FALHOU orçamento: %', t; end if;
  select count(*) into n from pg_trigger where tgname = 'descricao_maiuscula' and not tgisinternal;
  if n <> 5 then raise exception 'FALHOU: % gatilhos', n; end if;
end $$;
select 'v100: todos os cenários passaram' as resultado;
rollback;
