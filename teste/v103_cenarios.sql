-- cenários do v102 + v103: o mecânico trabalha, mas não vê valores nem altera; administrador e consultor continuam como antes
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000ad01', 'adm103@x'), ('00000000-0000-0000-0000-00000000c001', 'con103@x'), ('00000000-0000-0000-0000-00000000be01', 'mec103@x'), ('00000000-0000-0000-0000-00000000be02', 'pend103@x') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('00000000-0000-0000-0000-00000000ad01', 'Adm', 'admin', true), ('00000000-0000-0000-0000-00000000c001', 'Con', 'consultor', true),
  ('00000000-0000-0000-0000-00000000be01', 'Mec', 'mecanico', true), ('00000000-0000-0000-0000-00000000be02', 'Pend', 'pendente', true)
  on conflict (id) do nothing;
alter table public.perfis disable trigger protege_papel;
update public.perfis set papel = case id when '00000000-0000-0000-0000-00000000ad01' then 'admin' when '00000000-0000-0000-0000-00000000c001' then 'consultor' when '00000000-0000-0000-0000-00000000be01' then 'mecanico' else 'pendente' end, ativo = true
  where id::text like '00000000-0000-0000-0000-00000000%';
alter table public.perfis enable trigger protege_papel;
insert into public.clientes (id, nome) values ('00000000-0000-0000-0000-0000000c1103', 'CLIENTE 103');
insert into public.veiculos (id, placa, km_atual) values ('00000000-0000-0000-0000-00000000f103', 'TST1A03', 100);
insert into public.ordens (id, status, total, custo, recebido, desconto, obs_internas, cliente) values ('00000000-0000-0000-0000-0000000a5103', 'execucao', 900, 300, 100, 50, 'Peça por R$ 1.234,56 na loja', '{"nome":"CLIENTE 103"}'),
  ('00000000-0000-0000-0000-0000000a5104', 'execucao', 10, 0, 0, 0, '', '{}');
insert into public.os_itens (id, ordem_id, tipo, descricao, qtd, valor_unit, custo_unit, aprovado) values ('00000000-0000-0000-0000-0000000e5103', '00000000-0000-0000-0000-0000000a5103', 'servico', 'TROCA', 1, 900, 300, true),
  ('00000000-0000-0000-0000-0000000e5104', '00000000-0000-0000-0000-0000000a5104', 'servico', 'OUTRA', 1, 10, 0, true);
insert into public.eventos (ordem_id, tipo, texto) values ('00000000-0000-0000-0000-0000000a5103', 'itens', 'Lançou 1 item: R$ 178,00 ok, R$' || chr(160) || '55,10'), ('00000000-0000-0000-0000-0000000a5103', 'recibo', 'Recibo R$ 100,00');
insert into public.recibos (ordem_id, pagador, valor, forma) values ('00000000-0000-0000-0000-0000000a5103', 'X', 100, 'PIX');
insert into public.produtos (tipo, descricao, custo, preco_vista) values ('produto', 'FILTRO 103', 11, 22);
update public.config set dados = dados || '{"contasFinanceiras":[{"nome":"X","saldo":999}],"markupPecas":30,"appAcessos":{"a":1}}' where id = 1;
insert into public.servico_apontamentos (ordem_id, perfil_id, perfil_nome, situacao, inicio) values ('00000000-0000-0000-0000-0000000a5103', '00000000-0000-0000-0000-00000000be01', 'Mec', 'andamento', now());

create temp table falhas (t text); grant all on falhas to authenticated;
create function pg_temp.negado(q text) returns boolean language plpgsql as $f$
declare n int; begin execute q; get diagnostics n = row_count; return n = 0; exception when insufficient_privilege then return true; when others then return sqlerrm ~* 'row-level|permission|Sem permiss|não tem serviço'; end $f$;

-- ---------- mecânico ----------
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000be01', true);
set local role authenticated;
do $$
declare t text; r record;
begin
  foreach t in array array['ordens', 'os_itens', 'orcamentos', 'orcamento_itens', 'produtos', 'servicos', 'eventos', 'config', 'recibos', 'receber', 'boletos', 'vendas', 'venda_itens', 'estoque_mov', 'notas_entrada', 'produto_fornecedor'] loop
    execute format('select count(*) c from public.%I', t) into r; if r.c <> 0 then insert into falhas values ('mecânico lê ' || t); end if;
  end loop;
  select * into r from public.mec_ordens where id = '00000000-0000-0000-0000-0000000a5103';
  if r.id is null or r.total <> 0 or r.custo <> 0 or r.recebido <> 0 or r.desconto <> 0 or r.cliente->>'nome' <> 'CLIENTE 103' then insert into falhas values ('mec_ordens'); end if;
  if r.obs_internas <> 'Peça por (valor oculto) na loja' then insert into falhas values ('texto com valor: ' || r.obs_internas); end if;
  select * into r from public.mec_os_itens where id = '00000000-0000-0000-0000-0000000e5103';
  if r.descricao <> 'TROCA' or r.valor_unit <> 0 or r.custo_unit <> 0 then insert into falhas values ('mec_os_itens'); end if;
  if (select count(*) from public.mec_eventos where ordem_id = '00000000-0000-0000-0000-0000000a5103') <> 1 or exists (select 1 from public.mec_eventos where texto ~ 'R\$') then insert into falhas values ('mec_eventos'); end if;
  if exists (select 1 from public.mec_produtos where custo <> 0 or preco_vista <> 0) or not exists (select 1 from public.mec_produtos where descricao = 'FILTRO 103') then insert into falhas values ('mec_produtos'); end if;
  select dados into r from public.mec_config; if r.dados ? 'contasFinanceiras' or r.dados ? 'markupPecas' or not r.dados ? 'appAcessos' then insert into falhas values ('mec_config'); end if;
  -- não altera
  foreach t in array array[
    'update public.ordens set total = 1', 'update public.os_itens set valor_unit = 1', 'delete from public.os_itens', 'update public.clientes set nome = ''X''', 'update public.veiculos set km_atual = 1', 'update public.eventos set texto = ''X''',
    'insert into public.ordens (status) values (''diagnostico'')', 'insert into public.os_itens (ordem_id, tipo, descricao) values (''00000000-0000-0000-0000-0000000a5103'', ''peca'', ''X'')',
    'insert into public.eventos (ordem_id, tipo, texto) values (''00000000-0000-0000-0000-0000000a5103'', ''entrega'', ''X'')', 'update public.mec_ordens set numero = 1', 'delete from public.mec_eventos', 'update public.mec_config set id = 2',
    'select public.whatsapp_grupos_gravar(''[]'')', 'select public.recalcular_recebido(''00000000-0000-0000-0000-0000000a5103'')', 'select public.estoque_sincroniza_item(''00000000-0000-0000-0000-0000000e5103'', ''00000000-0000-0000-0000-0000000a5104'')', 'select public.os_itens_feitos(''00000000-0000-0000-0000-0000000a5104'', array[''00000000-0000-0000-0000-0000000e5104'']::uuid[])'] loop
    if not pg_temp.negado(t) then insert into falhas values ('mecânico conseguiu: ' || t); end if;
  end loop;
  -- continua trabalhando
  if public.os_itens_feitos('00000000-0000-0000-0000-0000000a5103', array['00000000-0000-0000-0000-0000000e5103', '00000000-0000-0000-0000-0000000e5104']::uuid[]) <> 1 then insert into falhas values ('os_itens_feitos'); end if;
  insert into public.eventos (ordem_id, tipo, texto) values ('00000000-0000-0000-0000-0000000a5103', 'a_orcar', 'PASTILHA');
  update public.servico_apontamentos set situacao = 'finalizado', fim = now() where perfil_id = auth.uid();
  insert into public.clientes (nome) values ('DONO NOVO') returning * into r; insert into public.veiculos (placa, cliente_id) values ('TST1A04', r.id);
  if (public.veiculo_entrada('00000000-0000-0000-0000-00000000f103', '00000000-0000-0000-0000-0000000c1103', 250)->>'km_atual')::int <> 250 then insert into falhas values ('veiculo_entrada'); end if;
  if (public.veiculo_entrada('00000000-0000-0000-0000-00000000f103', null, 2147483647)->>'km_atual')::int <> 250 then insert into falhas values ('km absurdo entrou'); end if;
  if (public.veiculo_entrada('00000000-0000-0000-0000-00000000f103', null, 10)->>'km_atual')::int <> 250 then insert into falhas values ('km não pode baixar'); end if;
end $$;
-- ---------- quem espera liberação não vê nada ----------
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000be02', true);
insert into falhas select 'pendente vê mec_ordens' where exists (select 1 from public.mec_ordens) or exists (select 1 from public.mec_config);
-- ---------- administrador e consultor: como sempre ----------
do $$
declare u text; r record;
begin
  foreach u in array array['00000000-0000-0000-0000-00000000ad01', '00000000-0000-0000-0000-00000000c001'] loop
    perform set_config('request.jwt.claim.sub', u, true);
    select * into r from public.ordens where id = '00000000-0000-0000-0000-0000000a5103'; if r.total is distinct from 900 or r.custo is distinct from 300 then insert into falhas values ('gestor não vê o total ' || u); end if;
    if not exists (select 1 from public.os_itens where valor_unit = 900 and executado) or not exists (select 1 from public.recibos where valor = 100) or not exists (select 1 from public.config where dados ? 'markupPecas') then insert into falhas values ('gestor sem valores ' || u); end if;
    update public.ordens set box = 'B' || right(u, 2) where id = '00000000-0000-0000-0000-0000000a5103'; if not found then insert into falhas values ('gestor não altera O.S. ' || u); end if;
    update public.clientes set nome = 'CLIENTE 103' where id = '00000000-0000-0000-0000-0000000c1103'; if not found then insert into falhas values ('gestor não altera cliente ' || u); end if;
    insert into public.eventos (ordem_id, tipo, texto) values ('00000000-0000-0000-0000-0000000a5103', 'entrada', 'x');
  end loop;
end $$;
reset role;
do $$ begin if exists (select 1 from falhas) then raise exception 'FALHOU: %', (select string_agg(t, ' | ') from falhas); end if; end $$;
select 'v103: todos os cenários passaram' as resultado;
rollback;
