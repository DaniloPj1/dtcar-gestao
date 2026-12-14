-- =====================================================================
-- DTCar Gestão — v78 (08/12/2026): CENTRAL DO MEU NÚMERO (linha pessoal do WhatsApp), versão completa.
--
-- Pedido do Danilo em 08/12/2026: a "Central do meu número" aprovada no protótipo vira tela de verdade
-- (Configurações › Central do meu número, #/central). O que o servidor passa a ter:
--   1. REGRAS PROGRAMÁVEIS (cfg.zapPessoal.regras, lista ordenada): evento (mensagem | ligação perdida | recusada),
--      grupo, horário (a qualquer hora, dentro, fora, pausa do almoço, depois do expediente, personalizado), palavras,
--      ação (responder | coletar | avisar | ignorar), texto com {nome} {saudacao} {hora} {oficina}, atraso e espera.
--      A PRIMEIRA regra ligada que combinar vale; nenhuma combinou -> o padrão do grupo (v72 a v76, sem mudança).
--      Silêncio da madrugada, PARAR, "Nunca responde", robô desligado, teto do dia, idade máxima e "o Danilo já
--      respondeu" mandam sobre as regras. REGRA COM CÓPIA EM JS: regraAchar em js/zappessoal.js ≡
--      whatsapp_pessoal_regra_achar abaixo (mudou uma, mude a outra; teste/teste_v78.sh confere as duas).
--   2. COLETA: a regra "responder e perguntar dados" manda o texto e a pergunta; a PRÓXIMA mensagem do contato (até 12 h)
--      vira um pedido pendente na AGENDA (agendamentos, sem horário, "PEDIDO PELO WHATSAPP"). Uma coleta = um registro.
--      Não grava O.S.
--   3. ÁUDIO: o áudio recebido de contato liberado fica numa pasta privada (whatsapp-pessoal-audio, só o administrador
--      ouve, por link de 10 min). Sem transcrição e sem áudio do robô (sem custo). Some no prazo de guarda; passando de
--      ~900 MB apaga os mais antigos até ~800 MB. O texto fica como "[áudio 0:12]".
--   4. PIN para gerar nova chave do robô (4 a 6 números, hash bcrypt, 3 erros bloqueiam por 5 min, contado AQUI).
--   5. PARAR só da linha pessoal (whatsapp_pessoal_contatos.parar) e a ficha do contato na aba Conversas.
--   6. Guardar por N dias (cfg.zapPessoal.guardar_dias, padrão 30) vale de verdade na limpeza.
--
-- Tabelas novas (whatsapp_pessoal_pin, whatsapp_pessoal_coletas): operacionais, FORA do backup, do banco do PC e da
-- restauração, PRESERVADAS pelo espelho e fechadas ao conector (BLOQUEADAS), como o resto da linha pessoal.
-- Idempotente. Precisa do v72 ao v77. Depois de rodar: publicar a função zap (ação do áudio) e a etiqueta motor-v3.15.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas e tabelas novas
-- ---------------------------------------------------------------------
alter table public.whatsapp_pessoal_contatos add column if not exists parar boolean not null default false;
alter table public.whatsapp_pessoal_mensagens add column if not exists audio_path text;
alter table public.whatsapp_pessoal_mensagens add column if not exists audio_seg int;
alter table public.whatsapp_pessoal_mensagens add column if not exists audio_mime text;
alter table public.whatsapp_pessoal_mensagens add column if not exists audio_bytes bigint;
alter table public.whatsapp_pessoal_mensagens add column if not exists audio_apagado_em timestamptz;
create index if not exists whatsapp_pessoal_mensagens_audio on public.whatsapp_pessoal_mensagens (em) where audio_path is not null;

create table if not exists public.whatsapp_pessoal_pin (
  id int primary key default 1 check (id = 1),
  hash text,                                   -- bcrypt do PIN (nunca o PIN)
  erros int not null default 0,
  bloqueado_ate timestamptz,
  atualizado_em timestamptz not null default now()
);
alter table public.whatsapp_pessoal_pin add column if not exists rodadas int not null default 0;   -- bloqueio progressivo: 5, 10, 20… min
insert into public.whatsapp_pessoal_pin (id) values (1) on conflict (id) do nothing;
alter table public.whatsapp_pessoal_pin enable row level security;   -- sem política: ninguém lê pelo sistema
revoke all on public.whatsapp_pessoal_pin from public, anon, authenticated;
grant all on public.whatsapp_pessoal_pin to service_role;

create table if not exists public.whatsapp_pessoal_coletas (
  id bigserial primary key,
  chave_tel text not null,
  telefone text not null,
  regra_id text not null default '',
  regra_nome text not null default '',
  col jsonb not null default '[]'::jsonb,       -- o que foi perguntado: placa, problema, intencao
  msg_origem text not null,                      -- msg_id da mensagem que disparou a regra
  origem_em timestamptz not null,
  estado text not null default 'aberta' check (estado in ('aberta', 'feita', 'expirada')),
  aberta_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '12 hours',
  msg_resposta text unique,                      -- msg_id que respondeu: uma coleta = um registro só
  agendamento_id uuid,
  feita_em timestamptz
);
alter table public.whatsapp_pessoal_coletas add column if not exists fila_id bigint;   -- a linha da fila da PERGUNTA: só ela fecha a coleta
create unique index if not exists whatsapp_pessoal_coletas_origem on public.whatsapp_pessoal_coletas (msg_origem);
create index if not exists whatsapp_pessoal_coletas_aberta on public.whatsapp_pessoal_coletas (chave_tel) where estado = 'aberta';
alter table public.whatsapp_pessoal_coletas enable row level security;
revoke all on public.whatsapp_pessoal_coletas from public, anon, authenticated;
grant all on public.whatsapp_pessoal_coletas to service_role;
grant usage, select on sequence public.whatsapp_pessoal_coletas_id_seq to service_role;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'agente_leitura') then
    execute 'revoke all on public.whatsapp_pessoal_pin, public.whatsapp_pessoal_coletas from agente_leitura';
  end if;
end $$;

-- pasta privada dos áudios: só o administrador ouve (link temporário pela tela); só a função zap grava e apaga
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('whatsapp-pessoal-audio', 'whatsapp-pessoal-audio', false, 8388608,
        array['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/webm', 'audio/amr'])
on conflict (id) do update set public = false, file_size_limit = 8388608,
  allowed_mime_types = array['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/webm', 'audio/amr'];
drop policy if exists whatsapp_pessoal_audio_admin_ler on storage.objects;
create policy whatsapp_pessoal_audio_admin_ler on storage.objects for select to authenticated
  using (bucket_id = 'whatsapp-pessoal-audio' and public.e_admin());

-- ---------------------------------------------------------------------
-- 2. Configuração: ganha guardar_dias e regras (o resto é o do v72)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_cfg() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb;
begin
  c := jsonb_build_object(
         'ligado', false, 'responder', false, 'so_fora_horario', true, 'avisar', true, 'transcrever', true,
         'sem_resposta_h', 2, 'espera_resposta_h', 12, 'por_dia', 40, 'idade_max_min', 30, 'guardar_dias', 30,
         'horario', jsonb_build_object('dias', '[1,2,3,4,5,6]'::jsonb, 'inicio', '08:00', 'fim', '18:00', 'sabado_fim', '12:00'),
         'silencio', jsonb_build_object('de', '22:00', 'ate', '07:00'),
         'grupos', '[]'::jsonb, 'regras', '[]'::jsonb)
       || coalesce((select dados -> 'zapPessoal' from public.config where id = 1), '{}'::jsonb);
  return c || jsonb_build_object(
    'ligado', public.whatsapp_pessoal_bool(c -> 'ligado', false),
    'responder', public.whatsapp_pessoal_bool(c -> 'responder', false),
    'so_fora_horario', public.whatsapp_pessoal_bool(c -> 'so_fora_horario', true),
    'avisar', public.whatsapp_pessoal_bool(c -> 'avisar', true),
    'transcrever', public.whatsapp_pessoal_bool(c -> 'transcrever', true),
    'sem_resposta_h', public.whatsapp_pessoal_num(c -> 'sem_resposta_h', 2, 1, 48),
    'espera_resposta_h', public.whatsapp_pessoal_num(c -> 'espera_resposta_h', 12, 1, 72),
    'por_dia', public.whatsapp_pessoal_num(c -> 'por_dia', 40, 1, 200),
    'idade_max_min', public.whatsapp_pessoal_num(c -> 'idade_max_min', 30, 5, 240),
    'guardar_dias', public.whatsapp_pessoal_num(c -> 'guardar_dias', 30, 1, 90),
    'grupos', case when jsonb_typeof(c -> 'grupos') = 'array' then c -> 'grupos' else '[]'::jsonb end,
    'regras', case when jsonb_typeof(c -> 'regras') = 'array' then c -> 'regras' else '[]'::jsonb end);
end $$;

-- ---------------------------------------------------------------------
-- 3. Auxiliares do texto e do PARAR
-- ---------------------------------------------------------------------
-- {nome} {saudacao} {hora} {oficina}. Sem nome, some também a vírgula antes ("Oi, {nome}!" vira "Oi!"). Cópia em JS: expandirTexto.
create or replace function public.whatsapp_pessoal_expandir(p_texto text, p_nome text, p_quando timestamptz) returns text
language plpgsql immutable set search_path = public as $$
declare v_nome text; v_min int; v_sa text; v_t text := coalesce(p_texto, ''); v_loc timestamp;
begin
  v_nome := coalesce((regexp_split_to_array(btrim(coalesce(p_nome, '')), '[ (]'))[1], '');
  v_nome := case when v_nome ~ '^\+?[0-9]' then '' else initcap(lower(v_nome)) end;
  v_loc := p_quando at time zone 'America/Sao_Paulo';
  v_min := extract(hour from v_loc)::int * 60 + extract(minute from v_loc)::int;
  v_sa := case when v_min < 720 then 'Bom dia' when v_min < 1080 then 'Boa tarde' else 'Boa noite' end;
  if v_nome = '' then v_t := regexp_replace(v_t, ',?[[:space:]]*\{nome\}', '', 'g'); v_t := regexp_replace(v_t, '^[,[:space:]]+', ''); end if;
  v_t := replace(v_t, '{nome}', v_nome);
  v_t := replace(v_t, '{saudacao}', v_sa);
  v_t := replace(v_t, '{hora}', to_char(v_loc, 'HH24:MI'));
  v_t := replace(v_t, '{oficina}', 'DTCar Centro Automotivo');
  return left(btrim(v_t), 1200);
end $$;

-- "Para adiantar o seu atendimento, me diga: a placa do carro, o que está acontecendo e se é orçamento ou agendamento."
create or replace function public.whatsapp_pessoal_pergunta(p_col jsonb) returns text
language plpgsql immutable set search_path = public as $$
declare v text[] := '{}'; k text; n int;
begin
  if p_col is null or jsonb_typeof(p_col) <> 'array' then return null; end if;
  for k in select e.value from jsonb_array_elements_text(p_col) with ordinality e(value, o) order by o loop
    if k = 'placa' and not 'a placa do carro' = any(v) then v := v || 'a placa do carro'::text;
    elsif k = 'problema' and not 'o que está acontecendo' = any(v) then v := v || 'o que está acontecendo'::text;
    elsif k = 'intencao' and not 'se é orçamento ou agendamento' = any(v) then v := v || 'se é orçamento ou agendamento'::text;
    end if;
  end loop;
  n := coalesce(array_length(v, 1), 0);
  if n = 0 then return null; end if;
  return 'Para adiantar o seu atendimento, me diga: ' ||
    case when n = 1 then v[1] else array_to_string(v[1:n - 1], ', ') || ' e ' || v[n] end || '.';
end $$;

-- O contato pediu PARAR? (a oficina inteira, a palavra na conversa ou a marca só da linha pessoal)
create or replace function public.whatsapp_pessoal_parou(p_tel text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(p_tel))
      or exists (select 1 from public.whatsapp_pessoal_mensagens m
                  where m.chave_tel = public.whatsapp_chave_tel(p_tel) and not m.de_mim
                    and m.texto ~* '^[[:space:]]*(parar|pare|sair|stop|cancelar)[[:punct:][:space:]]*$')
      or exists (select 1 from public.whatsapp_pessoal_contatos ct where ct.chave = public.whatsapp_chave_tel(p_tel) and ct.parar)
$$;

create or replace function public.whatsapp_pessoal_contato_resposta(p_tel text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select ct.resposta from public.whatsapp_pessoal_contatos ct where ct.chave = public.whatsapp_chave_tel(p_tel)), 'padrao')
$$;

-- ---------------------------------------------------------------------
-- 4. O MOTOR DE REGRAS (cópia em JS: regraAchar). Pura: recebe o grupo e a configuração, devolve a regra ou null.
-- A primeira regra LIGADA que combina em evento, grupo, horário e palavras vale.
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_regra_achar(
  p_evento text, p_gid text, p_texto text, p_cfg jsonb, p_agora timestamptz default now()) returns jsonb
language plpgsql stable set search_path = public as $$
declare c jsonb := p_cfg; h jsonb := coalesce(p_cfg -> 'horario', '{}'::jsonb); s jsonb := coalesce(p_cfg -> 'silencio', '{}'::jsonb);
        ag timestamp; dia int; t int; ini int; fimn int; pa int := -1; pb int := -1; sd int; sa int; pausa jsonb;
        dias_ok boolean; pausa_ok boolean := false; em_pausa boolean; dentro boolean; depois boolean; sil boolean;
        r jsonb; q text; ok boolean; w text; de int; ate int; tx text := lower(coalesce(p_texto, '')); tem boolean;
begin
  if p_gid is null then return null; end if;
  ag := p_agora at time zone 'America/Sao_Paulo';
  dia := case when extract(dow from ag)::int = 0 then 7 else extract(dow from ag)::int end;
  t := extract(hour from ag)::int * 60 + extract(minute from ag)::int;
  ini := public.whatsapp_pessoal_min(h ->> 'inicio', 480);
  fimn := case when dia = 6 and coalesce(h ->> 'sabado_fim', '') <> '' then public.whatsapp_pessoal_min(h ->> 'sabado_fim', 720)
               else public.whatsapp_pessoal_min(h ->> 'fim', 1080) end;
  pausa := h -> 'pausa';
  if pausa is not null and jsonb_typeof(pausa) = 'object' and coalesce(pausa ->> 'de', '') ~ '^\d{1,2}:\d{2}$' and coalesce(pausa ->> 'ate', '') ~ '^\d{1,2}:\d{2}$' then
    pa := public.whatsapp_pessoal_min(pausa ->> 'de', -1); pb := public.whatsapp_pessoal_min(pausa ->> 'ate', -1);
    pausa_ok := pa >= 0 and pb > pa;
  end if;
  dias_ok := coalesce(h -> 'dias', '[]'::jsonb) @> to_jsonb(dia);
  em_pausa := pausa_ok and t >= pa and t < pb;   -- só a faixa da pausa (igual ao protótipo), sem exigir dia útil
  dentro := dias_ok and t >= ini and t < fimn and not (pausa_ok and t >= pa and t < pb);
  sd := public.whatsapp_pessoal_min(s ->> 'de', 1320); sa := public.whatsapp_pessoal_min(s ->> 'ate', 420);
  sil := case when sd <= sa then t >= sd and t < sa else t >= sd or t < sa end;
  depois := not dentro and not (pausa_ok and dias_ok and t >= pa and t < pb) and not sil and dias_ok and t >= fimn;
  for r in select e.value from jsonb_array_elements(case when jsonb_typeof(c -> 'regras') = 'array' then c -> 'regras' else '[]'::jsonb end) e loop
    if jsonb_typeof(r) <> 'object' then continue; end if;
    if not (jsonb_typeof(r -> 'on') = 'boolean' and (r ->> 'on')::boolean) then continue; end if;
    if coalesce(r ->> 'evento', '') <> p_evento then continue; end if;
    if coalesce(r ->> 'grupo', '*') <> '*' and r ->> 'grupo' <> p_gid then continue; end if;
    q := coalesce(r ->> 'quando', 'qualquer');
    if q = 'dentro' then ok := dentro;
    elsif q = 'fora' then ok := not dentro;
    elsif q = 'almoco' then ok := em_pausa;
    elsif q = 'depois' then ok := depois;
    elsif q = 'custom' then
      de := case when coalesce(r ->> 'de', '') ~ '^\d{1,2}:\d{2}$' then public.whatsapp_pessoal_min(r ->> 'de', -1) end;
      ate := case when coalesce(r ->> 'ate', '') ~ '^\d{1,2}:\d{2}$' then public.whatsapp_pessoal_min(r ->> 'ate', -1) end;
      ok := de is not null and ate is not null and case when de > ate then t >= de or t < ate else t >= de and t < ate end;
    else ok := true; end if;
    if not ok then continue; end if;
    if p_evento = 'mensagem' and btrim(coalesce(r ->> 'palavras', '')) <> '' then
      tem := false;
      for w in select btrim(x) from unnest(string_to_array(coalesce(r ->> 'palavras', ''), ',')) x loop
        if w <> '' and position(lower(w) in tx) > 0 then tem := true; exit; end if;
      end loop;
      if not tem then continue; end if;
    end if;
    return r;
  end loop;
  return null;
end $$;

-- Decide a resposta de uma regra "responder" ou "coletar". Vale o que manda sobre as regras (PARAR, Nunca, silêncio,
-- robô desligado, idade máxima, "o Danilo já respondeu", teto do dia). A espera da REGRA substitui a geral.
-- Quando o Danilo falou por último com este contato: mensagem dele no celular (reação não conta) OU o que ele escreveu pela
-- Central (o motor descarta o "append": a mensagem da Central NÃO volta como "de mim", só existe como linha da fila de origem
-- 'danilo' enviada/enviando). O `em` da mensagem vem do relógio do TABLET: vale o MENOR entre ele e o recebimento no banco
-- (como o v74), para um tablet adiantado não fazer mensagem antiga parecer nova. p_envio = a conferência na hora de ENVIAR: vale só o
-- horário do BANCO (um tablet atrasado não fura o cancelamento) e a mensagem da Central ainda 'pendente' também conta.
drop function if exists public.whatsapp_pessoal_danilo_ultima(text);
create or replace function public.whatsapp_pessoal_danilo_ultima(p_tel text, p_envio boolean default false) returns timestamptz
language sql stable security definer set search_path = public as $$
  select greatest(
    (select max(case when p_envio then m.criado_em else least(m.em, m.criado_em) end) from public.whatsapp_pessoal_mensagens m
      where m.chave_tel = public.whatsapp_chave_tel(p_tel) and m.de_mim and m.tipo <> 'reacao'),
    (select max(f.criado_em) from public.whatsapp_pessoal_fila f
      where public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel) and f.origem = 'danilo'
        and f.situacao in (case when p_envio then 'pendente' else 'enviada' end, 'enviada', 'enviando')));
$$;

create or replace function public.whatsapp_pessoal_decidir_regra(p_tel text, p_em timestamptz, p_regra jsonb, p_nome text, p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); v_espera int; v_ultima timestamptz; v_dele timestamptz; v_hoje int;
        v_atraso int; v_lib timestamptz; v_texto text;
begin
  if not coalesce((c ->> 'ligado')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'robô desligado'); end if;
  if not coalesce((c ->> 'responder')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'resposta automática desligada'); end if;
  if public.whatsapp_pessoal_excluido(p_tel) then return jsonb_build_object('responder', false, 'motivo', 'número do sistema'); end if;
  if public.whatsapp_pessoal_parou(p_tel) then return jsonb_build_object('responder', false, 'motivo', 'o contato pediu PARAR'); end if;
  if public.whatsapp_pessoal_contato_resposta(p_tel) = 'nunca' then return jsonb_build_object('responder', false, 'motivo', 'você marcou "Nunca responde" para este contato'); end if;
  if public.whatsapp_pessoal_no_silencio(c) then return jsonb_build_object('responder', false, 'motivo', 'silêncio da madrugada'); end if;
  if p_em is not null and p_em < now() - make_interval(mins => coalesce((c ->> 'idade_max_min')::int, 30)) then
    return jsonb_build_object('responder', false, 'motivo', 'mensagem antiga');
  end if;
  v_espera := public.whatsapp_pessoal_num(p_regra -> 'espera', coalesce((c ->> 'espera_resposta_h')::int, 12), 1, 72);
  select max(f.criado_em) into v_ultima from public.whatsapp_pessoal_fila f
   where public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel)
     and f.origem in ('auto', 'ligacao') and f.situacao in ('pendente', 'enviando', 'enviada', 'erro');
  if v_ultima is not null and v_ultima > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'já respondeu a esse contato há pouco');
  end if;
  v_dele := public.whatsapp_pessoal_danilo_ultima(p_tel);
  if v_dele is not null and v_dele > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'o Danilo já respondeu esse contato');
  end if;
  select case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date then respostas_dia else 0 end
    into v_hoje from public.whatsapp_pessoal_conexao where id = 1;
  if coalesce(v_hoje, 0) >= coalesce((c ->> 'por_dia')::int, 40) then
    return jsonb_build_object('responder', false, 'motivo', 'teto de respostas do dia');
  end if;
  v_atraso := public.whatsapp_pessoal_num(p_regra -> 'atraso', 0, 0, 60);
  v_lib := now() + make_interval(mins => v_atraso)
           + make_interval(secs => case when v_atraso = 0 then 15 + floor(random() * 25)::int else floor(random() * 10)::int end);
  v_texto := public.whatsapp_pessoal_expandir(p_regra ->> 'texto', p_nome, v_lib);
  if v_texto = '' then return jsonb_build_object('responder', false, 'motivo', 'a regra está sem texto'); end if;
  return jsonb_build_object('responder', true, 'motivo', '', 'texto', v_texto, 'atraso', v_atraso, 'liberar_em', v_lib);
end $$;

-- ---------------------------------------------------------------------
-- 5. PIN para gerar nova chave do robô (a contagem de erros é AQUI; erro devolve resultado, não exceção,
-- porque a exceção desfaria a gravação do contador)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_pin_estado() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v record;
begin
  if not public.e_admin() then raise exception 'Só o administrador mexe no PIN.' using errcode = '42501'; end if;
  select * into v from public.whatsapp_pessoal_pin where id = 1;
  return jsonb_build_object('tem', v.hash is not null,
    'bloqueado', coalesce(v.bloqueado_ate > now(), false), 'bloqueado_ate', case when v.bloqueado_ate > now() then v.bloqueado_ate end,
    'minutos', case when v.bloqueado_ate > now() then ceil(extract(epoch from (v.bloqueado_ate - now())) / 60)::int end);
end $$;

-- confere o PIN: { ok } ou { ok:false, erro, bloqueado }
create or replace function public.whatsapp_pessoal_pin_conferir(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v record; n int;
begin
  select * into v from public.whatsapp_pessoal_pin where id = 1 for update;
  if v.hash is null then return jsonb_build_object('ok', false, 'erro', 'Ainda não há PIN: crie um.', 'sem_pin', true); end if;
  if v.bloqueado_ate is not null and v.bloqueado_ate > now() then
    n := ceil(extract(epoch from (v.bloqueado_ate - now())) / 60)::int;
    return jsonb_build_object('ok', false, 'bloqueado', true, 'minutos', n, 'erro', 'Bloqueado: tente de novo em ' || n || ' min.');
  end if;
  if coalesce(p_pin, '') ~ '^\d{4,6}$' and v.hash = crypt(p_pin, v.hash) then
    update public.whatsapp_pessoal_pin set erros = 0, rodadas = 0, bloqueado_ate = null, atualizado_em = now() where id = 1;
    return jsonb_build_object('ok', true);
  end if;
  n := v.erros + 1;
  if n >= 3 then
    -- bloqueio progressivo: 5 min, depois 10, 20, 40… até 24 h; só um acerto zera
    n := least(5 * (2 ^ least(v.rodadas, 12))::int, 1440);
    update public.whatsapp_pessoal_pin set erros = 0, rodadas = least(v.rodadas + 1, 12), bloqueado_ate = now() + make_interval(mins => n), atualizado_em = now() where id = 1;
    return jsonb_build_object('ok', false, 'bloqueado', true, 'minutos', n, 'erro', 'Bloqueado por ' || n || ' minutos (errou 3 vezes).');
  end if;
  update public.whatsapp_pessoal_pin set erros = n, atualizado_em = now() where id = 1;
  return jsonb_build_object('ok', false, 'erro', 'PIN errado. Tentativa ' || n || ' de 3.', 'tentativa', n);
end $$;

create or replace function public.whatsapp_pessoal_pin_criar(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v record;
begin
  if not public.e_admin() then raise exception 'Só o administrador mexe no PIN.' using errcode = '42501'; end if;
  if coalesce(p_pin, '') !~ '^\d{4,6}$' then return jsonb_build_object('ok', false, 'erro', 'Use de 4 a 6 números.'); end if;
  select * into v from public.whatsapp_pessoal_pin where id = 1 for update;
  if v.hash is not null then return jsonb_build_object('ok', false, 'erro', 'Já existe um PIN: use Alterar o PIN.'); end if;
  update public.whatsapp_pessoal_pin set hash = crypt(p_pin, gen_salt('bf')), erros = 0, bloqueado_ate = null, atualizado_em = now() where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.whatsapp_pessoal_pin_alterar(p_atual text, p_novo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador mexe no PIN.' using errcode = '42501'; end if;
  if coalesce(p_novo, '') !~ '^\d{4,6}$' then return jsonb_build_object('ok', false, 'erro', 'O PIN novo precisa ter de 4 a 6 números.'); end if;
  r := public.whatsapp_pessoal_pin_conferir(p_atual);
  if not coalesce((r ->> 'ok')::boolean, false) then return r; end if;
  update public.whatsapp_pessoal_pin set hash = crypt(p_novo, gen_salt('bf')), atualizado_em = now() where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.whatsapp_pessoal_nova_chave_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb; v_chave text;
begin
  if not public.e_admin() then raise exception 'Só o administrador gera a chave do motor.' using errcode = '42501'; end if;
  r := public.whatsapp_pessoal_pin_conferir(p_pin);
  if not coalesce((r ->> 'ok')::boolean, false) then return r; end if;
  v_chave := 'dtp_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.whatsapp_pessoal_conexao
     set motor_hash = encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'), motor_chave_em = now(), atualizado_em = now()
   where id = 1;
  return jsonb_build_object('ok', true, 'chave', v_chave);
end $$;

-- a função antiga (sem PIN) deixa de gerar chave quando já existe PIN: ninguém contorna o PIN chamando por ela
create or replace function public.whatsapp_pessoal_nova_chave() returns text
language plpgsql security definer set search_path = public as $$
declare v_chave text;
begin
  if not public.e_admin() then raise exception 'Só o administrador gera a chave do motor.' using errcode = '42501'; end if;
  if exists (select 1 from public.whatsapp_pessoal_pin where id = 1 and hash is not null) then
    raise exception 'Gerar a chave exige o PIN: use a Central do meu número.' using errcode = '42501';
  end if;
  v_chave := 'dtp_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.whatsapp_pessoal_conexao
     set motor_hash = encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'), motor_chave_em = now(), atualizado_em = now()
   where id = 1;
  return v_chave;
end $$;

-- ---------------------------------------------------------------------
-- 6. COLETA: a mensagem que responde à pergunta vira um pedido pendente na Agenda (uma coleta = um registro)
-- Devolve o texto do aviso ao Danilo (ou null). Não grava O.S.
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_coleta_fechar(
  p_tel text, p_k text, p_msg_id text, p_texto text, p_tipo text, p_em timestamptz, p_nome text) returns text
language plpgsql security definer set search_path = public as $$
declare v_col record; v_cli_id uuid; v_cli_nome text; v_nome text; v_placa text; v_vei_id uuid; v_vei_cli uuid; v_vei_marca text; v_vei_modelo text; v_vei_ano text; v_int text; v_serv text;
        v_obs text; v_ag uuid; v_tx text := coalesce(p_texto, ''); v_dia text;
begin
  -- robô ou resposta automática desligados, contato em PARAR ou "Nunca": a coleta não fecha
  if not coalesce((public.whatsapp_pessoal_cfg() ->> 'ligado')::boolean, false) or not coalesce((public.whatsapp_pessoal_cfg() ->> 'responder')::boolean, false)
     or public.whatsapp_pessoal_parou(p_tel) or public.whatsapp_pessoal_contato_resposta(p_tel) = 'nunca' then return null; end if;
  -- o Danilo falou com a pessoa depois da pergunta: a coleta acaba (a conversa é dele)
  update public.whatsapp_pessoal_coletas c set estado = 'expirada'
    from public.whatsapp_pessoal_fila f
   where f.id = c.fila_id and c.chave_tel = p_k and c.estado = 'aberta' and f.situacao = 'enviada' and f.enviada_em is not null
     and public.whatsapp_pessoal_danilo_ultima(c.telefone) > f.enviada_em;
  -- só fecha com mensagem que chegou DEPOIS de a PERGUNTA sair (situação 'enviada')
  select c.* into v_col from public.whatsapp_pessoal_coletas c
    join public.whatsapp_pessoal_fila f on f.id = c.fila_id
   where c.chave_tel = p_k and c.estado = 'aberta' and c.expira_em > now() and c.msg_origem <> p_msg_id
     and f.situacao = 'enviada' and f.enviada_em is not null and f.enviada_em < least(p_em, now())   -- relógio do tablet: vale o menor com o recebimento no banco
   order by c.id desc limit 1 for update of c;
  if not found then return null; end if;
  -- reserva a coleta ANTES de gravar a Agenda: mensagem repetida ou duas gravações ao mesmo tempo não duplicam
  update public.whatsapp_pessoal_coletas set estado = 'feita', msg_resposta = p_msg_id, feita_em = now() where id = v_col.id and estado = 'aberta';
  if not found then return null; end if;
  v_cli_id := public.whatsapp_cliente_do_tel(p_tel);
  if v_cli_id is not null then select nome into v_cli_nome from public.clientes where id = v_cli_id; end if;
  v_placa := replace(replace(substring(upper(v_tx) from '\y([A-Z]{3}[- ]?[0-9][A-Z0-9][0-9]{2})\y'), '-', ''), ' ', '');
  if v_placa is not null then
    select id, cliente_id, marca, modelo, ano::text into v_vei_id, v_vei_cli, v_vei_marca, v_vei_modelo, v_vei_ano
      from public.veiculos where upper(regexp_replace(coalesce(placa, ''), '[^A-Za-z0-9]', '', 'g')) = v_placa order by atualizado_em desc nulls last limit 1;
    if v_vei_id is not null and v_cli_id is null and v_vei_cli is not null then
      v_cli_id := v_vei_cli; select nome into v_cli_nome from public.clientes where id = v_cli_id;
    end if;
  end if;
  v_nome := coalesce(nullif(v_cli_nome, ''), nullif(upper(btrim(coalesce(p_nome, ''))), ''), 'CONTATO ' || regexp_replace(p_tel, '\D', '', 'g'));
  v_int := case when lower(v_tx) ~ '(agend|marcar|marca[çc][aã]o|hor[aá]rio|amanh|revis[aã]o)' then 'agendamento'
                when lower(v_tx) ~ '(or[çc]amento|pre[çc]o|valor|quanto|cota[çc][aã]o|custa)' then 'orçamento'
                else 'a combinar' end;
  v_serv := 'PEDIDO PELO WHATSAPP (' || v_int || ')' ||
            case when p_tipo = 'audio' then ': áudio do cliente — ouvir na Central do meu número'
                 else ': ' || left(regexp_replace(v_tx, '\s+', ' ', 'g'), 120) end;
  v_dia := to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  v_obs := 'Veio do WhatsApp do seu número em ' || v_dia || '. Sem horário confirmado: retornar para combinar.' || E'\n'
        || 'Telefone: ' || regexp_replace(p_tel, '\D', '', 'g') || E'\n'
        || 'Mensagem recebida: ' || left(v_tx, 600) || case when p_tipo = 'audio' then ' (áudio guardado na Central do meu número)' else '' end;
  insert into public.agendamentos (data, hora, situacao, cliente_id, veiculo_id, cliente, veiculo, servico, obs, criado_por_nome)
  values ((now() at time zone 'America/Sao_Paulo')::date, null, 'agendado', v_cli_id, v_vei_id,
          jsonb_strip_nulls(jsonb_build_object('nome', v_nome, 'telefone', nullif(regexp_replace(p_tel, '\D', '', 'g'), ''))),
          case when v_placa is not null then jsonb_strip_nulls(jsonb_build_object('placa', v_placa, 'marca', v_vei_marca, 'modelo', v_vei_modelo, 'ano', nullif(v_vei_ano, ''))) else '{}'::jsonb end,
          left(v_serv, 300), v_obs, 'Sistema (WhatsApp do meu número)')
  returning id into v_ag;
  update public.whatsapp_pessoal_coletas set agendamento_id = v_ag where id = v_col.id;
  return '📝 *' || initcap(lower(v_nome)) || '* respondeu a pergunta do assistente (' || v_int || ')'
      || case when v_placa is not null then ' · ' || v_placa else '' end
      || '. Virou pedido pendente na *Agenda*, sem horário: é só retornar para combinar.';
end $$;

-- ---------------------------------------------------------------------
-- 7. O motor guarda: o v74 + regras, coleta, PARAR da linha pessoal e dados do áudio
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_motor_guardar(p_chave text, p_id text, p_msgs jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; m jsonb; v_tel text; v_k text; v_em timestamptz; v_g jsonb; v_dec jsonb;
        v_guardadas int := 0; v_fora int := 0; v_resp int := 0; v_id bigint; v_fila bigint;
        v_tipo text; v_lig boolean; v_avisos text[] := '{}'; v_sufixo text;
        v_regra jsonb; v_acao text; v_ev text; v_nome text; v_lib timestamptz; v_perg text; v_sem_aviso boolean;
        v_coleta text; v_motivo text; v_fila_p bigint;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  c := public.whatsapp_pessoal_cfg();
  if not coalesce((c ->> 'ligado')::boolean, false) then
    return jsonb_build_object('guardadas', 0, 'fora', jsonb_array_length(coalesce(p_msgs, '[]'::jsonb)), 'respostas', 0, 'motivo', 'robô desligado');
  end if;
  for m in select * from jsonb_array_elements(coalesce(p_msgs, '[]'::jsonb)) loop
    v_tel := coalesce(m ->> 'telefone', '');
    v_k := public.whatsapp_chave_tel(v_tel);
    if coalesce(m ->> 'msg_id', '') = '' or coalesce(v_k, '') = '' then v_fora := v_fora + 1; continue; end if;
    -- o filtro do banco é o que vale: contato fora de grupo marcado não é guardado
    if not public.whatsapp_pessoal_pode_ler(v_tel, c) then v_fora := v_fora + 1; continue; end if;
    v_g := public.whatsapp_pessoal_grupo(v_tel, c);
    v_em := coalesce((m ->> 'em')::timestamptz, now());
    v_tipo := coalesce(nullif(m ->> 'tipo', ''), 'texto');
    v_lig := v_tipo in ('ligacao', 'ligacao_recusada');
    insert into public.whatsapp_pessoal_mensagens
      (msg_id, telefone, chave_tel, nome, de_mim, texto, tipo, em, responde_a, grupo_nome, cliente_id, audio_seg)
    values (m ->> 'msg_id', regexp_replace(v_tel, '\D', '', 'g'), v_k, left(coalesce(m ->> 'nome', ''), 80),
            coalesce((m ->> 'de_mim')::boolean, false), left(coalesce(m ->> 'texto', ''), 4000),
            v_tipo, v_em, nullif(m ->> 'responde_a', ''),
            left(coalesce(v_g ->> 'nome', ''), 40), public.whatsapp_cliente_do_tel(v_tel),
            case when v_tipo = 'audio' then public.whatsapp_pessoal_num(m -> 'audio_seg', null, 0, 36000) end)
    on conflict (msg_id) do nothing
    returning id into v_id;
    if v_id is null then continue; end if;         -- já estava guardada
    v_guardadas := v_guardadas + 1;
    if coalesce((m ->> 'de_mim')::boolean, false) then continue; end if;   -- o que ele mesmo escreveu (ou reagiu) não vira resposta nem aviso
    v_nome := coalesce((select nullif(ct.nome, '') from public.whatsapp_pessoal_contatos ct where ct.chave = v_k), nullif(m ->> 'nome', ''), '');
    -- COLETA: a mensagem que responde à pergunta do robô vira pedido pendente na Agenda (texto ou áudio)
    v_coleta := null;
    if v_tipo in ('texto', 'audio') then
      v_coleta := public.whatsapp_pessoal_coleta_fechar(v_tel, v_k, m ->> 'msg_id', coalesce(m ->> 'texto', ''), v_tipo, v_em, v_nome);
    end if;
    -- regras: a primeira ligada que combinar vale; nenhuma -> o padrão do grupo (v72 a v76)
    v_ev := case v_tipo when 'ligacao' then 'perdida' when 'ligacao_recusada' then 'recusada' else 'mensagem' end;
    v_regra := public.whatsapp_pessoal_regra_achar(v_ev, v_g ->> 'id', coalesce(m ->> 'texto', ''), c, now());
    v_sem_aviso := false; v_perg := null; v_acao := null;
    if v_regra is not null then
      v_acao := coalesce(nullif(v_regra ->> 'acao', ''), 'responder');
      if v_acao = 'ignorar' then
        v_dec := jsonb_build_object('responder', false, 'motivo', 'regra: ignorar'); v_sem_aviso := true;
      elsif v_acao = 'avisar' then
        v_dec := jsonb_build_object('responder', false, 'motivo', 'regra: só avisar');
      else
        v_dec := public.whatsapp_pessoal_decidir_regra(v_tel, v_em, v_regra, v_nome, c);
      end if;
    elsif public.whatsapp_pessoal_parou(v_tel) then
      v_dec := jsonb_build_object('responder', false, 'motivo', 'o contato pediu PARAR');
    elsif v_lig then
      v_dec := public.whatsapp_pessoal_decidir_ligacao(v_tel, v_em, v_tipo = 'ligacao_recusada', c);
    else
      v_dec := public.whatsapp_pessoal_decidir(v_tel, v_em, c);
    end if;
    if coalesce((v_dec ->> 'responder')::boolean, false) then
      if v_regra is not null then
        v_lib := (v_dec ->> 'liberar_em')::timestamptz;
        v_motivo := 'regra "' || left(coalesce(v_regra ->> 'nome', ''), 60) || '" · grupo ' || coalesce(v_g ->> 'nome', '');
      else
        v_lib := case when v_tipo = 'ligacao_recusada'
                   -- a recusada espera os minutos combinados pelo RELÓGIO DO BANCO (o do tablet pode estar errado);
                   -- na hora do envio o banco cancela se o Danilo tiver falado com a pessoa (motor_proxima)
                   then now() + make_interval(mins => coalesce((v_dec ->> 'espera_min')::int, 2)) + make_interval(secs => floor(random() * 10)::int)
                   else now() + make_interval(secs => 15 + floor(random() * 25)::int) end;
        v_motivo := case when v_tipo = 'ligacao_recusada' then 'ligação recusada · grupo ' || coalesce(v_dec ->> 'grupo', '')
                         when v_tipo = 'ligacao' then 'ligação perdida · grupo ' || coalesce(v_dec ->> 'grupo', '')
                         else 'grupo ' || coalesce(v_dec ->> 'grupo', '') || ' · fora do expediente' end;
      end if;
      insert into public.whatsapp_pessoal_fila (telefone, texto, motivo, msg_recebida, origem, liberar_em)
      values (regexp_replace(v_tel, '\D', '', 'g'), v_dec ->> 'texto', left(v_motivo, 200),
              m ->> 'msg_id', case when v_lig then 'ligacao' else 'auto' end, v_lib)
      returning id into v_fila;
      update public.whatsapp_pessoal_mensagens set resposta_fila_id = v_fila where id = v_id;
      -- regra "responder e perguntar dados": a pergunta sai logo depois do texto e abre a coleta (12 h)
      if v_acao = 'coletar' then
        v_perg := public.whatsapp_pessoal_pergunta(v_regra -> 'col');
        if v_perg is not null then
          insert into public.whatsapp_pessoal_fila (telefone, texto, motivo, msg_recebida, origem, liberar_em)
          values (regexp_replace(v_tel, '\D', '', 'g'), v_perg, left(v_motivo || ' · pergunta', 200),
                  m ->> 'msg_id', case when v_lig then 'ligacao' else 'auto' end, v_lib + interval '4 seconds')
          returning id into v_fila_p;
          insert into public.whatsapp_pessoal_coletas (chave_tel, telefone, regra_id, regra_nome, col, msg_origem, origem_em, fila_id)
          values (v_k, regexp_replace(v_tel, '\D', '', 'g'), left(coalesce(v_regra ->> 'id', ''), 60), left(coalesce(v_regra ->> 'nome', ''), 60),
                  coalesce(v_regra -> 'col', '[]'::jsonb), m ->> 'msg_id', v_em, v_fila_p)
          on conflict (msg_origem) do nothing;
        end if;
      end if;
      -- numa instrução só: ler e depois gravar deixava duas gravações ao mesmo tempo furarem o teto do dia
      update public.whatsapp_pessoal_conexao
         set respostas_dia = case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date
                                  then respostas_dia + 1 else 1 end,
             respostas_data = (now() at time zone 'America/Sao_Paulo')::date, atualizado_em = now()
       where id = 1;
      v_resp := v_resp + 1;
    end if;
    if v_coleta is not null then v_avisos := v_avisos || v_coleta; end if;
    -- aviso ao Danilo (sai pela fila da oficina). Um aviso por contato a cada 45 minutos. A regra "ignorar" não avisa.
    if coalesce((c ->> 'avisar')::boolean, true) and not v_sem_aviso then
      if not exists (select 1 from public.whatsapp_pessoal_mensagens a
                      where a.chave_tel = v_k and a.id <> v_id and a.avisado_em is not null
                        and a.avisado_em > now() - interval '45 minutes') then
        v_sufixo := case
          when coalesce((v_dec ->> 'responder')::boolean, false) and v_tipo = 'ligacao_recusada'
            then chr(10) || '_O assistente responde em ' || coalesce(nullif(v_dec ->> 'espera_min', ''), v_dec ->> 'atraso', '2') || ' min se você não falar com a pessoa._'
          when coalesce((v_dec ->> 'responder')::boolean, false) then chr(10) || '_O assistente já respondeu._'
          else '' end;
        v_avisos := v_avisos || (
          '*' || coalesce(nullif(left(coalesce(m ->> 'nome', ''), 40), ''), '+' || regexp_replace(v_tel, '\D', '', 'g')) || '*'
          || ' (' || coalesce(v_g ->> 'nome', 'contato') || '): '
          || case when v_tipo = 'ligacao' then '📞 ligou e não foi atendida'
                  when v_tipo = 'ligacao_recusada' then '📞 ligação recusada'
                  else left(coalesce(m ->> 'texto', ''), 180) end
          || v_sufixo);
        update public.whatsapp_pessoal_mensagens set avisado_em = now() where id = v_id;
      end if;
    end if;
  end loop;
  if array_length(v_avisos, 1) > 0 then
    perform public.whatsapp_interno('📱 *Mensagens no seu número*' || chr(10) || array_to_string(v_avisos, chr(10) || chr(10)));
  end if;
  return jsonb_build_object('guardadas', v_guardadas, 'fora', v_fora, 'respostas', v_resp);
end $$;
comment on function public.whatsapp_pessoal_motor_guardar(text, text, jsonb) is
  'Guarda mensagens, áudios e ligações não atendidas da linha pessoal (o banco confere o filtro de novo), aplica as regras (v78), abre e fecha a coleta, decide a resposta e avisa o Danilo pela fila da oficina.';

-- ---------------------------------------------------------------------
-- 8. ÁUDIO: a função zap sobe o arquivo e registra aqui; limpeza por prazo e por tamanho
-- ---------------------------------------------------------------------
-- a mensagem existe, é áudio de CONTATO e ainda não tem arquivo
create or replace function public.whatsapp_pessoal_audio_registrar(p_msg_id text, p_path text, p_mime text, p_seg int, p_bytes bigint) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.whatsapp_pessoal_mensagens
     set audio_path = p_path, audio_mime = left(coalesce(p_mime, ''), 60), audio_bytes = greatest(coalesce(p_bytes, 0), 0),
         audio_seg = coalesce(nullif(p_seg, 0), audio_seg), audio_apagado_em = null
   where msg_id = p_msg_id and tipo = 'audio' and not de_mim and (audio_path is null or audio_path = p_path);   -- reenvio do mesmo áudio = sucesso (não apaga o arquivo)
  return found;
end $$;

-- caminhos a apagar: vencidos pelo prazo de guarda e, se o total passar de ~900 MB, os MAIS ANTIGOS até ~800 MB
create or replace function public.whatsapp_pessoal_audio_vencido(p_limite int default 200) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v_dias int := public.whatsapp_pessoal_num(public.whatsapp_pessoal_cfg() -> 'guardar_dias', 30, 1, 90); v_total bigint; v_out text[];
begin
  select coalesce(sum(audio_bytes), 0) into v_total from public.whatsapp_pessoal_mensagens where audio_path is not null;
  select coalesce(array_agg(path order by em), '{}') into v_out from (
    select x.audio_path as path, x.em from (
      select audio_path, em, audio_bytes,
             sum(audio_bytes) over (order by em, id) as acumulado
        from public.whatsapp_pessoal_mensagens where audio_path is not null) x
     where x.em < now() - make_interval(days => v_dias)
        or (v_total > 900 * 1024 * 1024 and v_total - x.acumulado + x.audio_bytes > 800 * 1024 * 1024)
     order by x.em limit least(greatest(coalesce(p_limite, 200), 1), 500)) z;
  return v_out;
end $$;
-- OBS.: "v_total - acumulado + audio_bytes" é o que SOBRA se este áudio e todos os mais antigos forem apagados:
-- enquanto isso passa de 800 MB, o áudio ainda precisa sair.

create or replace function public.whatsapp_pessoal_audio_apagado(p_paths text[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.whatsapp_pessoal_mensagens set audio_path = null, audio_bytes = null, audio_apagado_em = now()
   where audio_path = any(p_paths);
  get diagnostics n = row_count; return n;
end $$;

-- pulso (v76) com a marca de que o áudio pode subir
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
    'audio', true,
    'responder', coalesce((c ->> 'responder')::boolean, false),
    'transcrever', coalesce((c ->> 'transcrever')::boolean, true),
    'contatos', public.whatsapp_pessoal_bool(c -> 'sincronizar_contatos', false),
    'chaves', coalesce(v_chaves, '[]'::jsonb), 'clientes', coalesce(v_clientes, false),
    'clientes_hash', case when coalesce(v_clientes, false) then public.whatsapp_pessoal_clientes_hash() end);
end $$;
-- próxima da fila (v77) com o PARAR da linha pessoal
-- cancela uma linha pendente da fila com o motivo escrito. Resposta do robô cancelada devolve UMA vaga do teto do dia
-- (o teto contou uma por resposta); a pergunta que vinha atrás cai junto, sem devolver outra, e a coleta dela expira.
create or replace function public.whatsapp_pessoal_fila_cancelar(p_id bigint, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  update public.whatsapp_pessoal_fila set situacao = 'cancelada', erro = left(p_motivo, 200) where id = p_id and situacao = 'pendente' returning * into v;
  if not found then return; end if;
  if exists (select 1 from public.whatsapp_pessoal_coletas where fila_id = v.id) then       -- era a pergunta: não conta vaga
    update public.whatsapp_pessoal_coletas set estado = 'expirada' where fila_id = v.id and estado = 'aberta';
    return;
  end if;
  if v.origem in ('auto', 'ligacao') then
    update public.whatsapp_pessoal_conexao
       set respostas_dia = greatest(0, respostas_dia - 1), atualizado_em = now()
     where id = 1 and respostas_data = (now() at time zone 'America/Sao_Paulo')::date;
    update public.whatsapp_pessoal_fila f set situacao = 'cancelada', erro = 'a resposta que vinha antes foi cancelada'
     where f.situacao = 'pendente' and f.id <> v.id and f.msg_recebida = v.msg_recebida and f.origem = v.origem
       and exists (select 1 from public.whatsapp_pessoal_coletas c where c.fila_id = f.id);
    update public.whatsapp_pessoal_coletas c set estado = 'expirada'
     where c.estado = 'aberta' and c.msg_origem = v.msg_recebida;
  end if;
end $$;

create or replace function public.whatsapp_pessoal_motor_proxima(p_chave text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record; v_lig_em timestamptz; c jsonb; v_m text; v_ult text;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  if not exists (select 1 from public.whatsapp_pessoal_conexao where id = 1 and dono_id = p_id and dono_ate > now()) then
    raise exception 'O motor não está com a linha pessoal.' using errcode = '55000';
  end if;
  -- v77: o que o Danilo escreveu pela Central e o robô não conseguiu mandar em 10 minutos NÃO sai horas depois
  update public.whatsapp_pessoal_fila set situacao = 'cancelada', erro = 'expirou: o robô ficou parado'
   where origem = 'danilo' and situacao = 'pendente' and criado_em < now() - interval '10 minutes';
  -- "enviando" esquecida (o motor caiu no meio) vira erro: nunca reenvia sozinha
  update public.whatsapp_pessoal_fila set situacao = 'erro', erro = 'o motor parou no meio do envio'
   where situacao = 'enviando' and criado_em < now() - interval '5 minutes';
  if exists (select 1 from public.whatsapp_pessoal_fila where situacao = 'enviando') then
    return jsonb_build_object('tem', false, 'motivo', 'uma resposta já está saindo');
  end if;
  -- pula as canceladas na MESMA chamada: o laço só termina numa linha que pode sair ou quando a fila de hoje acaba
  loop
  select * into v from public.whatsapp_pessoal_fila
   where situacao = 'pendente' and liberar_em <= now() order by id limit 1 for update skip locked;
  if not found then return case when v_ult is null then jsonb_build_object('tem', false) else jsonb_build_object('tem', false, 'motivo', v_ult) end; end if;
  -- o contato pediu PARAR entre a hora da fila e agora
  if exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(v.telefone)) then
    perform public.whatsapp_pessoal_fila_cancelar(v.id, 'o contato pediu PARAR');
    v_ult := 'cancelada: o contato pediu PARAR'; continue;
  end if;
  -- v78: o PARAR marcado só para a linha pessoal (Central › Contatos) também barra o envio
  if exists (select 1 from public.whatsapp_pessoal_contatos ct where ct.chave = public.whatsapp_chave_tel(v.telefone) and ct.parar) then
    perform public.whatsapp_pessoal_fila_cancelar(v.id, 'o contato está marcado como PARAR');
    v_ult := 'cancelada: o contato está marcado como PARAR'; continue;
  end if;
  -- resposta do ROBÔ (texto, ligação ou pergunta): confere de novo na hora de enviar, porque o atraso pode ser de até 60 min
  if v.origem in ('auto', 'ligacao') then
    c := public.whatsapp_pessoal_cfg();
    v_m := case
      when not coalesce((c ->> 'ligado')::boolean, false) then 'robô desligado'
      when not coalesce((c ->> 'responder')::boolean, false) then 'resposta automática desligada'
      when public.whatsapp_pessoal_contato_resposta(v.telefone) = 'nunca' then 'você marcou "Nunca responde" para este contato'
      when now() > v.liberar_em + interval '10 minutes' then 'expirou: o robô ficou parado'
      when public.whatsapp_pessoal_no_silencio(c) then 'caiu no silêncio da madrugada'
      when public.whatsapp_pessoal_danilo_ultima(v.telefone, true) > v.criado_em then 'o Danilo respondeu antes' end;
    if v_m is not null then
      perform public.whatsapp_pessoal_fila_cancelar(v.id, v_m);
      v_ult := 'cancelada: ' || v_m; continue;
    end if;
  end if;
  -- resposta de ligação: se o Danilo falou com a pessoa DEPOIS da chamada (mensagem ou reação dele), o robô não se mete
  if v.origem = 'ligacao' then
    select m.em into v_lig_em from public.whatsapp_pessoal_mensagens m where m.msg_id = v.msg_recebida;
    -- o `em` da chamada vem do relógio do TABLET; o criado_em é do banco. Vale o MENOR dos dois: com o relógio do
    -- tablet adiantado, a mensagem que o Danilo mandou depois da chamada ainda conta (errar para o lado de calar).
    if exists (select 1 from public.whatsapp_pessoal_mensagens m
                where m.chave_tel = public.whatsapp_chave_tel(v.telefone) and m.de_mim
                  and least(m.em, m.criado_em) >= least(coalesce(v_lig_em, v.criado_em), v.criado_em))
       or exists (select 1 from public.whatsapp_pessoal_fila d where public.whatsapp_chave_tel(d.telefone) = public.whatsapp_chave_tel(v.telefone)
                   and d.origem = 'danilo' and d.situacao in ('enviada', 'enviando') and d.criado_em >= least(coalesce(v_lig_em, v.criado_em), v.criado_em)) then
      perform public.whatsapp_pessoal_fila_cancelar(v.id, 'o Danilo falou com a pessoa');   -- devolve UMA vaga no teto do dia
      v_ult := 'cancelada: o Danilo falou com a pessoa'; continue;
    end if;
  end if;
  exit;
  end loop;
  update public.whatsapp_pessoal_fila set situacao = 'enviando', tentativas = tentativas + 1 where id = v.id;
  return jsonb_build_object('tem', true, 'id', v.id, 'telefone', v.telefone, 'texto', v.texto);
end $$;

-- ---------------------------------------------------------------------
-- 9. TELA: contatos (PARAR só da linha pessoal), ficha do contato, conversas, lidas e resumo
-- ---------------------------------------------------------------------
-- a lista única: agenda e escolhas, clientes do cadastro e quem já escreveu (v76) + a marca de PARAR
create or replace function public.whatsapp_pessoal_contatos_base() returns table (
  chave text, telefone text, nome text, grupo_id text, resposta text, origem text, parar boolean, e_cliente boolean)
language sql stable security definer set search_path = public as $$
  with cli as (
    select distinct public.whatsapp_chave_tel(v.t) as k
      from public.clientes cl, lateral (values (cl.telefone), (cl.telefone2), (cl.telefone3)) v(t)
     where coalesce(v.t, '') <> ''
  ), u as (
    select 1 as pri, ct.chave, ct.telefone, ct.nome, ct.grupo_id, ct.resposta,
           case when ct.da_agenda then 'agenda' else 'manual' end as origem, ct.parar
      from public.whatsapp_pessoal_contatos ct
    union all
    select 2, z.k, z.t, z.n, null::text, 'padrao', 'cliente', false
      from (select public.whatsapp_chave_tel(v.t) as k, regexp_replace(v.t, '\D', '', 'g') as t, cl.nome as n
              from public.clientes cl, lateral (values (cl.telefone), (cl.telefone2), (cl.telefone3)) v(t)
             where coalesce(v.t, '') <> '') z
     where coalesce(z.k, '') <> ''
    union all
    select 3, m.chave_tel, max(m.telefone), coalesce(max(m.nome) filter (where m.nome <> ''), ''), null::text, 'padrao', 'mensagem', false
      from public.whatsapp_pessoal_mensagens m where not m.de_mim and coalesce(m.chave_tel, '') <> ''
     group by m.chave_tel
  ), w as (
    select distinct on (u.chave) u.chave, u.telefone, u.nome, u.grupo_id, u.resposta, u.origem, u.parar from u order by u.chave, u.pri
  )
  select w.chave, w.telefone, w.nome, w.grupo_id, w.resposta, w.origem, w.parar, w.chave in (select k from cli)
    from w where not public.whatsapp_pessoal_excluido(w.telefone)
$$;

create or replace function public.whatsapp_pessoal_contatos_lista(
  p_busca text default '', p_grupo text default '', p_limite int default 100, p_pular int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; v jsonb; q text := lower(btrim(coalesce(p_busca, ''))); qd text := regexp_replace(coalesce(p_busca, ''), '\D', '', 'g');
begin
  if not public.e_admin() then raise exception 'Só o administrador vê os contatos da linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg();
  with f as (
    select b.* from public.whatsapp_pessoal_contatos_base() b
     where (q = '' or lower(b.nome) like '%' || q || '%' or (qd <> '' and b.telefone like '%' || qd || '%'))
  ), s as (
    -- o grupo de cada pessoa é conta cara: só se calcula para todos quando o filtro é por grupo; sem filtro, só para a página
    select f.*, count(*) over () as total
      from f
     where case when coalesce(p_grupo, '') = '' then true
                else (case when p_grupo = '-' then public.whatsapp_pessoal_grupo(f.telefone, c, f.e_cliente) is null
                           else public.whatsapp_pessoal_grupo(f.telefone, c, f.e_cliente) ->> 'id' = p_grupo end) end
     order by (f.nome = ''), lower(f.nome), f.telefone
     limit least(greatest(coalesce(p_limite, 100), 1), 300) offset greatest(coalesce(p_pular, 0), 0)
  ), pg as (
    select s.*, public.whatsapp_pessoal_grupo(s.telefone, c, s.e_cliente) as g from s
  )
  select jsonb_build_object('total', coalesce(max(s.total), 0), 'itens', coalesce(jsonb_agg(jsonb_build_object(
           'chave', s.chave, 'telefone', s.telefone, 'nome', s.nome, 'origem', s.origem,
           'grupo_id', s.grupo_id, 'resposta', s.resposta,
           'parar', s.parar, 'parar_global', (not s.parar and public.whatsapp_pessoal_parou(s.telefone)),
           'efetivo_id', s.g ->> 'id', 'efetivo_nome', s.g ->> 'nome',
           'ultimo', (select max(mm.em) from public.whatsapp_pessoal_mensagens mm where mm.chave_tel = s.chave and mm.tipo <> 'reacao'))
         order by (s.nome = ''), lower(s.nome), s.telefone), '[]'::jsonb))
    into v from pg s;
  return v;
end $$;

-- os quatro números do topo da aba Contatos
create or replace function public.whatsapp_pessoal_contatos_resumo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê os contatos da linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg();
  select jsonb_build_object('total', count(*),
           'responde', count(*) filter (where not x.par and x.resposta <> 'nunca' and x.g is not null
                                          and coalesce((x.g ->> 'ler')::boolean, true) and coalesce((x.g ->> 'responder')::boolean, false)),
           'nunca', count(*) filter (where x.resposta = 'nunca'),
           'parar', count(*) filter (where x.par))
    into v from (
      select b.resposta, (b.parar or public.whatsapp_pessoal_parou(b.telefone)) as par,
             public.whatsapp_pessoal_grupo(b.telefone, c, b.e_cliente) as g
        from public.whatsapp_pessoal_contatos_base() b) x;
  return v;
end $$;

-- salvar o grupo e a resposta (Padrão / Sempre / Nunca). Cria o registro de quem ainda não está na tabela.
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
   where chave = v_k and grupo_id is null and resposta = 'padrao' and not da_agenda and not parar;
end $$;

-- Marcar / tirar o PARAR só da linha pessoal (a oficina continua mandando para o cliente normalmente)
create or replace function public.whatsapp_pessoal_contato_parar(p_telefone text, p_nome text, p_parar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'); v_k text;
begin
  if not public.e_admin() then raise exception 'Só o administrador mexe nos contatos da linha pessoal.' using errcode = '42501'; end if;
  if length(v_tel) < 10 or length(v_tel) > 15 then raise exception 'Número inválido (use DDD + número).'; end if;
  v_k := public.whatsapp_chave_tel(v_tel);
  if coalesce(v_k, '') = '' then raise exception 'Número inválido (use DDD + número).'; end if;
  if public.whatsapp_pessoal_excluido(v_tel) then raise exception 'Este número é do próprio sistema.'; end if;
  insert into public.whatsapp_pessoal_contatos (chave, telefone, nome, parar)
  values (v_k, v_tel, left(btrim(coalesce(p_nome, '')), 80), coalesce(p_parar, false))
  on conflict (chave) do update
    set parar = coalesce(p_parar, false), nome = coalesce(nullif(excluded.nome, ''), public.whatsapp_pessoal_contatos.nome), atualizado_em = now();
  delete from public.whatsapp_pessoal_contatos
   where chave = v_k and grupo_id is null and resposta = 'padrao' and not da_agenda and not parar;
end $$;

-- "Tirar" da lista: apaga a escolha feita para a pessoa (volta ao padrão); cliente e quem escreveu continuam aparecendo
create or replace function public.whatsapp_pessoal_contato_tirar(p_telefone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador mexe nos contatos da linha pessoal.' using errcode = '42501'; end if;
  delete from public.whatsapp_pessoal_contatos where chave = public.whatsapp_chave_tel(p_telefone);
end $$;

create or replace function public.whatsapp_pessoal_contato_ficha(p_tel text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; k text := public.whatsapp_chave_tel(p_tel); ct record; g jsonb; v_nome text; v_ult timestamptz; v_cli boolean;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê os contatos da linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg();
  select * into ct from public.whatsapp_pessoal_contatos where chave = k;
  select coalesce(nullif(ct.nome, ''), (array_agg(m.nome order by m.em desc) filter (where m.nome <> ''))[1], ''), max(m.em) filter (where m.tipo <> 'reacao')
    into v_nome, v_ult from public.whatsapp_pessoal_mensagens m where m.chave_tel = k;
  v_cli := public.whatsapp_cliente_do_tel(p_tel) is not null;
  if v_nome = '' and v_cli then select cl.nome into v_nome from public.clientes cl where cl.id = public.whatsapp_cliente_do_tel(p_tel); end if;
  g := public.whatsapp_pessoal_grupo(p_tel, c, v_cli);
  return jsonb_build_object('telefone', regexp_replace(coalesce(p_tel, ''), '\D', '', 'g'), 'nome', coalesce(v_nome, ''),
    'grupo_id', ct.grupo_id, 'resposta', coalesce(ct.resposta, 'padrao'), 'parar', coalesce(ct.parar, false),
    'parar_global', (not coalesce(ct.parar, false) and public.whatsapp_pessoal_parou(p_tel)),
    'efetivo_id', g ->> 'id', 'efetivo_nome', g ->> 'nome', 'ultimo', v_ult, 'na_tabela', ct.chave is not null);
end $$;

-- a lista do "celular": uma linha por pessoa (reação não conta como mensagem)
create or replace function public.whatsapp_pessoal_conversas(p_limite int default 60) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x order by x.ultima desc), '[]'::jsonb) into v from (
    select m.chave_tel, max(m.telefone) as telefone, max(m.em) as ultima,
           coalesce((select nullif(ct.nome, '') from public.whatsapp_pessoal_contatos ct where ct.chave = m.chave_tel),
                    (array_agg(m.nome order by m.em desc) filter (where m.nome <> ''))[1], '') as nome,
           (array_agg(m.grupo_nome order by m.em desc) filter (where m.grupo_nome <> ''))[1] as grupo,
           (array_agg(m.texto order by m.em desc))[1] as texto,
           (array_agg(m.tipo order by m.em desc))[1] as tipo,
           (array_agg(m.de_mim order by m.em desc))[1] as de_mim,
           count(*) as quantas
      from public.whatsapp_pessoal_mensagens m
     where m.tipo <> 'reacao'
     group by m.chave_tel order by max(m.em) desc
     limit least(greatest(coalesce(p_limite, 60), 1), 200)) x;
  return v;
end $$;

-- as mensagens de uma conversa: com o áudio (caminho, duração, ou "apagado") e a marca de quem escreveu pelo robô
create or replace function public.whatsapp_pessoal_mensagens_de(p_tel text, p_limite int default 40) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x order by x.em), '[]'::jsonb) into v from (
    select m.id, m.texto, m.tipo, m.de_mim, m.em, m.nome, m.grupo_nome, m.resposta_fila_id,
           m.audio_path, m.audio_seg, (m.audio_apagado_em is not null) as audio_apagado,
           exists (select 1 from public.whatsapp_pessoal_fila f where f.msg_id = m.msg_id and f.origem in ('auto', 'ligacao')) as robo
      from public.whatsapp_pessoal_mensagens m
     where m.chave_tel = public.whatsapp_chave_tel(p_tel) and m.tipo <> 'reacao'
     order by m.em desc limit least(greatest(coalesce(p_limite, 40), 1), 200)) x;
  return v;
end $$;

-- o que saiu (ou vai sair) por esse número: o que o Danilo escreveu na Central E as respostas do robô
create or replace function public.whatsapp_pessoal_fila_de(p_tel text, p_limite int default 60) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_dias int := public.whatsapp_pessoal_num(public.whatsapp_pessoal_cfg() -> 'guardar_dias', 30, 1, 90);
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  -- o robô não guarda o que ele mesmo enviou como mensagem: a conversa mostra a fila pelo mesmo prazo de guarda das mensagens
  select coalesce(jsonb_agg(x order by x.id), '[]'::jsonb) into v from (
    select f.id, f.texto, f.situacao, f.erro, f.criado_em as em, f.enviada_em, f.origem, f.liberar_em,
           case when f.enviada_em is not null and f.origem in ('auto', 'ligacao') then greatest(0, round(extract(epoch from (f.enviada_em - f.criado_em)) / 60)::int) end as esperou_min
      from public.whatsapp_pessoal_fila f
     where public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel)
       and (f.criado_em > now() - make_interval(days => v_dias) or f.situacao in ('pendente', 'enviando'))
     order by f.id desc limit least(greatest(coalesce(p_limite, 60), 1), 100)) x;
  return v;
end $$;

-- aba Lidas: uma linha por conversa com o estado escrito (sem resposta / robô respondeu / você respondeu)
create or replace function public.whatsapp_pessoal_lidas(p_limite int default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; v_dias int; v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg(); v_dias := (c ->> 'guardar_dias')::int;
  select coalesce(jsonb_agg(y order by y.quando desc), '[]'::jsonb) into v from (
    select z.chave_tel, z.telefone, z.nome, z.grupo, z.trecho, z.tipo, z.quando, z.tipo_in,
           case when z.em_voce is not null and (z.em_in is null or z.em_voce > z.em_in) then 'voce'
                when z.robo then 'robo' else 'sem' end as k,
           greatest(0, round(extract(epoch from (now() - z.em_in)) / 3600)::int) as horas
      from (
        select m.chave_tel, max(m.telefone) as telefone,
               coalesce((select nullif(ct.nome, '') from public.whatsapp_pessoal_contatos ct where ct.chave = m.chave_tel),
                        (array_agg(m.nome order by m.em desc) filter (where m.nome <> ''))[1], '') as nome,
               (array_agg(m.grupo_nome order by m.em desc) filter (where m.grupo_nome <> ''))[1] as grupo,
               (array_agg(m.texto order by m.em desc))[1] as trecho,
               (array_agg(m.tipo order by m.em desc))[1] as tipo,
               max(m.em) as quando,
               max(m.em) filter (where not m.de_mim) as em_in,
               (array_agg(m.tipo order by m.em desc) filter (where not m.de_mim))[1] as tipo_in,
               max(m.em) filter (where m.de_mim) as em_voce,
               coalesce(bool_or(m.resposta_fila_id is not null) filter (where not m.de_mim and m.em = (
                  select max(m2.em) from public.whatsapp_pessoal_mensagens m2 where m2.chave_tel = m.chave_tel and not m2.de_mim and m2.tipo <> 'reacao')), false) as robo
          from public.whatsapp_pessoal_mensagens m
         where m.tipo <> 'reacao' and m.em > now() - make_interval(days => v_dias)
         group by m.chave_tel) z
     order by z.quando desc limit least(greatest(coalesce(p_limite, 100), 1), 300)) y;
  return v;
end $$;

-- os números do topo do Resumo (sem nomes nem mensagens)
create or replace function public.whatsapp_pessoal_central_resumo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; v_h int; v_sem int; v_lig int;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg(); v_h := (c ->> 'sem_resposta_h')::int;
  select count(*) into v_sem from (
    select m.chave_tel from public.whatsapp_pessoal_mensagens m
     where m.em > now() - interval '3 days' and m.tipo <> 'reacao' group by m.chave_tel
    having max(m.em) filter (where not m.de_mim) > coalesce(max(m.em) filter (where m.de_mim), '-infinity'::timestamptz)
       and max(m.em) filter (where not m.de_mim) < now() - make_interval(hours => v_h)
       and not coalesce(bool_or(m.resposta_fila_id is not null) filter (where not m.de_mim and m.em = (
              select max(m2.em) from public.whatsapp_pessoal_mensagens m2 where m2.chave_tel = m.chave_tel and not m2.de_mim and m2.tipo <> 'reacao')), false)) z;
  select count(*) into v_lig from public.whatsapp_pessoal_fila f
   where f.origem = 'ligacao' and f.situacao = 'enviada' and f.criado_em > now() - interval '7 days';
  return jsonb_build_object('sem_resposta', v_sem, 'sem_resposta_h', v_h, 'ligacoes_7d', v_lig);
end $$;

-- ---------------------------------------------------------------------
-- 10. Limpeza pelo prazo de guarda da tela (e vigia com o nome novo da tela)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_limpar() returns int
language plpgsql security definer set search_path = public as $$
declare n int; v_dias int := public.whatsapp_pessoal_num(public.whatsapp_pessoal_cfg() -> 'guardar_dias', 30, 1, 90);
begin
  -- mensagem com áudio só sai depois que a função zap apagou o arquivo (senão o arquivo ficaria sem dono)
  delete from public.whatsapp_pessoal_mensagens where em < now() - make_interval(days => v_dias) and audio_path is null;
  get diagnostics n = row_count;
  -- a fila guarda no mínimo 3 dias (72 h = a maior espera entre respostas): apagar antes faria o robô responder de novo
  delete from public.whatsapp_pessoal_fila where criado_em < now() - make_interval(days => greatest(v_dias, 3));
  update public.whatsapp_pessoal_coletas c set estado = 'expirada' from public.whatsapp_pessoal_fila f where f.id = c.fila_id and c.estado = 'aberta' and f.situacao in ('cancelada', 'erro');
  update public.whatsapp_pessoal_coletas set estado = 'expirada' where estado = 'aberta' and expira_em < now();
  delete from public.whatsapp_pessoal_coletas where aberta_em < now() - make_interval(days => v_dias);
  return n;
end $$;

-- vigia com o nome novo da tela
create or replace function public.whatsapp_pessoal_vigiar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; v record; v_alertas jsonb; v_sem int; v_texto text := ''; v_h int;
begin
  c := public.whatsapp_pessoal_cfg();
  select * into v from public.whatsapp_pessoal_conexao where id = 1;
  v_alertas := coalesce(v.alertas, '{}'::jsonb);
  if not coalesce((c ->> 'ligado')::boolean, false) then
    update public.whatsapp_pessoal_conexao set vigiado_em = now(), alertas = '{}'::jsonb where id = 1;
    return jsonb_build_object('ligado', false);
  end if;
  -- motor da linha pessoal sem sinal há 15 min
  if v.motor_visto is null or v.motor_visto < now() - interval '15 minutes' then
    if not (v_alertas ? 'motor') then
      v_alertas := v_alertas || jsonb_build_object('motor', now());
      perform public.whatsapp_interno('⚠️ O robô do *seu número* está sem sinal há mais de 15 minutos. As mensagens dele não estão sendo lidas nem respondidas.');
    end if;
  elsif v_alertas ? 'motor' then
    v_alertas := v_alertas - 'motor';
    perform public.whatsapp_interno('✅ O robô do *seu número* voltou a funcionar.');
  end if;
  -- mensagem de trabalho sem resposta há mais de X horas (pedido do Danilo)
  v_h := coalesce((c ->> 'sem_resposta_h')::int, 2);
  select count(*) into v_sem from (
    select m.chave_tel from public.whatsapp_pessoal_mensagens m
     where m.em > now() - interval '3 days' group by m.chave_tel
    having max(m.em) filter (where not m.de_mim) > coalesce(max(m.em) filter (where m.de_mim), '-infinity'::timestamptz)
       and max(m.em) filter (where not m.de_mim) < now() - make_interval(hours => v_h)) z;
  if v_sem > 0 and not public.whatsapp_pessoal_no_silencio(c)
     and coalesce((v_alertas ->> 'sem_resposta_em')::timestamptz, '-infinity'::timestamptz) < now() - interval '4 hours' then
    v_texto := '⏰ No *seu número* há ' || v_sem || ' conversa' || case when v_sem > 1 then 's' else '' end
            || ' de trabalho sem resposta há mais de ' || v_h || ' h. A lista está em Configurações › Central do meu número › Lidas.';
    perform public.whatsapp_interno(v_texto);
    v_alertas := v_alertas || jsonb_build_object('sem_resposta_em', now());
  end if;
  update public.whatsapp_pessoal_conexao set vigiado_em = now(), alertas = v_alertas where id = 1;
  return jsonb_build_object('ligado', true, 'sem_resposta', v_sem, 'alertas', v_alertas);
end $$;

-- marca do v78 para a tela (papel do api.temV12())
create or replace function public.whatsapp_pessoal_tem_central() returns boolean
language sql immutable as $$ select true $$;

-- ---------------------------------------------------------------------
-- Permissões. Internas fechadas (lição do v72); tela = administrador (e_admin por dentro); motor = chave do motor.
-- A função zap (service_role) confere a chave, registra e apaga os áudios.
-- ---------------------------------------------------------------------
revoke all on function public.whatsapp_pessoal_cfg(), public.whatsapp_pessoal_expandir(text, text, timestamptz),
  public.whatsapp_pessoal_pergunta(jsonb), public.whatsapp_pessoal_parou(text), public.whatsapp_pessoal_contato_resposta(text),
  public.whatsapp_pessoal_regra_achar(text, text, text, jsonb, timestamptz),
  public.whatsapp_pessoal_decidir_regra(text, timestamptz, jsonb, text, jsonb),
  public.whatsapp_pessoal_pin_conferir(text),
  public.whatsapp_pessoal_coleta_fechar(text, text, text, text, text, timestamptz, text),
  public.whatsapp_pessoal_contatos_base(), public.whatsapp_pessoal_danilo_ultima(text, boolean)
  from public, anon, authenticated;
revoke all on function public.whatsapp_pessoal_audio_registrar(text, text, text, int, bigint), public.whatsapp_pessoal_audio_vencido(int),
  public.whatsapp_pessoal_audio_apagado(text[]), public.whatsapp_pessoal_limpar(), public.whatsapp_pessoal_vigiar()
  from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.whatsapp_pessoal_conferir(text), public.whatsapp_pessoal_audio_registrar(text, text, text, int, bigint),
      public.whatsapp_pessoal_audio_vencido(int), public.whatsapp_pessoal_audio_apagado(text[]) to service_role;
  end if;
end $$;
revoke all on function public.whatsapp_pessoal_pin_estado(), public.whatsapp_pessoal_pin_criar(text), public.whatsapp_pessoal_pin_alterar(text, text),
  public.whatsapp_pessoal_nova_chave_pin(text), public.whatsapp_pessoal_nova_chave(), public.whatsapp_pessoal_contatos_lista(text, text, int, int),
  public.whatsapp_pessoal_contatos_resumo(), public.whatsapp_pessoal_contato_salvar(text, text, text, text),
  public.whatsapp_pessoal_contato_parar(text, text, boolean), public.whatsapp_pessoal_contato_tirar(text),
  public.whatsapp_pessoal_contato_ficha(text), public.whatsapp_pessoal_conversas(int), public.whatsapp_pessoal_mensagens_de(text, int),
  public.whatsapp_pessoal_fila_de(text, int), public.whatsapp_pessoal_lidas(int), public.whatsapp_pessoal_central_resumo(),
  public.whatsapp_pessoal_tem_central(), public.whatsapp_pessoal_tem_enviar() from public, anon;
grant execute on function public.whatsapp_pessoal_pin_estado(), public.whatsapp_pessoal_pin_criar(text), public.whatsapp_pessoal_pin_alterar(text, text),
  public.whatsapp_pessoal_nova_chave_pin(text), public.whatsapp_pessoal_nova_chave(), public.whatsapp_pessoal_contatos_lista(text, text, int, int),
  public.whatsapp_pessoal_contatos_resumo(), public.whatsapp_pessoal_contato_salvar(text, text, text, text),
  public.whatsapp_pessoal_contato_parar(text, text, boolean), public.whatsapp_pessoal_contato_tirar(text),
  public.whatsapp_pessoal_contato_ficha(text), public.whatsapp_pessoal_conversas(int), public.whatsapp_pessoal_mensagens_de(text, int),
  public.whatsapp_pessoal_fila_de(text, int), public.whatsapp_pessoal_lidas(int), public.whatsapp_pessoal_central_resumo(),
  public.whatsapp_pessoal_tem_central(), public.whatsapp_pessoal_tem_enviar() to authenticated;
revoke all on function public.whatsapp_pessoal_fila_cancelar(bigint, text) from public, anon, authenticated;
revoke all on function public.whatsapp_pessoal_motor_guardar(text, text, jsonb), public.whatsapp_pessoal_motor_proxima(text, text),
  public.whatsapp_pessoal_motor_pulso(text, text, jsonb, text, text, text, text) from public;
grant execute on function public.whatsapp_pessoal_motor_guardar(text, text, jsonb), public.whatsapp_pessoal_motor_proxima(text, text),
  public.whatsapp_pessoal_motor_pulso(text, text, jsonb, text, text, text, text) to anon, authenticated;
