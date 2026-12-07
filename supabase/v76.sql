-- =====================================================================
-- v76 — CONTATOS DO "MEU NÚMERO" (pedido do Danilo em 07/12/2026)
--
-- "Quero uma aba que me mostra meus contatos e a opção de responder ou não pelo robô." Aprovado: puxar a agenda
-- do WhatsApp (nome e número) + os clientes do cadastro + quem já escreveu, tudo numa lista só; cada pessoa pode
-- ser colocada num grupo e marcada como "padrão do grupo" / "sempre responde" / "nunca responde".
--
-- Como entra no filtro que já existe (v72–v74) SEM mexer nas funções que decidem a resposta:
--   • o grupo escolhido para o contato vale no lugar do grupo achado pelos números/clientes
--     (whatsapp_pessoal_grupo — as funções pode_ler, decidir e decidir_ligacao já chamam ela);
--   • "nunca" e "sempre" mudam só o campo `responder` do grupo devolvido para aquele contato.
--     "Sempre" NÃO passa por cima de nada além de "o grupo só lê": silêncio da madrugada, PARAR, teto do dia,
--     espera de 12 h, "o grupo não é lido" e "robô desligado" continuam valendo.
--   • a lista branca que o motor recebe (motor_pulso) passa a incluir os contatos postos em grupo que lê.
--
-- Privacidade: a agenda só vem do tablet se o Danilo LIGAR "sincronizar_contatos" (cfg.zapPessoal, começa
-- DESLIGADO). Vêm só nome e número — nunca mensagem. Mensagem de quem não está num grupo que lê continua não saindo
-- do tablet. A tabela é fechada: ninguém lê pelo sistema, só as funções de administrador abaixo.
--
-- Seguro rodar mais de uma vez. Não mexe em nenhum dado existente.
-- =====================================================================

create table if not exists public.whatsapp_pessoal_contatos (
  chave         text primary key,                   -- whatsapp_chave_tel(telefone): DDD + 8 últimos dígitos
  telefone      text not null,                      -- só dígitos, com DDI se veio
  nome          text not null default '',
  grupo_id      text,                               -- grupo escolhido (cfg.zapPessoal.grupos[].id); null = o filtro decide; '-' = SEM grupo de propósito
  resposta      text not null default 'padrao' check (resposta in ('padrao', 'sempre', 'nunca')),
  da_agenda     boolean not null default false,     -- veio da agenda do WhatsApp (o botão "apagar a agenda" mexe só nelas)
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.whatsapp_pessoal_contatos enable row level security;   -- sem política: ninguém lê pelo sistema
revoke all on public.whatsapp_pessoal_contatos from public, anon, authenticated;
grant all on public.whatsapp_pessoal_contatos to service_role;

-- Marca que o v76 rodou, para a tela saber.
create or replace function public.whatsapp_pessoal_tem_contatos() returns boolean
language sql immutable as $$ select true $$;

-- ---------------------------------------------------------------------
-- Em que grupo esse telefone cai? (v72 + a escolha do contato)
-- ---------------------------------------------------------------------
-- p_cli: já se sabe se o telefone é de cliente do cadastro? (a lista da tela confere todos de uma vez; null = o banco confere)
create or replace function public.whatsapp_pessoal_grupo(p_tel text, p_cfg jsonb, p_cli boolean) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); g jsonb; k text; e_cliente boolean := p_cli;
        ct record; v_tem boolean; v jsonb := null;
begin
  k := public.whatsapp_chave_tel(p_tel);
  if coalesce(k, '') = '' then return null; end if;
  -- 1) o grupo que o Danilo escolheu para ESTE contato (se o grupo ainda existe)
  select grupo_id, resposta into ct from public.whatsapp_pessoal_contatos where chave = k;
  v_tem := found;
  if v_tem and ct.grupo_id = '-' then return null; end if;   -- "sem grupo" escolhido: nem o grupo automático vale
  if v_tem and ct.grupo_id is not null then
    select x.value into v from jsonb_array_elements(coalesce(c -> 'grupos', '[]'::jsonb)) x
     where x.value ->> 'id' = ct.grupo_id limit 1;
  end if;
  -- 2) senão, o jeito de sempre: números do grupo e "todos os clientes"
  if v is null then
    for g in select * from jsonb_array_elements(coalesce(c -> 'grupos', '[]'::jsonb)) loop
      if exists (select 1 from jsonb_array_elements_text(coalesce(g -> 'numeros', '[]'::jsonb)) n
                  where public.whatsapp_chave_tel(n.value) = k) then
        v := g; exit;
      end if;
      if coalesce((g ->> 'clientes')::boolean, false) then
        if e_cliente is null then e_cliente := public.whatsapp_cliente_do_tel(p_tel) is not null; end if;
        if e_cliente then v := g; exit; end if;
      end if;
    end loop;
  end if;
  -- 3) "nunca" e "sempre" mexem só no `responder` do grupo devolvido a este contato
  if v is not null and v_tem then
    if ct.resposta = 'nunca' then v := v || jsonb_build_object('responder', false);
    elsif ct.resposta = 'sempre' then v := v || jsonb_build_object('responder', true);
    end if;
  end if;
  return v;
end $$;

-- A de sempre (2 argumentos): quem já chamava continua chamando igual.
create or replace function public.whatsapp_pessoal_grupo(p_tel text, p_cfg jsonb default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.whatsapp_pessoal_grupo(p_tel, p_cfg, null::boolean)
$$;

-- ---------------------------------------------------------------------
-- O sinal do motor (v74) + 2 coisas: a lista branca inclui os contatos postos em grupo que lê,
-- e o motor fica sabendo se pode mandar a agenda (`contatos`).
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_motor_pulso(
  p_chave text, p_id text, p_info jsonb default '{}'::jsonb, p_situacao text default null,
  p_numero text default null, p_qr text default null, p_detalhe text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; v_pedido text; v_vez boolean; v_chaves jsonb; v_clientes boolean;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  c := public.whatsapp_pessoal_cfg();
  -- a linha pessoal tem um dono só (o motor do tablet): a vez vale 90 s e quem está com ela renova
  update public.whatsapp_pessoal_conexao
     set dono_id = p_id, dono_ate = now() + interval '90 seconds', motor_visto = now(),
         numero_oficina = coalesce(nullif((select numero from public.whatsapp_conexao where id = 1), ''), numero_oficina),
         motor_info = coalesce(p_info, '{}'::jsonb),
         situacao = coalesce(nullif(p_situacao, ''), situacao),
         numero = case when p_numero is null then numero else regexp_replace(p_numero, '\D', '', 'g') end,
         qr_svg = case when p_qr is null then qr_svg when p_qr = '' then null else p_qr end,
         detalhe = coalesce(nullif(p_detalhe, ''), detalhe),
         atualizado_em = now()
   where id = 1 and (dono_id is null or dono_id = p_id or dono_ate is null or dono_ate < now())
  returning pedido into v_pedido;
  v_vez := found;
  if v_vez and v_pedido is not null then
    update public.whatsapp_pessoal_conexao set pedido = null, atualizado_em = now() where id = 1;
  end if;
  -- lista branca: números dos grupos marcados para ler + contatos postos em grupo que lê.
  -- "clientes" o motor não sabe conferir (não tem o cadastro), então manda ao banco e o banco decide.
  select coalesce(jsonb_agg(distinct k) filter (where k <> ''), '[]'::jsonb), coalesce(bool_or(cli), false)
    into v_chaves, v_clientes
    from (select public.whatsapp_chave_tel(n.value) as k,
                 coalesce((g.value ->> 'clientes')::boolean, false) as cli
            from jsonb_array_elements(coalesce(c -> 'grupos', '[]'::jsonb)) g
            left join lateral jsonb_array_elements_text(coalesce(g.value -> 'numeros', '[]'::jsonb)) n on true
           where coalesce((g.value ->> 'ler')::boolean, true)) z;
  v_chaves := coalesce(v_chaves, '[]'::jsonb) || coalesce((
    select jsonb_agg(ct.chave) from public.whatsapp_pessoal_contatos ct
     where ct.grupo_id is not null
       and exists (select 1 from jsonb_array_elements(coalesce(c -> 'grupos', '[]'::jsonb)) g
                    where g.value ->> 'id' = ct.grupo_id and coalesce((g.value ->> 'ler')::boolean, true))), '[]'::jsonb);
  return jsonb_build_object(
    'vez', v_vez, 'pedido', case when v_vez then v_pedido end,
    'ligado', coalesce((c ->> 'ligado')::boolean, false),
    'responder', coalesce((c ->> 'responder')::boolean, false),
    'transcrever', coalesce((c ->> 'transcrever')::boolean, true),
    'contatos', public.whatsapp_pessoal_bool(c -> 'sincronizar_contatos', false),
    'chaves', coalesce(v_chaves, '[]'::jsonb), 'clientes', coalesce(v_clientes, false),
    'clientes_hash', case when coalesce(v_clientes, false) then public.whatsapp_pessoal_clientes_hash() end);
end $$;

-- ---------------------------------------------------------------------
-- O motor manda a agenda do WhatsApp (só nome e número). Só vale com "sincronizar_contatos" ligado na tela.
-- p_contatos: [{ telefone, nome }] — até 500 por chamada.
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_motor_contatos(p_chave text, p_contatos jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; x jsonb; v_tel text; v_k text;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  if not public.whatsapp_pessoal_bool(public.whatsapp_pessoal_cfg() -> 'sincronizar_contatos', false) then return 0; end if;
  if p_contatos is null or jsonb_typeof(p_contatos) <> 'array' then return 0; end if;
  for x in select e.value from jsonb_array_elements(p_contatos) e limit 500 loop
    if jsonb_typeof(x) <> 'object' then continue; end if;
    v_tel := regexp_replace(coalesce(x ->> 'telefone', ''), '\D', '', 'g');
    if length(v_tel) < 10 or length(v_tel) > 15 then continue; end if;
    v_k := public.whatsapp_chave_tel(v_tel);
    if coalesce(v_k, '') = '' or public.whatsapp_pessoal_excluido(v_tel) then continue; end if;
    insert into public.whatsapp_pessoal_contatos (chave, telefone, nome, da_agenda)
    values (v_k, v_tel, left(btrim(coalesce(x ->> 'nome', '')), 80), true)
    on conflict (chave) do update
      set nome = coalesce(nullif(excluded.nome, ''), public.whatsapp_pessoal_contatos.nome),
          telefone = excluded.telefone, da_agenda = true, atualizado_em = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- TELA (só administrador)
-- ---------------------------------------------------------------------
-- A lista: contatos da tabela (agenda e escolhas) + clientes do cadastro + quem já escreveu, sem repetir ninguém.
-- p_grupo: '' = todos · '-' = sem grupo · id do grupo. Devolve { total, itens: [...] } já na ordem pelo nome.
create or replace function public.whatsapp_pessoal_contatos_lista(
  p_busca text default '', p_grupo text default '', p_limite int default 100, p_pular int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; v jsonb; q text := lower(btrim(coalesce(p_busca, ''))); qd text := regexp_replace(coalesce(p_busca, ''), '\D', '', 'g');
begin
  if not public.e_admin() then raise exception 'Só o administrador vê os contatos da linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg();
  with cli as (
    select distinct public.whatsapp_chave_tel(v.t) as k
      from public.clientes cl, lateral (values (cl.telefone), (cl.telefone2), (cl.telefone3)) v(t)
     where coalesce(v.t, '') <> ''
  ), u as (
    select 1 as pri, ct.chave, ct.telefone, ct.nome, ct.grupo_id, ct.resposta,
           case when ct.da_agenda then 'agenda' else 'manual' end as origem
      from public.whatsapp_pessoal_contatos ct
    union all
    select 2, z.k, z.t, z.n, null::text, 'padrao', 'cliente'
      from (select public.whatsapp_chave_tel(v.t) as k, regexp_replace(v.t, '\D', '', 'g') as t, cl.nome as n
              from public.clientes cl, lateral (values (cl.telefone), (cl.telefone2), (cl.telefone3)) v(t)
             where coalesce(v.t, '') <> '') z
     where coalesce(z.k, '') <> ''
    union all
    select 3, m.chave_tel, max(m.telefone), coalesce(max(m.nome) filter (where m.nome <> ''), ''), null::text, 'padrao', 'mensagem'
      from public.whatsapp_pessoal_mensagens m where not m.de_mim and coalesce(m.chave_tel, '') <> ''
     group by m.chave_tel
  ), w as (
    select distinct on (chave) chave, telefone, nome, grupo_id, resposta, origem from u order by chave, pri
  ), f as (
    select w.* from w
     where not public.whatsapp_pessoal_excluido(w.telefone)
       and (q = '' or lower(w.nome) like '%' || q || '%' or (qd <> '' and w.telefone like '%' || qd || '%'))
  ), s as (
    -- o grupo de cada pessoa é conta cara (confere cliente por cliente): só se calcula para todos quando o filtro é por grupo;
    -- sem filtro, só para as linhas da página
    select f.*, count(*) over () as total
      from f
     where case when coalesce(p_grupo, '') = '' then true
                else (case when p_grupo = '-' then public.whatsapp_pessoal_grupo(f.telefone, c, f.chave in (select k from cli)) is null
                           else public.whatsapp_pessoal_grupo(f.telefone, c, f.chave in (select k from cli)) ->> 'id' = p_grupo end) end
     order by (f.nome = ''), lower(f.nome), f.telefone
     limit least(greatest(coalesce(p_limite, 100), 1), 300) offset greatest(coalesce(p_pular, 0), 0)
  ), pg as (
    select s.*, public.whatsapp_pessoal_grupo(s.telefone, c, s.chave in (select k from cli)) as g from s
  )
  select jsonb_build_object('total', coalesce(max(s.total), 0), 'itens', coalesce(jsonb_agg(jsonb_build_object(
           'chave', s.chave, 'telefone', s.telefone, 'nome', s.nome, 'origem', s.origem,
           'grupo_id', s.grupo_id, 'resposta', s.resposta,
           'efetivo_id', s.g ->> 'id', 'efetivo_nome', s.g ->> 'nome',
           'ultimo', (select max(mm.em) from public.whatsapp_pessoal_mensagens mm where mm.chave_tel = s.chave))
         order by (s.nome = ''), lower(s.nome), s.telefone), '[]'::jsonb))
    into v from pg s;
  return v;
end $$;

-- Guarda a escolha para um contato: grupo e/ou "responder". Sem escolha nenhuma (padrão + sem grupo) e que não veio
-- da agenda, a linha some — o contato volta a ser só "cliente" ou "mensagem", como antes.
create or replace function public.whatsapp_pessoal_contato_salvar(
  p_telefone text, p_nome text default '', p_grupo_id text default null, p_resposta text default 'padrao') returns void
language plpgsql security definer set search_path = public as $$
declare v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'); v_k text; v_grupo text := nullif(btrim(coalesce(p_grupo_id, '')), '');
        v_resp text := coalesce(nullif(btrim(coalesce(p_resposta, '')), ''), 'padrao');
begin
  if not public.e_admin() then raise exception 'Só o administrador mexe nos contatos da linha pessoal.' using errcode = '42501'; end if;
  if length(v_tel) < 10 or length(v_tel) > 15 then raise exception 'Número inválido (use DDD + número).'; end if;
  v_k := public.whatsapp_chave_tel(v_tel);
  if coalesce(v_k, '') = '' then raise exception 'Número inválido (use DDD + número).'; end if;
  if v_resp not in ('padrao', 'sempre', 'nunca') then raise exception 'Resposta inválida.'; end if;
  if public.whatsapp_pessoal_excluido(v_tel) then raise exception 'Este número é do próprio sistema.'; end if;
  if v_grupo is not null and v_grupo <> '-' and not exists (
       select 1 from jsonb_array_elements(coalesce(public.whatsapp_pessoal_cfg() -> 'grupos', '[]'::jsonb)) g
        where g.value ->> 'id' = v_grupo) then
    raise exception 'Esse grupo não existe mais.';
  end if;
  insert into public.whatsapp_pessoal_contatos (chave, telefone, nome, grupo_id, resposta)
  values (v_k, v_tel, left(btrim(coalesce(p_nome, '')), 80), v_grupo, v_resp)
  on conflict (chave) do update
    set grupo_id = excluded.grupo_id, resposta = excluded.resposta,
        nome = coalesce(nullif(excluded.nome, ''), public.whatsapp_pessoal_contatos.nome), atualizado_em = now();
  delete from public.whatsapp_pessoal_contatos
   where chave = v_k and grupo_id is null and resposta = 'padrao' and not da_agenda;
end $$;

-- Apaga a agenda importada que NÃO tem escolha nenhuma (nem grupo, nem "sempre/nunca"); a que tem escolha continua,
-- mas deixa de contar como "da agenda". Devolve quantas linhas apagou.
create or replace function public.whatsapp_pessoal_contatos_limpar_agenda() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.e_admin() then raise exception 'Só o administrador mexe nos contatos da linha pessoal.' using errcode = '42501'; end if;
  delete from public.whatsapp_pessoal_contatos where da_agenda and grupo_id is null and resposta = 'padrao';
  get diagnostics n = row_count;
  update public.whatsapp_pessoal_contatos set da_agenda = false, atualizado_em = now() where da_agenda;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Permissões: as internas fechadas (lição do v72); a do motor aberta para a chave do motor; as da tela, só logado
-- ---------------------------------------------------------------------
revoke all on function public.whatsapp_pessoal_grupo(text, jsonb), public.whatsapp_pessoal_grupo(text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.whatsapp_pessoal_motor_contatos(text, jsonb) from public;
grant execute on function public.whatsapp_pessoal_motor_contatos(text, jsonb) to anon, authenticated;
revoke all on function public.whatsapp_pessoal_tem_contatos(), public.whatsapp_pessoal_contatos_lista(text, text, int, int),
  public.whatsapp_pessoal_contato_salvar(text, text, text, text), public.whatsapp_pessoal_contatos_limpar_agenda()
  from public, anon;
grant execute on function public.whatsapp_pessoal_tem_contatos(), public.whatsapp_pessoal_contatos_lista(text, text, int, int),
  public.whatsapp_pessoal_contato_salvar(text, text, text, text), public.whatsapp_pessoal_contatos_limpar_agenda()
  to authenticated;
revoke all on function public.whatsapp_pessoal_motor_pulso(text, text, jsonb, text, text, text, text) from public;
grant execute on function public.whatsapp_pessoal_motor_pulso(text, text, jsonb, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Espelho do sistema antigo: esta tabela é PRESERVADA (como as outras do WhatsApp pessoal). Não entra em
-- espelho_legado_zerar(), no backup, no banco do PC nem na restauração — é dado da linha pessoal, não da oficina.
-- ---------------------------------------------------------------------
