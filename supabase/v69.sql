-- v69 (01/12/2026): O SISTEMA INTERPRETA O GRUPO "ORÇAMENTOS E SERVIÇOS" (parte 2 de 2). Precisa do v68 já rodado.
--
-- Pedido do Danilo em 01/12/2026: ele e o sócio escrevem no grupo; o sistema lê, filtra e interpreta:
--   • "agendamento de placa tal…"  → AGENDA na Agenda do sistema e manda um RESUMO no número privado do Danilo;
--       se ele responder OK (em cima do resumo), o resumo é postado no grupo;
--   • contato de cliente (telefone) → CADASTRA o cliente; na dúvida, pergunta no número privado dele;
--   • conversa solta → não registra nada.
--
-- Como funciona: a função zap (ação "grupo") pega as mensagens ainda não lidas (whatsapp_grupo_pegar), pede à IA que classifique e
-- devolva só os campos (whatsapp_grupo_resultado). O BANCO confere tudo de novo (placa, data, telefone) e é quem grava: a IA nunca
-- escreve na Agenda nem no cadastro. Mensagem da própria oficina (o resumo que o sistema posta) nunca é interpretada (sem laço).
-- Nada vai ao grupo sem o OK do Danilo. Cancelar o resumo NÃO desfaz o agendamento (isso se faz na Agenda).
--
-- Dado operacional novo: whatsapp_grupo_propostas é log (30 dias, fora do backup, do banco do PC e da restauração; preservada pelo
-- espelho, como as outras tabelas do WhatsApp). O que a função grava (agendamentos, clientes) já tem backup e regras próprias.
-- Antes e depois da virada o comportamento é o mesmo. Idempotente.

alter table public.whatsapp_grupo_mensagens add column if not exists interpretada_em timestamptz;
alter table public.whatsapp_grupo_mensagens add column if not exists interpretacao jsonb;
alter table public.whatsapp_grupo_mensagens add column if not exists interpretacao_erro text;
alter table public.whatsapp_grupo_mensagens add column if not exists tentativas int not null default 0;
alter table public.whatsapp_grupo_mensagens add column if not exists contexto text not null default '';
create index if not exists whatsapp_grupo_mensagens_pend on public.whatsapp_grupo_mensagens (em) where interpretada_em is null;

create table if not exists public.whatsapp_grupo_propostas (
  id bigserial primary key,
  msg_id text,
  grupo_apelido text not null default 'servicos',
  tipo text not null,                       -- agendamento | contato | duvida | info
  situacao text not null default 'aguardando_ok',  -- aguardando_ok | postado | cancelado | duvida | respondida | info | expirada
  dados jsonb not null default '{}'::jsonb,
  resumo text not null default '',           -- texto que vai ao grupo se o Danilo disser OK
  pergunta text,
  resposta text,
  fila_id bigint,                            -- a mensagem que o sistema mandou ao Danilo (ele responde em cima dela)
  grupo_fila_id bigint,                      -- a mensagem posta no grupo
  agendamento_id uuid,
  cliente_id uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists whatsapp_grupo_propostas_fila on public.whatsapp_grupo_propostas (fila_id);
create index if not exists whatsapp_grupo_propostas_em on public.whatsapp_grupo_propostas (criado_em);
alter table public.whatsapp_grupo_propostas enable row level security;
drop policy if exists whatsapp_grupo_propostas_ler on public.whatsapp_grupo_propostas;
create policy whatsapp_grupo_propostas_ler on public.whatsapp_grupo_propostas for select to authenticated using (public.e_admin());
revoke all on public.whatsapp_grupo_propostas from public, anon, authenticated;
grant select on public.whatsapp_grupo_propostas to authenticated;
grant all on public.whatsapp_grupo_propostas to service_role;
grant usage, select on sequence public.whatsapp_grupo_propostas_id_seq to service_role;

-- ---------------------------------------------------------------------
-- Pegar as mensagens para a IA ler (até p_limite, as mais antigas primeiro)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_grupo_pegar(p_limite int default 3) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  -- mensagem velha (motor parado, histórico) não vira agendamento: seria agendar por conversa de ontem
  update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao_erro = 'antiga'
   where interpretada_em is null and contexto = '' and em < now() - interval '6 hours';
  select coalesce(jsonb_agg(x order by x.em), '[]'::jsonb) into v from (
    select m.id, m.msg_id, m.texto, m.tipo, m.remetente_nome, m.remetente_tel, m.em, m.contexto,
           (select coalesce(jsonb_agg(jsonb_build_object('quem', case when r.de_mim then 'sistema' else coalesce(nullif(r.remetente_nome, ''), r.remetente_tel) end,
                                                         'texto', left(r.texto, 400)) order by r.em), '[]'::jsonb)
              from (select * from public.whatsapp_grupo_mensagens r0
                     where r0.grupo_apelido = m.grupo_apelido and r0.id < m.id and r0.em > m.em - interval '3 hours'
                     order by r0.id desc limit 8) r) as recentes,
           to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') as hoje,
           (array['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'])[extract(dow from (now() at time zone 'America/Sao_Paulo'))::int + 1] as dia_semana
      from public.whatsapp_grupo_mensagens m
     where m.grupo_apelido = 'servicos' and m.interpretada_em is null and not m.de_mim and m.tentativas < 3
     order by m.id limit greatest(1, least(coalesce(p_limite, 3), 10))
     for update of m skip locked) x;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Texto de dúvida ao Danilo (número privado)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_grupo_duvida(p_msg public.whatsapp_grupo_mensagens, p_pergunta text) returns text
language plpgsql security definer set search_path = public as $$
declare v_quem text; v_fila bigint; v_perg text;
begin
  v_quem := coalesce(nullif(p_msg.remetente_nome, ''), nullif(p_msg.remetente_tel, ''), 'alguém');
  v_perg := left(coalesce(nullif(btrim(p_pergunta), ''), 'Não entendi o que fazer com esta mensagem. O que devo fazer?'), 300);
  v_fila := public.whatsapp_interno('❓ *Grupo Orçamentos e serviços*' || E'\n' || '*' || v_quem || '* escreveu: “' || left(p_msg.texto, 300) || '”' || E'\n\n' || v_perg
            || E'\n\n' || 'Toque e segure nesta mensagem, escolha *Responder* e escreva (ou grave o áudio). Nada foi registrado ainda.');
  insert into public.whatsapp_grupo_propostas (msg_id, tipo, situacao, dados, pergunta, fila_id)
  values (p_msg.msg_id, 'duvida', 'duvida', jsonb_build_object('mensagem', p_msg.texto), v_perg, v_fila);
  return 'dúvida enviada';
end $$;

-- ---------------------------------------------------------------------
-- Resultado da IA: o banco confere e grava
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_grupo_resultado(p_id bigint, p_dados jsonb, p_erro text default null, p_final boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare
  m public.whatsapp_grupo_mensagens; d jsonb := coalesce(p_dados, '{}'::jsonb); v_tipo text; v_baixa boolean;
  v_placa text; v_data date; v_hora time; v_serv text; v_cli_nome text; v_tel text; v_nome text;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_vei public.veiculos; v_cli public.clientes; v_ag uuid; v_fila bigint; v_res text; v_quem text; v_dia text; v_rot text;
  v_n int; v_cod int;
begin
  select * into m from public.whatsapp_grupo_mensagens where id = p_id for update;
  if m.id is null then return 'sem mensagem'; end if;
  if m.interpretada_em is not null then return 'já interpretada'; end if;

  if p_erro is not null then
    update public.whatsapp_grupo_mensagens set tentativas = tentativas + 1, interpretacao_erro = left(p_erro, 300),
           interpretada_em = case when p_final or tentativas + 1 >= 3 then now() end where id = p_id;
    return 'erro: ' || left(p_erro, 80);
  end if;

  v_tipo := lower(btrim(coalesce(d ->> 'tipo', 'conversa')));
  v_baixa := lower(coalesce(d ->> 'certeza', 'alta')) = 'baixa';
  v_quem := coalesce(nullif(m.remetente_nome, ''), nullif(m.remetente_tel, ''), 'alguém');

  if v_tipo = 'conversa' or v_tipo not in ('agendamento', 'contato', 'duvida') then
    update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
    return 'conversa';
  end if;

  if v_tipo = 'duvida' or v_baixa then
    v_res := public.whatsapp_grupo_duvida(m, d ->> 'pergunta');
    update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
    return v_res;
  end if;

  -- ---------------- agendamento ----------------
  if v_tipo = 'agendamento' then
    v_placa := upper(regexp_replace(coalesce(d ->> 'placa', ''), '[^A-Za-z0-9]', '', 'g'));
    v_serv := left(btrim(coalesce(d ->> 'servico', '')), 200);
    begin v_data := (d ->> 'data')::date; exception when others then v_data := null; end;
    begin v_hora := nullif(btrim(coalesce(d ->> 'hora', '')), '')::time; exception when others then v_hora := null; end;
    if v_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' or v_data is null or v_data < v_hoje or v_data > v_hoje + 120 or v_serv = '' then
      v_res := public.whatsapp_grupo_duvida(m, 'Entendi como agendamento, mas faltou algo certo: '
        || concat_ws(', ',
             case when v_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then 'a placa' end,
             case when v_data is null or v_data < v_hoje or v_data > v_hoje + 120 then 'o dia' end,
             case when v_serv = '' then 'o serviço' end) || '. Me diga o que falta.');
      update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
      return v_res;
    end if;

    select * into v_vei from public.veiculos where upper(regexp_replace(coalesce(placa, ''), '[^A-Za-z0-9]', '', 'g')) = v_placa order by atualizado_em desc nulls last limit 1;
    if v_vei.id is not null and v_vei.cliente_id is not null then select * into v_cli from public.clientes where id = v_vei.cliente_id; end if;
    v_cli_nome := coalesce(nullif(v_cli.nome, ''), upper(left(btrim(coalesce(d ->> 'cliente', '')), 120)));
    if v_cli_nome = '' then
      v_res := public.whatsapp_grupo_duvida(m, 'Entendi o agendamento do ' || v_placa || ', mas não achei esse carro no cadastro. De quem é (nome do cliente)?');
      update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
      return v_res;
    end if;
    v_tel := coalesce(nullif(v_cli.telefone, ''), regexp_replace(coalesce(d ->> 'telefone', ''), '\D', '', 'g'));
    v_dia := to_char(v_data, 'DD/MM') || ' (' || (array['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'])[extract(dow from v_data)::int + 1] || ')'
             || case when v_hora is not null then ' às ' || to_char(v_hora, 'HH24:MI') else '' end;
    v_rot := concat_ws(' · ', v_placa, nullif(btrim(concat_ws(' ', coalesce(v_vei.marca, nullif(d ->> 'marca', '')), coalesce(v_vei.modelo, nullif(d ->> 'modelo', '')), nullif(v_vei.ano, ''))), ''));

    -- o mesmo carro no mesmo dia já está na Agenda: não duplica
    select id into v_ag from public.agendamentos
     where upper(regexp_replace(coalesce(veiculo ->> 'placa', ''), '[^A-Za-z0-9]', '', 'g')) = v_placa and data = v_data and situacao not in ('cancelado', 'faltou') limit 1;
    if v_ag is not null then
      v_fila := public.whatsapp_interno('ℹ️ *Grupo Orçamentos e serviços*' || E'\n' || 'Já existe agendamento de *' || v_rot || '* para ' || v_dia || '. Não duplicei.');
      insert into public.whatsapp_grupo_propostas (msg_id, tipo, situacao, dados, fila_id, agendamento_id)
      values (m.msg_id, 'info', 'info', d, v_fila, v_ag);
      update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
      return 'já agendado';
    end if;

    insert into public.agendamentos (data, hora, situacao, cliente_id, veiculo_id, cliente, veiculo, servico, obs, criado_por_nome)
    values (v_data, v_hora, 'agendado', v_cli.id, v_vei.id,
            jsonb_strip_nulls(jsonb_build_object('nome', nullif(v_cli_nome, ''), 'telefone', nullif(v_tel, ''))),
            jsonb_strip_nulls(jsonb_build_object('placa', v_placa, 'marca', coalesce(v_vei.marca, nullif(d ->> 'marca', '')),
                              'modelo', coalesce(v_vei.modelo, nullif(d ->> 'modelo', '')), 'ano', nullif(v_vei.ano, ''))),
            v_serv, 'Agendado pelo grupo Orçamentos e serviços (' || v_quem || ').', 'Sistema (grupo WhatsApp)')
    returning id into v_ag;

    v_res := '🗓️ *Agendamento*' || E'\n'
          || '• Veículo: ' || v_rot || E'\n'
          || case when coalesce(v_cli_nome, '') <> '' then '• Cliente: ' || initcap(lower(v_cli_nome)) || E'\n' else '' end
          || '• Dia: ' || v_dia || E'\n'
          || '• Serviço: ' || v_serv || E'\n\n'
          || '*Mensagem gerada pelo sistema Gestão DTCar*';
    v_fila := public.whatsapp_interno('🗓️ *Agendei pelo grupo Orçamentos e serviços*' || E'\n' || '*' || v_quem || '* pediu: “' || left(m.texto, 200) || '”' || E'\n\n'
              || '• ' || v_rot || E'\n' || case when coalesce(v_cli_nome, '') <> '' then '• Cliente: ' || initcap(lower(v_cli_nome)) || E'\n' else '' end
              || '• ' || v_dia || E'\n' || '• ' || v_serv || E'\n\n'
              || 'Já está na *Agenda*. Para eu postar este resumo no grupo, toque e segure nesta mensagem, escolha *Responder* e escreva *OK*. '
              || 'Se escrever *CANCELAR*, eu não posto (o agendamento continua; para desfazer, cancele na Agenda).');
    insert into public.whatsapp_grupo_propostas (msg_id, tipo, situacao, dados, resumo, fila_id, agendamento_id, cliente_id)
    values (m.msg_id, 'agendamento', 'aguardando_ok', d, v_res, v_fila, v_ag, v_cli.id);
    update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
    return 'agendado';
  end if;

  -- ---------------- contato de cliente ----------------
  v_tel := regexp_replace(coalesce(d ->> 'telefone', ''), '\D', '', 'g');
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  v_nome := upper(left(btrim(regexp_replace(coalesce(d ->> 'cliente', ''), '\s+', ' ', 'g')), 120));
  if length(v_tel) not in (10, 11) or v_nome = '' then
    v_res := public.whatsapp_grupo_duvida(m, 'Entendi como contato de cliente, mas faltou '
      || concat_ws(' e ', case when v_nome = '' then 'o nome' end, case when length(v_tel) not in (10, 11) then 'o telefone com DDD' end) || '. Me diga.');
    update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
    return v_res;
  end if;
  select * into v_cli from public.clientes c
   where public.whatsapp_chave_tel(v_tel) in (public.whatsapp_chave_tel(c.telefone), public.whatsapp_chave_tel(c.telefone2), public.whatsapp_chave_tel(c.telefone3))
     and coalesce(c.telefone, '') || coalesce(c.telefone2, '') || coalesce(c.telefone3, '') <> '' limit 1;
  if v_cli.id is not null then
    v_fila := public.whatsapp_interno('ℹ️ *Grupo Orçamentos e serviços*' || E'\n' || 'O telefone ' || v_tel || ' já é do cliente *' || initcap(lower(v_cli.nome)) || '* (nº ' || v_cli.codigo || '). Não cadastrei de novo.');
    insert into public.whatsapp_grupo_propostas (msg_id, tipo, situacao, dados, fila_id, cliente_id) values (m.msg_id, 'info', 'info', d, v_fila, v_cli.id);
    update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
    return 'contato já cadastrado';
  end if;
  insert into public.clientes (nome, telefone, origem, obs) values (v_nome, v_tel, 'grupo WhatsApp', 'Cadastrado pelo grupo Orçamentos e serviços (' || v_quem || ').')
  returning * into v_cli;
  v_fila := public.whatsapp_interno('👤 *Cliente cadastrado pelo grupo Orçamentos e serviços*' || E'\n' || '• ' || initcap(lower(v_nome)) || E'\n'
            || '• ' || case when length(v_tel) = 11 then '(' || left(v_tel, 2) || ') ' || substr(v_tel, 3, 5) || '-' || right(v_tel, 4)
                            else '(' || left(v_tel, 2) || ') ' || substr(v_tel, 3, 4) || '-' || right(v_tel, 4) end
            || E'\n' || '• Cadastro nº ' || v_cli.codigo);
  insert into public.whatsapp_grupo_propostas (msg_id, tipo, situacao, dados, fila_id, cliente_id) values (m.msg_id, 'contato', 'info', d, v_fila, v_cli.id);
  update public.whatsapp_grupo_mensagens set interpretada_em = now(), interpretacao = d, interpretacao_erro = null where id = p_id;
  return 'contato cadastrado';
end $$;

-- ---------------------------------------------------------------------
-- Acordar a função zap quando há mensagem do grupo para ler (agendamento de 1 minuto; sem pg_net, o próximo ciclo tenta)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_grupo_acordar() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.whatsapp_grupo_mensagens where interpretada_em is null and not de_mim and tentativas < 3 and grupo_apelido = 'servicos' and (contexto <> '' or em > now() - interval '6 hours')) then return; end if;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return; end if;
  execute $q$ select net.http_post(
      url := 'https://vbbklawlbxznsemkgtvg.supabase.co/functions/v1/zap',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-dtcar-cron', (select valor from public.segredos where chave = 'cron')),
      body := '{"acao":"grupo","origem":"banco"}'::jsonb,
      timeout_milliseconds := 60000) $q$;
exception when others then raise warning 'WhatsApp: não acordou a função zap para o grupo: %', sqlerrm;
end $$;

-- Limpeza das propostas (30 dias, junto com as mensagens)
create or replace function public.whatsapp_grupo_limpar() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.whatsapp_grupo_mensagens where em < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from public.whatsapp_grupo_propostas where criado_em < now() - interval '30 days';
  return n;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('dtcar-zap-grupo') where exists (select 1 from cron.job where jobname = 'dtcar-zap-grupo');
    perform cron.schedule('dtcar-zap-grupo', '* * * * *', $cron$ select public.whatsapp_grupo_acordar(); $cron$);
  end if;
exception when others then
  raise notice 'pg_cron não configurado: a leitura do grupo fica para a próxima.';
end $$;

-- ---------------------------------------------------------------------
-- A resposta do Danilo em cima do resumo/dúvida: o comando de sempre (v36) continua valendo para clientes.
-- Troca de nome (idempotente) e um porteiro na frente: se ele respondeu em cima de uma mensagem do grupo, trata aqui;
-- senão passa para o comando de cliente, sem mudar nada.
-- ---------------------------------------------------------------------
do $$ begin
  if to_regprocedure('public.whatsapp_comando_cliente(public.whatsapp_mensagens)') is null then
    alter function public.whatsapp_comando(public.whatsapp_mensagens) rename to whatsapp_comando_cliente;
  end if;
end $$;

create or replace function public.whatsapp_comando(m public.whatsapp_mensagens) returns text
language plpgsql security definer set search_path = public as $$
declare
  p public.whatsapp_grupo_propostas; v_txt text := public.whatsapp_sem_marca(m.texto); v_p text; v_ok boolean; v_cancela boolean;
  v_g jsonb; v_jid text; v_id bigint; v_orig public.whatsapp_grupo_mensagens;
begin
  if coalesce(m.responde_a, '') <> '' then
    select gp.* into p from public.whatsapp_grupo_propostas gp join public.whatsapp_fila f on f.id = gp.fila_id
     where f.msg_id = m.responde_a and gp.situacao in ('aguardando_ok', 'duvida') order by gp.id desc limit 1 for update of gp;
  end if;
  if p.id is null then return public.whatsapp_comando_cliente(m); end if;

  v_p := regexp_replace(lower(btrim(v_txt, E' .,!\n\t')), '\s+', ' ', 'g');
  v_ok := v_p in ('ok', 'okay', 'oks', 'okk', 'sim', 'pode', 'pode mandar', 'pode postar', 'posta', 'postar', 'manda', 'mandar', '1', '👍');
  v_cancela := v_p in ('cancelar', 'cancela', 'cancelado', 'não', 'nao', 'não posta', 'nao posta', 'não manda', 'nao manda', '2');

  if p.situacao = 'duvida' then
    -- a resposta dele vira contexto e a mensagem do grupo é lida de novo
    select * into v_orig from public.whatsapp_grupo_mensagens where msg_id = p.msg_id for update;
    if v_orig.id is null then
      update public.whatsapp_grupo_propostas set situacao = 'expirada', resposta = left(v_txt, 500), atualizado_em = now() where id = p.id;
      perform public.whatsapp_interno('⚠️ Não achei mais a mensagem do grupo (passou de 30 dias). Nada foi registrado.');
      return 'dúvida sem mensagem';
    end if;
    if v_cancela then
      update public.whatsapp_grupo_propostas set situacao = 'cancelado', resposta = left(v_txt, 500), atualizado_em = now() where id = p.id;
      perform public.whatsapp_interno('🚫 Certo, não registrei nada desta mensagem do grupo.');
      return 'dúvida descartada';
    end if;
    update public.whatsapp_grupo_propostas set situacao = 'respondida', resposta = left(v_txt, 500), atualizado_em = now() where id = p.id;
    update public.whatsapp_grupo_mensagens set interpretada_em = null, tentativas = 0, interpretacao_erro = null,
           contexto = left('Pergunta do sistema ao Danilo: ' || coalesce(p.pergunta, '') || ' Resposta do Danilo: ' || v_txt, 800) where id = v_orig.id;
    perform public.whatsapp_grupo_acordar();
    return 'dúvida respondida';
  end if;

  -- aguardando_ok (resumo de agendamento)
  if v_ok then
    v_g := public.whatsapp_grupo_escolhido(p.grupo_apelido);
    v_jid := coalesce(v_g ->> 'jid', '');
    if v_jid !~ '^[0-9][0-9-]{4,}@g\.us$' or jsonb_array_length(coalesce(v_g -> 'ids', '[]'::jsonb)) = 0
       or jsonb_array_length(coalesce(v_g -> 'autorizados', '[]'::jsonb)) = 0 then
      perform public.whatsapp_interno('⚠️ Não postei: o grupo Orçamentos e serviços não está escolhido (ou está sem os participantes conferidos) em Sistema › WhatsApp.');
      return 'grupo não escolhido';
    end if;
    if p.resumo = '' then
      perform public.whatsapp_interno('⚠️ Não postei: este aviso não tem resumo para o grupo.');
      return 'sem resumo';
    end if;
    if p.tipo = 'agendamento' then
      -- o resumo é de uma agenda de dias atrás? Só posta se o agendamento continua como estava
      if p.criado_em < now() - interval '48 hours' or not exists (
           select 1 from public.agendamentos a where a.id = p.agendamento_id and a.situacao not in ('cancelado', 'faltou')
              and a.data >= (now() at time zone 'America/Sao_Paulo')::date
              and a.data = (p.dados ->> 'data')::date and coalesce(a.servico, '') <> '') then
        update public.whatsapp_grupo_propostas set situacao = 'expirada', atualizado_em = now() where id = p.id;
        perform public.whatsapp_interno('⚠️ Não postei: este agendamento mudou ou foi cancelado na Agenda (ou o aviso é antigo). Confira a Agenda.');
        return 'proposta desatualizada';
      end if;
    end if;
    insert into public.whatsapp_fila (telefone, grupo_jid, texto, cliente_nome, origem, pedido_por, fora_horario, interno)
    values ('', v_jid, left(p.resumo, 2000), left('Grupo ' || coalesce(v_g ->> 'nome', p.grupo_apelido), 120), 'sistema', 'OK do Danilo ao resumo do agendamento', true, true)
    returning id into v_id;
    update public.whatsapp_grupo_propostas set situacao = 'postado', grupo_fila_id = v_id, atualizado_em = now() where id = p.id;
    perform public.whatsapp_interno('✅ Resumo na fila para o grupo *' || coalesce(v_g ->> 'nome', 'Orçamentos e serviços') || '*.');
    return 'postado';
  elsif v_cancela then
    update public.whatsapp_grupo_propostas set situacao = 'cancelado', atualizado_em = now() where id = p.id;
    perform public.whatsapp_interno('🚫 Não postei no grupo. O agendamento continua na Agenda (para desfazer, cancele lá).');
    return 'cancelado';
  end if;
  perform public.whatsapp_interno('🤖 Para postar o resumo no grupo, responda *OK* em cima do resumo. Para não postar, responda *CANCELAR*.');
  return 'resposta sem comando';
end $$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
revoke all on function public.whatsapp_grupo_pegar(int) from public, anon, authenticated;
revoke all on function public.whatsapp_grupo_resultado(bigint, jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.whatsapp_grupo_duvida(public.whatsapp_grupo_mensagens, text) from public, anon, authenticated;
revoke all on function public.whatsapp_grupo_acordar() from public, anon, authenticated;
revoke all on function public.whatsapp_grupo_limpar() from public, anon, authenticated;
revoke all on function public.whatsapp_comando(public.whatsapp_mensagens) from public, anon, authenticated;
revoke all on function public.whatsapp_comando_cliente(public.whatsapp_mensagens) from public, anon, authenticated;
grant execute on function public.whatsapp_grupo_pegar(int) to service_role;
grant execute on function public.whatsapp_grupo_resultado(bigint, jsonb, text, boolean) to service_role;
grant execute on function public.whatsapp_grupo_acordar() to service_role;
grant execute on function public.whatsapp_grupo_limpar() to service_role;

notify pgrst, 'reload schema';
