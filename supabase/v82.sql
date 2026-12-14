-- DTCar Gestão — v82 (10/12/2026, pedido do Danilo): O "TÉCNICO RESPONSÁVEL" DA O.S. ENTRA SOZINHO NA COMISSÃO.
-- Antes: a aba Comissão (comissao_quinzena, v61) só enxergava o que o mecânico APONTOU no app (servico_apontamentos finalizado).
-- Escolher o "Técnico responsável" na O.S. (ordens.tecnico_id, v50) não fazia o serviço aparecer na comissão; o Danilo tinha de
-- usar o botão "Puxar O.S." à mão. Agora, com a O.S. ENTREGUE (entregue_em preenchido) e um técnico com acesso (funcionarios.perfil_id),
-- o banco GRAVA o apontamento — exatamente o que o "Puxar O.S." faz: apontamento finalizado, no nome do técnico, com os serviços
-- aprovados que ninguém apontou. Assim ele também aparece no histórico "Meus serviços" do app do mecânico, e a comissao_quinzena
-- NÃO muda (continua lendo servico_apontamentos).
-- Regras:
--   1. Serviço (tipo 'servico', aprovado não falso) de O.S. entregue, sem apontamento FEITO PELO MECÂNICO (app ou Puxar O.S.),
--      vai para UM apontamento automático do técnico atual (servico_apontamentos.automatico = true; inicio = fim = entregue_em,
--      que decide a quinzena). Apontamento feito pelo mecânico SEMPRE vence: o item sai do automático (se ainda não foi lançado).
--   2. Troca de técnico: o automático do técnico anterior perde os serviços que ainda NÃO têm comissão lançada (comissao_itens
--      vivo daquele funcionário) e passa-os ao novo; vazio, é apagado. Comissão lançada nunca é mexida.
--   3. Serviço removido, recusado ou que deixou de ser serviço: sai do automático (se não lançado).
--   4. Idempotente: rodar de novo não duplica nem mexe no que já está certo. O.S. cancelada ou recusada (retirada) não gera nada.
--   5. Sem técnico, ou técnico sem acesso (perfil_id), ou O.S. não entregue: nada é criado (só limpa automático de outro técnico).
-- Gatilhos: ordens (técnico, entrega, etapa), os_itens (serviço entrando, saindo ou mudando de aprovação/tipo) e
-- servico_apontamentos feitos pelo mecânico (para o automático ceder o item). O resultado é o mesmo qualquer que seja a ordem em
-- que isso acontece — inclusive dentro da sincronizar_alteracao_os (v15), que regrava os itens.
-- Preenchimento: O.S. entregues a partir de 01/12/2026 (as de novembro não são tocadas: as quinzenas podem já ter comissão
-- lançada). Os 4 apontamentos que o Claude gravou à mão em 10/12/2026 viram "automáticos" (não duplicam).
-- Antes e depois da virada (02/11/2026): igual — não muda nada no espelho do OS Oficina (servico_apontamentos já é preservada
-- por ele e nenhuma tabela nova nasce aqui).
-- Backup, réplica do banco do PC e restauração: só ganha uma COLUNA numa tabela que já está nas três listas (js/replica.js e
-- desktop/banco.js guardam a linha inteira em JSON; restaurar_tabela usa jsonb_populate_recordset) — nada a mudar.
-- Idempotente: pode rodar mais de uma vez.

alter table public.servico_apontamentos add column if not exists automatico boolean not null default false;
comment on column public.servico_apontamentos.automatico is
  'true = apontamento criado pelo banco a partir do técnico responsável da O.S. (v82); false = o mecânico apontou no app ou o Danilo puxou à mão';

-- Marca os 4 apontamentos gravados à mão em 10/12/2026 (produção) como automáticos: a função passa a cuidar deles.
update public.servico_apontamentos set automatico = true
 where not automatico and obs like 'Puxado para a comissão pelo técnico da O.S.%';

/* =================== 1. A FUNÇÃO =================== */

create or replace function public.os_tecnico_apontar(p_ordem uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.ordens%rowtype;
  v_perfil uuid; v_nome text;
  v_eleg uuid[]; v_add uuid[]; v_novos uuid[];
  v_alvo uuid; a record;
begin
  if p_ordem is null then return; end if;
  -- trava a O.S.: duas alterações ao mesmo tempo (itens + técnico) não geram dois automáticos
  select * into o from public.ordens where id = p_ordem for update;
  if not found or o.entregue_em is null or o.status in ('cancelado', 'recusado') then return; end if;

  if o.tecnico_id is not null then
    select f.perfil_id, coalesce(nullif(f.apelido, ''), f.nome) into v_perfil, v_nome
      from public.funcionarios f where f.id = o.tecnico_id;
  end if;

  -- serviços elegíveis: aprovados e sem apontamento FEITO pelo mecânico (app ou Puxar O.S.)
  select coalesce(array_agg(i.id), '{}') into v_eleg
    from public.os_itens i
   where i.ordem_id = p_ordem and i.tipo = 'servico' and coalesce(i.aprovado, true)
     and not exists (select 1 from public.servico_apontamentos b
                      where b.ordem_id = p_ordem and b.situacao = 'finalizado' and not b.automatico
                        and i.id = any (b.itens_executados));

  -- 1) poda os automáticos desta O.S.: fica só o que ainda vale para o técnico atual OU já tem comissão lançada
  for a in select id, perfil_id, itens_executados from public.servico_apontamentos
            where ordem_id = p_ordem and automatico and situacao = 'finalizado' order by criado_em, id for update loop
    select coalesce(array_agg(t.x order by t.n), '{}') into v_novos
      from unnest(a.itens_executados) with ordinality t(x, n)
     where (v_perfil is not null and a.perfil_id = v_perfil and t.x = any (v_eleg))
        or exists (select 1 from public.comissao_itens ci
                     join public.funcionarios fa on fa.id = ci.funcionario_id
                    where ci.item_id = t.x and not ci.cancelado and fa.perfil_id = a.perfil_id);
    if v_novos is distinct from a.itens_executados then
      if cardinality(v_novos) = 0 then delete from public.servico_apontamentos where id = a.id;
      else update public.servico_apontamentos set itens_executados = v_novos where id = a.id;
      end if;
    end if;
  end loop;

  -- 2) o que falta entrar no automático do técnico atual (item que já está em outro automático, lançado, fica onde está)
  if v_perfil is null then return; end if;
  select coalesce(array_agg(x), '{}') into v_add from unnest(v_eleg) x
   where not exists (select 1 from public.servico_apontamentos b
                      where b.ordem_id = p_ordem and b.automatico and x = any (b.itens_executados));
  if cardinality(v_add) = 0 then return; end if;

  select id into v_alvo from public.servico_apontamentos
   where ordem_id = p_ordem and automatico and situacao = 'finalizado' and perfil_id = v_perfil
   order by criado_em, id limit 1;
  if v_alvo is not null then
    update public.servico_apontamentos set itens_executados = itens_executados || v_add where id = v_alvo;
  else
    insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio, fim, itens_executados, obs, automatico)
    values (p_ordem, o.numero, v_perfil, coalesce(v_nome, ''), 'finalizado', o.entregue_em, o.entregue_em, v_add,
            'Serviço do técnico da O.S. (automático)', true);
  end if;
end $$;
revoke all on function public.os_tecnico_apontar(uuid) from public, anon, authenticated;

/* =================== 2. OS GATILHOS =================== */
-- security definer: quem mexe na O.S. (gestor, mecânico) pode não ter permissão de gravar apontamento de outra pessoa.
-- Gatilho não checa EXECUTE ao disparar; o revoke só fecha a chamada direta pela API.

create or replace function public.os_tecnico_gatilho_ordens() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.os_tecnico_apontar(new.id); return null; end $$;
revoke all on function public.os_tecnico_gatilho_ordens() from public, anon, authenticated;

create or replace function public.os_tecnico_gatilho_itens() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.os_tecnico_apontar(case when tg_op = 'DELETE' then old.ordem_id else new.ordem_id end); return null; end $$;
revoke all on function public.os_tecnico_gatilho_itens() from public, anon, authenticated;

create or replace function public.os_tecnico_gatilho_apontamentos() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.os_tecnico_apontar(case when tg_op = 'DELETE' then old.ordem_id else new.ordem_id end); return null; end $$;
revoke all on function public.os_tecnico_gatilho_apontamentos() from public, anon, authenticated;

drop trigger if exists os_tecnico_ins on public.ordens;
create trigger os_tecnico_ins after insert on public.ordens
  for each row when (new.entregue_em is not null) execute function public.os_tecnico_gatilho_ordens();
drop trigger if exists os_tecnico_upd on public.ordens;
create trigger os_tecnico_upd after update of tecnico_id, entregue_em, status on public.ordens
  for each row when (old.tecnico_id is distinct from new.tecnico_id or old.entregue_em is distinct from new.entregue_em
                     or old.status is distinct from new.status)
  execute function public.os_tecnico_gatilho_ordens();

drop trigger if exists os_tecnico_itens_ins on public.os_itens;
create trigger os_tecnico_itens_ins after insert on public.os_itens
  for each row when (new.tipo = 'servico') execute function public.os_tecnico_gatilho_itens();
drop trigger if exists os_tecnico_itens_upd on public.os_itens;
create trigger os_tecnico_itens_upd after update of aprovado, tipo on public.os_itens
  for each row when (old.aprovado is distinct from new.aprovado or old.tipo is distinct from new.tipo)
  execute function public.os_tecnico_gatilho_itens();
drop trigger if exists os_tecnico_itens_del on public.os_itens;
create trigger os_tecnico_itens_del after delete on public.os_itens
  for each row when (old.tipo = 'servico') execute function public.os_tecnico_gatilho_itens();

-- apontamento feito pelo mecânico (não automático): o automático cede o item (a função só mexe nos automáticos, então não há laço)
drop trigger if exists os_tecnico_ap_ins on public.servico_apontamentos;
create trigger os_tecnico_ap_ins after insert on public.servico_apontamentos
  for each row when (new.ordem_id is not null and not new.automatico and new.situacao = 'finalizado')
  execute function public.os_tecnico_gatilho_apontamentos();
drop trigger if exists os_tecnico_ap_upd on public.servico_apontamentos;
create trigger os_tecnico_ap_upd after update of situacao, itens_executados, ordem_id on public.servico_apontamentos
  for each row when (new.ordem_id is not null and not new.automatico and (new.situacao = 'finalizado' or old.situacao = 'finalizado'))
  execute function public.os_tecnico_gatilho_apontamentos();
drop trigger if exists os_tecnico_ap_del on public.servico_apontamentos;
create trigger os_tecnico_ap_del after delete on public.servico_apontamentos
  for each row when (old.ordem_id is not null and not old.automatico and old.situacao = 'finalizado')
  execute function public.os_tecnico_gatilho_apontamentos();

/* =================== 3. PREENCHIMENTO =================== */
-- O.S. entregues de 01/12/2026 em diante, com técnico (idempotente; não duplica com os 4 já gravados). Novembro não é tocado.
select public.os_tecnico_apontar(o.id) from public.ordens o
 where o.entregue_em >= '2026-12-01 00:00-03' and o.tecnico_id is not null
 order by o.entregue_em;
