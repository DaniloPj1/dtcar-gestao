-- =====================================================================
-- DTCar Gestão — v72 (03/12/2026): LINHA PESSOAL DO WHATSAPP (o número do Danilo), etapa 1 de 2.
--
-- Pedido do Danilo em 03/12/2026: "quero colocar o meu número pessoal, que eu também uso para o trabalho, no robô;
-- quero que ele monitore as mensagens que eu recebo". Respostas dele na entrevista do mesmo dia:
--   • o robô separa o que é TRABALHO do que é PESSOAL. Ele cria na tela os "grupos de contatos" e marca, em cada um,
--     se o robô LÊ e se ele RESPONDE;
--   • a intenção é o FORA DE HORÁRIO: "muitas vezes me mandam mensagem fora do horário e isso me perturba". O robô se
--     apresenta como assistente, pega a informação com a pessoa (reclamação, agenda) e avisa ele;
--   • o robô mostra na tela, avisa pelo WhatsApp, transcreve áudio e aponta mensagem sem resposta há mais de 2 h;
--   • envio: respostas GRAVADAS (esta etapa) e, para algumas, a ajuda do Claude (etapa 2);
--   • guardar o texto por 30 dias.
--
-- POR QUE UMA LINHA SEPARADA, e não uma segunda linha dentro das tabelas da oficina: a linha da oficina
-- (whatsapp_conexao id = 1) é a que fala com cliente, manda boleto, PDF, O.S. e carrega a fila, os tiques, o resumo e
-- o fluxo de OK/CANCELAR. Acrescentar uma segunda linha ali exigiria mexer em ~20 funções em produção, com risco de
-- parar o WhatsApp da oficina. A linha pessoal tem outra finalidade (ler, filtrar e responder fora de hora), então ela
-- ganha tabelas próprias, prefixo whatsapp_pessoal_, e NADA nas tabelas da oficina muda. O aviso ao Danilo é a única
-- ponte: ele sai pela fila da oficina (whatsapp_interno, v36), que já sabe o número dele e o silêncio da madrugada.
--
-- O QUE NÃO É CONFIGURÁVEL (regra de segurança e de privacidade; a cópia em js/zappessoal.js é só para a tela e o motor):
--   • só conversa individual: grupo, status, lista de transmissão e canal nunca entram;
--   • o número da OFICINA nunca é lido nem respondido (senão o robô responderia os avisos do próprio sistema, em laço);
--   • o próprio número nunca é respondido;
--   • contato que pediu PARAR (whatsapp_optout) não recebe resposta;
--   • contato FORA de grupo marcado para ler não é guardado — é assim que a conversa de família fica fora do sistema;
--   • o robô nunca começa conversa: só responde quem escreveu para ele.
--
-- Dado operacional novo: log de 30 dias. As tabelas ficam FORA do backup, do banco do PC e da restauração, e são
-- PRESERVADAS pelo espelho do sistema antigo (não existem no OS Oficina), como as outras tabelas do WhatsApp.
-- Antes e depois da virada do período de transição o comportamento é o mesmo. Idempotente: pode rodar mais de uma vez.
-- Precisa do v36 (avisos) e do v25 (whatsapp_chave_tel, whatsapp_optout) já rodados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Situação da conexão (uma linha) — a tela do administrador lê, menos o resumo da chave do motor
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_pessoal_conexao (
  id int primary key default 1 check (id = 1),
  situacao text not null default 'desligado' check (situacao in ('desligado', 'pareando', 'conectado', 'erro')),
  numero text not null default '',             -- número vinculado (o pessoal do Danilo)
  detalhe text not null default '',            -- última mensagem para a tela
  qr_svg text,                                 -- QR Code do pareamento (quem desenha é o motor do tablet)
  pedido text,                                 -- pedido ao motor: 'parear' ou 'desconectar'
  motor_hash text,                             -- sha256 da chave do motor da linha pessoal (nunca a chave)
  motor_chave_em timestamptz,
  motor_visto timestamptz,                     -- último sinal do motor
  motor_info jsonb,                            -- versão, aparelho, contadores
  dono_id text,                                -- processo que está com a linha
  dono_ate timestamptz,
  numero_oficina text not null default '',     -- cópia do número da oficina (trava do laço; ver whatsapp_pessoal_excluido)
  respostas_dia int not null default 0,        -- respostas automáticas que já saíram hoje
  respostas_data date,
  vigiado_em timestamptz,
  alertas jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
insert into public.whatsapp_pessoal_conexao (id) values (1) on conflict (id) do nothing;
comment on table public.whatsapp_pessoal_conexao is 'Situação da linha pessoal do WhatsApp (v72). Uma linha; só o administrador lê, sem o resumo da chave do motor.';
alter table public.whatsapp_pessoal_conexao add column if not exists numero_oficina text not null default '';
alter table public.whatsapp_pessoal_conexao enable row level security;
drop policy if exists whatsapp_pessoal_conexao_ler on public.whatsapp_pessoal_conexao;
create policy whatsapp_pessoal_conexao_ler on public.whatsapp_pessoal_conexao for select to authenticated using (public.e_admin());
revoke all on public.whatsapp_pessoal_conexao from public, anon, authenticated;
grant select (id, situacao, numero, detalhe, qr_svg, pedido, motor_chave_em, motor_visto, motor_info,
              dono_ate, respostas_dia, respostas_data, vigiado_em, alertas, atualizado_em)
  on public.whatsapp_pessoal_conexao to authenticated;
grant all on public.whatsapp_pessoal_conexao to service_role;

-- ---------------------------------------------------------------------
-- 2. Sessão do WhatsApp da linha pessoal — NINGUÉM do sistema lê (quem tem isso tem o WhatsApp dele inteiro)
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_pessoal_sessao (
  chave text primary key,                      -- 'creds' ou 'k:<tipo>:<id>'
  valor jsonb not null,
  atualizado_em timestamptz not null default now()
);
comment on table public.whatsapp_pessoal_sessao is 'Chaves da sessão do WhatsApp pessoal (v72). Sem política de leitura: nem o administrador lê. Fora do backup.';
alter table public.whatsapp_pessoal_sessao enable row level security;  -- sem política: ninguém lê pelo sistema
revoke all on public.whatsapp_pessoal_sessao from public, anon, authenticated;
grant all on public.whatsapp_pessoal_sessao to service_role;

-- ---------------------------------------------------------------------
-- 3. Mensagens guardadas (30 dias) — só as dos grupos marcados para ler
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_pessoal_mensagens (
  id bigserial primary key,
  msg_id text not null unique,
  telefone text not null default '',
  chave_tel text not null default '',          -- whatsapp_chave_tel(telefone), para juntar a conversa
  nome text not null default '',               -- nome do perfil no WhatsApp (não é cadastro)
  de_mim boolean not null default false,       -- true = o próprio Danilo escreveu
  texto text not null default '',
  tipo text not null default 'texto',
  em timestamptz not null default now(),
  responde_a text,
  grupo_nome text not null default '',         -- em que grupo de contatos o número caiu
  cliente_id uuid,                             -- cliente do cadastro, quando o telefone casa
  avisado_em timestamptz,                      -- quando o Danilo foi avisado desta mensagem
  resposta_fila_id bigint,                     -- resposta automática que saiu por causa dela
  criado_em timestamptz not null default now()
);
comment on table public.whatsapp_pessoal_mensagens is 'Mensagens da linha pessoal do WhatsApp dos contatos de trabalho (v72). 30 dias; só o administrador lê. Fora do backup.';
create index if not exists whatsapp_pessoal_mensagens_tel_em on public.whatsapp_pessoal_mensagens (chave_tel, em desc);
create index if not exists whatsapp_pessoal_mensagens_em on public.whatsapp_pessoal_mensagens (em);
alter table public.whatsapp_pessoal_mensagens enable row level security;
drop policy if exists whatsapp_pessoal_mensagens_ler on public.whatsapp_pessoal_mensagens;
create policy whatsapp_pessoal_mensagens_ler on public.whatsapp_pessoal_mensagens for select to authenticated using (public.e_admin());
revoke all on public.whatsapp_pessoal_mensagens from public, anon, authenticated;
grant select on public.whatsapp_pessoal_mensagens to authenticated;
grant all on public.whatsapp_pessoal_mensagens to service_role;
grant usage, select on sequence public.whatsapp_pessoal_mensagens_id_seq to service_role;

-- ---------------------------------------------------------------------
-- 4. Fila das respostas automáticas (só texto; esta linha nunca manda PDF)
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_pessoal_fila (
  id bigserial primary key,
  telefone text not null,
  texto text not null,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'enviando', 'enviada', 'erro', 'cancelada')),
  origem text not null default 'auto' check (origem in ('auto', 'danilo')),
  motivo text not null default '',             -- por que esta resposta saiu (grupo, fora do horário)
  msg_recebida text,                           -- msg_id da mensagem que ela responde
  liberar_em timestamptz not null default now(),
  tentativas int not null default 0,
  enviada_em timestamptz,
  msg_id text,
  erro text,
  criado_em timestamptz not null default now()
);
comment on table public.whatsapp_pessoal_fila is 'Respostas automáticas da linha pessoal do WhatsApp (v72). Só texto. Fora do backup.';
create index if not exists whatsapp_pessoal_fila_pend on public.whatsapp_pessoal_fila (liberar_em) where situacao = 'pendente';
create index if not exists whatsapp_pessoal_fila_em on public.whatsapp_pessoal_fila (criado_em);
alter table public.whatsapp_pessoal_fila enable row level security;
drop policy if exists whatsapp_pessoal_fila_ler on public.whatsapp_pessoal_fila;
create policy whatsapp_pessoal_fila_ler on public.whatsapp_pessoal_fila for select to authenticated using (public.e_admin());
revoke all on public.whatsapp_pessoal_fila from public, anon, authenticated;
grant select on public.whatsapp_pessoal_fila to authenticated;
grant all on public.whatsapp_pessoal_fila to service_role;
grant usage, select on sequence public.whatsapp_pessoal_fila_id_seq to service_role;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'agente_leitura') then
    execute 'revoke all on public.whatsapp_pessoal_sessao, public.whatsapp_pessoal_conexao, '
         || 'public.whatsapp_pessoal_mensagens, public.whatsapp_pessoal_fila from agente_leitura';
  end if;
end $$;

-- =====================================================================
-- REGRAS DO FILTRO (a cópia que vale; js/zappessoal.js tem a mesma lógica para a tela e para o motor)
-- =====================================================================

-- Número fora da faixa, escrito errado ou de outro tipo volta ao padrão. A tela já limita, mas o banco NÃO pode
-- depender disso: um "por_dia": "muitas" gravado por engano derrubaria a gravação do lote inteiro de mensagens.
create or replace function public.whatsapp_pessoal_num(p jsonb, p_padrao int, p_min int, p_max int) returns int
language plpgsql immutable as $$
declare n int;
begin
  if p is null or jsonb_typeof(p) not in ('number', 'string') then return p_padrao; end if;
  begin n := floor((p #>> '{}')::numeric)::int; exception when others then return p_padrao; end;
  if n is null or n < p_min or n > p_max then return p_padrao; end if;
  return n;
end $$;

-- Chave de liga/desliga: qualquer coisa que não seja true/false vale o padrão.
create or replace function public.whatsapp_pessoal_bool(p jsonb, p_padrao boolean) returns boolean
language sql immutable as $$
  select case when p is null or jsonb_typeof(p) <> 'boolean' then p_padrao else (p #>> '{}')::boolean end
$$;

-- Configuração com os padrões onde o Danilo não escolheu nada (cfg.zapPessoal, tabela config).
create or replace function public.whatsapp_pessoal_cfg() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb;
begin
  c := jsonb_build_object(
         'ligado', false, 'responder', false, 'so_fora_horario', true, 'avisar', true, 'transcrever', true,
         'sem_resposta_h', 2, 'espera_resposta_h', 12, 'por_dia', 40, 'idade_max_min', 30,
         'horario', jsonb_build_object('dias', '[1,2,3,4,5,6]'::jsonb, 'inicio', '08:00', 'fim', '18:00', 'sabado_fim', '12:00'),
         'silencio', jsonb_build_object('de', '22:00', 'ate', '07:00'),
         'grupos', '[]'::jsonb)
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
    'grupos', case when jsonb_typeof(c -> 'grupos') = 'array' then c -> 'grupos' else '[]'::jsonb end);
end $$;

-- "08:00" -> minutos do dia
create or replace function public.whatsapp_pessoal_min(p text, p_padrao int) returns int
language sql immutable as $$
  select case when coalesce(p, '') ~ '^\d{1,2}:\d{2}$'
              then least(1439, split_part(p, ':', 1)::int * 60 + split_part(p, ':', 2)::int)
              else p_padrao end
$$;

-- Está no expediente da oficina? (dias gravados 1=seg … 6=sáb, 7=dom; sábado tem fim próprio)
create or replace function public.whatsapp_pessoal_no_expediente(p_cfg jsonb default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); h jsonb; agora timestamp; dia int; m int; fim int;
begin
  h := coalesce(c -> 'horario', '{}'::jsonb);
  agora := now() at time zone 'America/Sao_Paulo';
  dia := case when extract(dow from agora)::int = 0 then 7 else extract(dow from agora)::int end;
  if not (coalesce(h -> 'dias', '[]'::jsonb) @> to_jsonb(dia)) then return false; end if;
  m := extract(hour from agora)::int * 60 + extract(minute from agora)::int;
  fim := case when dia = 6 and coalesce(h ->> 'sabado_fim', '') <> ''
              then public.whatsapp_pessoal_min(h ->> 'sabado_fim', 720)
              else public.whatsapp_pessoal_min(h ->> 'fim', 1080) end;
  return m >= public.whatsapp_pessoal_min(h ->> 'inicio', 480) and m < fim;
end $$;

-- Está no silêncio da madrugada? (faixa que atravessa a meia-noite)
create or replace function public.whatsapp_pessoal_no_silencio(p_cfg jsonb default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); s jsonb; m int; de int; ate int;
begin
  s := coalesce(c -> 'silencio', '{}'::jsonb);
  m := extract(hour from now() at time zone 'America/Sao_Paulo')::int * 60
       + extract(minute from now() at time zone 'America/Sao_Paulo')::int;
  de := public.whatsapp_pessoal_min(s ->> 'de', 1320); ate := public.whatsapp_pessoal_min(s ->> 'ate', 420);
  return case when de <= ate then m >= de and m < ate else m >= de or m < ate end;
end $$;

-- Números que o robô NUNCA lê nem responde: o da oficina (os avisos do próprio sistema) e o dele mesmo.
-- O número da OFICINA é guardado em whatsapp_pessoal_conexao.numero_oficina a cada sinal do motor: desconectar a linha
-- da oficina limpa whatsapp_conexao.numero, e sem essa cópia a trava do laço cairia justamente aí.
create or replace function public.whatsapp_pessoal_excluido(p_tel text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.whatsapp_chave_tel(p_tel) in (
           coalesce((select public.whatsapp_chave_tel(numero) from public.whatsapp_conexao where id = 1 and numero <> ''), '-'),
           coalesce((select public.whatsapp_chave_tel(alerta_telefone) from public.whatsapp_conexao where id = 1 and coalesce(alerta_telefone, '') <> ''), '-'),
           coalesce((select public.whatsapp_chave_tel(numero_oficina) from public.whatsapp_pessoal_conexao where id = 1 and numero_oficina <> ''), '-'),
           coalesce((select public.whatsapp_chave_tel(numero) from public.whatsapp_pessoal_conexao where id = 1 and numero <> ''), '-'))
$$;
comment on function public.whatsapp_pessoal_excluido(text) is 'Número do sistema (oficina, número dos avisos e a própria linha pessoal): nunca lido nem respondido — evitaria laço de robô com robô.';

-- Em que grupo de contatos esse telefone cai? Devolve o grupo (jsonb) ou null.
create or replace function public.whatsapp_pessoal_grupo(p_tel text, p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); g jsonb; k text; e_cliente boolean := null;
begin
  k := public.whatsapp_chave_tel(p_tel);
  if coalesce(k, '') = '' then return null; end if;
  for g in select * from jsonb_array_elements(coalesce(c -> 'grupos', '[]'::jsonb)) loop
    if exists (select 1 from jsonb_array_elements_text(coalesce(g -> 'numeros', '[]'::jsonb)) n
                where public.whatsapp_chave_tel(n.value) = k) then
      return g;
    end if;
    if coalesce((g ->> 'clientes')::boolean, false) then
      if e_cliente is null then e_cliente := public.whatsapp_cliente_do_tel(p_tel) is not null; end if;
      if e_cliente then return g; end if;
    end if;
  end loop;
  return null;
end $$;

-- O robô guarda a mensagem desse contato?
create or replace function public.whatsapp_pessoal_pode_ler(p_tel text, p_cfg jsonb default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); g jsonb;
begin
  if not coalesce((c ->> 'ligado')::boolean, false) then return false; end if;
  if public.whatsapp_pessoal_excluido(p_tel) then return false; end if;
  g := public.whatsapp_pessoal_grupo(p_tel, c);
  return g is not null and coalesce((g ->> 'ler')::boolean, true);
end $$;

-- Decide a resposta automática. Devolve { responder, motivo, texto, grupo }.
create or replace function public.whatsapp_pessoal_decidir(p_tel text, p_em timestamptz, p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); g jsonb; v_espera int; v_texto text;
        v_hoje int; v_ultima timestamptz; v_dele timestamptz;
begin
  if not coalesce((c ->> 'ligado')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'robô desligado'); end if;
  if not coalesce((c ->> 'responder')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'resposta automática desligada'); end if;
  if public.whatsapp_pessoal_excluido(p_tel) then return jsonb_build_object('responder', false, 'motivo', 'número do sistema'); end if;
  if exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(p_tel))
     or exists (select 1 from public.whatsapp_pessoal_mensagens m
                 where m.chave_tel = public.whatsapp_chave_tel(p_tel) and not m.de_mim
                   and m.texto ~* '^[[:space:]]*(parar|pare|sair|stop|cancelar)[[:punct:][:space:]]*$') then
    return jsonb_build_object('responder', false, 'motivo', 'o contato pediu PARAR');
  end if;
  g := public.whatsapp_pessoal_grupo(p_tel, c);
  if g is null then return jsonb_build_object('responder', false, 'motivo', 'contato fora dos grupos'); end if;
  if not coalesce((g ->> 'ler')::boolean, true) then
    return jsonb_build_object('responder', false, 'motivo', 'o grupo "' || coalesce(g ->> 'nome', '') || '" não é lido');
  end if;
  if not coalesce((g ->> 'responder')::boolean, false) then
    return jsonb_build_object('responder', false, 'motivo', 'o grupo "' || coalesce(g ->> 'nome', '') || '" não é respondido');
  end if;
  if public.whatsapp_pessoal_no_silencio(c) then return jsonb_build_object('responder', false, 'motivo', 'silêncio da madrugada'); end if;
  if coalesce((c ->> 'so_fora_horario')::boolean, true) and public.whatsapp_pessoal_no_expediente(c) then
    return jsonb_build_object('responder', false, 'motivo', 'dentro do expediente');
  end if;
  if p_em is not null and p_em < now() - make_interval(mins => coalesce((c ->> 'idade_max_min')::int, 30)) then
    return jsonb_build_object('responder', false, 'motivo', 'mensagem antiga');
  end if;
  v_espera := coalesce((c ->> 'espera_resposta_h')::int, 12);
  -- já respondeu esse contato há pouco? (resposta automática que saiu)
  select max(f.criado_em) into v_ultima from public.whatsapp_pessoal_fila f
   where public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel)
     and f.origem = 'auto' and f.situacao in ('pendente', 'enviando', 'enviada', 'erro');
  if v_ultima is not null and v_ultima > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'já respondeu a esse contato há pouco');
  end if;
  -- o próprio Danilo já respondeu esse contato pelo celular dele? então o robô não entra na frente
  select max(m.em) into v_dele from public.whatsapp_pessoal_mensagens m
   where m.chave_tel = public.whatsapp_chave_tel(p_tel) and m.de_mim;
  if v_dele is not null and v_dele > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'o Danilo já respondeu esse contato');
  end if;
  select case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date then respostas_dia else 0 end
    into v_hoje from public.whatsapp_pessoal_conexao where id = 1;
  if coalesce(v_hoje, 0) >= coalesce((c ->> 'por_dia')::int, 40) then
    return jsonb_build_object('responder', false, 'motivo', 'teto de respostas do dia');
  end if;
  v_texto := nullif(btrim(coalesce(g ->> 'resposta', '')), '');
  if v_texto is null then
    v_texto := 'Olá! Eu sou o assistente do WhatsApp do Danilo, da DTCar Centro Automotivo.' || chr(10)
            || 'Ele está fora do horário de atendimento agora e vai ver a sua mensagem no próximo expediente.' || chr(10)
            || 'Para já adiantar, me diga por favor:' || chr(10)
            || '• a placa do carro;' || chr(10) || '• o que está acontecendo com ele;' || chr(10)
            || '• se você quer orçamento ou agendar.' || chr(10) || 'Obrigado!';
  end if;
  return jsonb_build_object('responder', true, 'motivo', '', 'grupo', coalesce(g ->> 'nome', ''), 'texto', left(v_texto, 1200));
end $$;

-- =====================================================================
-- CHAVE DO MOTOR DA LINHA PESSOAL (a tela gera e revoga; o banco guarda só o sha256)
-- =====================================================================
create or replace function public.whatsapp_pessoal_nova_chave() returns text
language plpgsql security definer set search_path = public as $$
declare v_chave text;
begin
  if not public.e_admin() then raise exception 'Só o administrador gera a chave do motor.' using errcode = '42501'; end if;
  v_chave := 'dtp_' || encode(gen_random_bytes(32), 'hex');
  update public.whatsapp_pessoal_conexao
     set motor_hash = encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'), motor_chave_em = now(), atualizado_em = now()
   where id = 1;
  return v_chave;
end $$;

create or replace function public.whatsapp_pessoal_revogar() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador revoga a chave do motor.' using errcode = '42501'; end if;
  update public.whatsapp_pessoal_conexao
     set motor_hash = null, motor_chave_em = null, dono_id = null, dono_ate = null, atualizado_em = now()
   where id = 1;
end $$;

-- Pedido da tela ao motor: 'parear' (mostrar o QR Code) ou 'desconectar' (apagar a sessão)
create or replace function public.whatsapp_pessoal_pedir(p_pedido text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador comanda a linha pessoal.' using errcode = '42501'; end if;
  if coalesce(p_pedido, '') not in ('parear', 'desconectar') then
    raise exception 'Pedido desconhecido: %', p_pedido using errcode = '22023';
  end if;
  update public.whatsapp_pessoal_conexao
     set pedido = p_pedido, qr_svg = null,
         detalhe = case when p_pedido = 'parear' then 'Pareamento pedido: o tablet vai mostrar o QR Code aqui.'
                        else 'Desconexão pedida ao tablet.' end,
         atualizado_em = now()
   where id = 1;
end $$;

create or replace function public.whatsapp_pessoal_conferir(p_chave text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_chave is null or length(p_chave) < 40 or not exists (
       select 1 from public.whatsapp_pessoal_conexao
        where id = 1 and motor_hash is not null and motor_hash = encode(sha256(convert_to(p_chave, 'UTF8')), 'hex')) then
    raise exception 'Chave do motor da linha pessoal inválida ou revogada.' using errcode = '28000';
  end if;
end $$;

-- =====================================================================
-- SESSÃO (só o motor, com a chave; nem o administrador lê)
-- =====================================================================
create or replace function public.whatsapp_pessoal_motor_ler(p_chave text, p_chaves text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  select coalesce(jsonb_object_agg(s.chave, s.valor), '{}'::jsonb) into v
    from public.whatsapp_pessoal_sessao s where s.chave = any(p_chaves);
  return v;
end $$;

-- p_itens: { "<chave>": <valor> | null }  (null apaga)
create or replace function public.whatsapp_pessoal_motor_gravar(p_chave text, p_itens jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare x record; n int := 0;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  for x in select key, value from jsonb_each(coalesce(p_itens, '{}'::jsonb)) loop
    if x.value is null or jsonb_typeof(x.value) = 'null' then
      delete from public.whatsapp_pessoal_sessao where chave = x.key;
    else
      insert into public.whatsapp_pessoal_sessao (chave, valor) values (x.key, x.value)
        on conflict (chave) do update set valor = excluded.valor, atualizado_em = now();
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- =====================================================================
-- SINAL DO MOTOR (a cada ~30 s): registra, segura a linha e devolve o que fazer e QUEM ele pode ouvir
-- =====================================================================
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
  -- lista branca: só os números dos grupos marcados para ler. "clientes" o motor não sabe conferir
  -- (não tem o cadastro), então ele manda esses ao banco e o banco decide (whatsapp_pessoal_motor_guardar).
  select coalesce(jsonb_agg(distinct k) filter (where k <> ''), '[]'::jsonb), coalesce(bool_or(cli), false)
    into v_chaves, v_clientes
    from (select public.whatsapp_chave_tel(n.value) as k,
                 coalesce((g.value ->> 'clientes')::boolean, false) as cli
            from jsonb_array_elements(coalesce(c -> 'grupos', '[]'::jsonb)) g
            left join lateral jsonb_array_elements_text(coalesce(g.value -> 'numeros', '[]'::jsonb)) n on true
           where coalesce((g.value ->> 'ler')::boolean, true)) z;
  return jsonb_build_object(
    'vez', v_vez, 'pedido', case when v_vez then v_pedido end,
    'ligado', coalesce((c ->> 'ligado')::boolean, false),
    'responder', coalesce((c ->> 'responder')::boolean, false),
    'transcrever', coalesce((c ->> 'transcrever')::boolean, true),
    'chaves', coalesce(v_chaves, '[]'::jsonb), 'clientes', coalesce(v_clientes, false),
    'clientes_hash', case when coalesce(v_clientes, false) then public.whatsapp_pessoal_clientes_hash() end);
end $$;

-- ---------------------------------------------------------------------
-- Grupo marcado "todos os clientes do sistema": o motor não tem o cadastro, então ele pede a lista das CHAVES de
-- telefone dos clientes e guarda no aparelho. Assim ele continua só mandando ao banco o contato liberado — mensagem
-- de quem está fora da lista nem sai do tablet. A lista vem com um resumo (hash): enquanto ele não muda, o motor
-- não pede de novo. São só chaves de telefone (DDD + 8 dígitos), sem nome, sem e-mail e sem endereço.
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_clientes_chaves() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct k order by k), '{}'::text[]) from (
    select public.whatsapp_chave_tel(t) as k from public.clientes c,
           lateral (values (c.telefone), (c.telefone2), (c.telefone3)) v(t)
     where coalesce(t, '') <> '') z where k <> ''
$$;

create or replace function public.whatsapp_pessoal_clientes_hash() returns text
language sql stable security definer set search_path = public as $$
  select md5(array_to_string(public.whatsapp_pessoal_clientes_chaves(), ','))
$$;

create or replace function public.whatsapp_pessoal_motor_clientes(p_chave text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; v text[];
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  c := public.whatsapp_pessoal_cfg();
  -- sem grupo marcado "clientes", o motor não recebe lista nenhuma
  if not exists (select 1 from jsonb_array_elements(coalesce(c -> 'grupos', '[]'::jsonb)) g
                  where coalesce((g.value ->> 'ler')::boolean, true) and coalesce((g.value ->> 'clientes')::boolean, false)) then
    return jsonb_build_object('chaves', '[]'::jsonb, 'hash', '');
  end if;
  v := public.whatsapp_pessoal_clientes_chaves();
  return jsonb_build_object('chaves', to_jsonb(v), 'hash', md5(array_to_string(v, ',')));
end $$;

-- =====================================================================
-- GUARDAR AS MENSAGENS RECEBIDAS — o banco confere o filtro DE NOVO e decide a resposta
-- p_msgs: [{ msg_id, telefone, nome, de_mim, texto, tipo, em, responde_a }]
-- =====================================================================
create or replace function public.whatsapp_pessoal_motor_guardar(p_chave text, p_id text, p_msgs jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; m jsonb; v_tel text; v_k text; v_em timestamptz; v_g jsonb; v_dec jsonb;
        v_guardadas int := 0; v_fora int := 0; v_resp int := 0; v_id bigint; v_fila bigint;
        v_avisos text[] := '{}';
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
    insert into public.whatsapp_pessoal_mensagens
      (msg_id, telefone, chave_tel, nome, de_mim, texto, tipo, em, responde_a, grupo_nome, cliente_id)
    values (m ->> 'msg_id', regexp_replace(v_tel, '\D', '', 'g'), v_k, left(coalesce(m ->> 'nome', ''), 80),
            coalesce((m ->> 'de_mim')::boolean, false), left(coalesce(m ->> 'texto', ''), 4000),
            coalesce(nullif(m ->> 'tipo', ''), 'texto'), v_em, nullif(m ->> 'responde_a', ''),
            left(coalesce(v_g ->> 'nome', ''), 40), public.whatsapp_cliente_do_tel(v_tel))
    on conflict (msg_id) do nothing
    returning id into v_id;
    if v_id is null then continue; end if;         -- já estava guardada
    v_guardadas := v_guardadas + 1;
    if coalesce((m ->> 'de_mim')::boolean, false) then continue; end if;   -- o que ele mesmo escreveu não vira resposta nem aviso
    -- resposta automática
    v_dec := public.whatsapp_pessoal_decidir(v_tel, v_em, c);
    if coalesce((v_dec ->> 'responder')::boolean, false) then
      insert into public.whatsapp_pessoal_fila (telefone, texto, motivo, msg_recebida, origem, liberar_em)
      values (regexp_replace(v_tel, '\D', '', 'g'), v_dec ->> 'texto',
              left('grupo ' || coalesce(v_dec ->> 'grupo', '') || ' · fora do expediente', 200),
              m ->> 'msg_id', 'auto', now() + make_interval(secs => 15 + floor(random() * 25)::int))
      returning id into v_fila;
      update public.whatsapp_pessoal_mensagens set resposta_fila_id = v_fila where id = v_id;
      -- numa instrução só: ler e depois gravar deixava duas gravações ao mesmo tempo furarem o teto do dia
      update public.whatsapp_pessoal_conexao
         set respostas_dia = case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date
                                  then respostas_dia + 1 else 1 end,
             respostas_data = (now() at time zone 'America/Sao_Paulo')::date, atualizado_em = now()
       where id = 1;
      v_resp := v_resp + 1;
    end if;
    -- aviso ao Danilo (sai pela fila da oficina, que já conhece o número dele e o silêncio da madrugada).
    -- Um aviso por contato a cada 45 minutos: mensagem seguida do mesmo contato não vira aviso novo.
    if coalesce((c ->> 'avisar')::boolean, true) then
      if not exists (select 1 from public.whatsapp_pessoal_mensagens a
                      where a.chave_tel = v_k and a.id <> v_id and a.avisado_em is not null
                        and a.avisado_em > now() - interval '45 minutes') then
        v_avisos := v_avisos || (
          '*' || coalesce(nullif(left(coalesce(m ->> 'nome', ''), 40), ''), '+' || regexp_replace(v_tel, '\D', '', 'g')) || '*'
          || ' (' || coalesce(v_g ->> 'nome', 'contato') || '): ' || left(coalesce(m ->> 'texto', ''), 180)
          || case when coalesce((v_dec ->> 'responder')::boolean, false) then chr(10) || '_O assistente já respondeu._' else '' end);
        update public.whatsapp_pessoal_mensagens set avisado_em = now() where id = v_id;
      end if;
    end if;
  end loop;
  if array_length(v_avisos, 1) > 0 then
    perform public.whatsapp_interno('📱 *Mensagens no seu número*' || chr(10) || array_to_string(v_avisos, chr(10) || chr(10)));
  end if;
  return jsonb_build_object('guardadas', v_guardadas, 'fora', v_fora, 'respostas', v_resp);
end $$;
comment on function public.whatsapp_pessoal_motor_guardar(text, text, jsonb) is 'Guarda as mensagens da linha pessoal (o banco confere o filtro de novo), decide a resposta gravada e avisa o Danilo pela fila da oficina.';

-- =====================================================================
-- FILA: o motor pega a próxima resposta e devolve o resultado
-- =====================================================================
create or replace function public.whatsapp_pessoal_motor_proxima(p_chave text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  if not exists (select 1 from public.whatsapp_pessoal_conexao where id = 1 and dono_id = p_id and dono_ate > now()) then
    raise exception 'O motor não está com a linha pessoal.' using errcode = '55000';
  end if;
  -- "enviando" esquecida (o motor caiu no meio) vira erro: nunca reenvia sozinha
  update public.whatsapp_pessoal_fila set situacao = 'erro', erro = 'o motor parou no meio do envio'
   where situacao = 'enviando' and criado_em < now() - interval '5 minutes';
  if exists (select 1 from public.whatsapp_pessoal_fila where situacao = 'enviando') then
    return jsonb_build_object('tem', false, 'motivo', 'uma resposta já está saindo');
  end if;
  select * into v from public.whatsapp_pessoal_fila
   where situacao = 'pendente' and liberar_em <= now() order by id limit 1 for update skip locked;
  if not found then return jsonb_build_object('tem', false); end if;
  -- o contato pediu PARAR entre a hora da fila e agora
  if exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(v.telefone)) then
    update public.whatsapp_pessoal_fila set situacao = 'cancelada', erro = 'o contato pediu PARAR' where id = v.id;
    return jsonb_build_object('tem', false, 'motivo', 'cancelada: o contato pediu PARAR');
  end if;
  update public.whatsapp_pessoal_fila set situacao = 'enviando', tentativas = tentativas + 1 where id = v.id;
  return jsonb_build_object('tem', true, 'id', v.id, 'telefone', v.telefone, 'texto', v.texto);
end $$;

create or replace function public.whatsapp_pessoal_motor_resultado(
  p_chave text, p_id text, p_fila bigint, p_ok boolean, p_msg_id text default null, p_erro text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  update public.whatsapp_pessoal_fila
     set situacao = case when p_ok then 'enviada' else 'erro' end,
         enviada_em = case when p_ok then now() end,
         msg_id = nullif(p_msg_id, ''), erro = left(coalesce(p_erro, ''), 300)
   where id = p_fila and situacao = 'enviando';
end $$;

-- =====================================================================
-- TELA: resumo, conversas e mensagens de um contato
-- =====================================================================
create or replace function public.whatsapp_pessoal_resumo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg();
  select jsonb_build_object(
    'no_expediente', public.whatsapp_pessoal_no_expediente(c),
    'no_silencio', public.whatsapp_pessoal_no_silencio(c),
    'guardadas', (select count(*) from public.whatsapp_pessoal_mensagens),
    'hoje', (select count(*) from public.whatsapp_pessoal_mensagens
              where em >= ((now() at time zone 'America/Sao_Paulo')::date::timestamp at time zone 'America/Sao_Paulo')),
    'fila', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'telefone', f.telefone, 'situacao', f.situacao,
                                                          'texto', left(f.texto, 120), 'erro', f.erro, 'em', f.criado_em)
                                       order by f.id desc), '[]'::jsonb)
               from (select * from public.whatsapp_pessoal_fila order by id desc limit 10) f),
    'conversas', (select coalesce(jsonb_agg(x order by x.ultima desc), '[]'::jsonb) from (
        select m.chave_tel, max(m.telefone) as telefone, max(m.em) as ultima,
               (array_agg(m.nome order by m.em desc) filter (where m.nome <> ''))[1] as nome,
               (array_agg(m.grupo_nome order by m.em desc) filter (where m.grupo_nome <> ''))[1] as grupo,
               (array_agg(m.texto order by m.em desc))[1] as texto,
               (array_agg(m.de_mim order by m.em desc))[1] as de_mim,
               count(*) as quantas,
               max(m.em) filter (where m.de_mim) as respondida_em
          from public.whatsapp_pessoal_mensagens m
         group by m.chave_tel order by max(m.em) desc limit 30) x),
    'sem_resposta', (select coalesce(jsonb_agg(y order by y.ultima), '[]'::jsonb) from (
        select m.chave_tel, max(m.telefone) as telefone, max(m.em) as ultima,
               (array_agg(m.nome order by m.em desc) filter (where m.nome <> ''))[1] as nome
          from public.whatsapp_pessoal_mensagens m
         where m.em > now() - interval '3 days'
         group by m.chave_tel
        having max(m.em) filter (where not m.de_mim) > coalesce(max(m.em) filter (where m.de_mim), '-infinity'::timestamptz)
           and max(m.em) filter (where not m.de_mim) < now() - make_interval(hours => coalesce((c ->> 'sem_resposta_h')::int, 2))
         limit 20) y)
  ) into v;
  return v;
end $$;

create or replace function public.whatsapp_pessoal_mensagens_de(p_tel text, p_limite int default 40) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x order by x.em), '[]'::jsonb) into v from (
    select m.id, m.texto, m.tipo, m.de_mim, m.em, m.nome, m.grupo_nome, m.resposta_fila_id
      from public.whatsapp_pessoal_mensagens m
     where m.chave_tel = public.whatsapp_chave_tel(p_tel)
     order by m.em desc limit least(greatest(coalesce(p_limite, 40), 1), 200)) x;
  return v;
end $$;

-- =====================================================================
-- LIMPEZA (30 dias) E VIGIA (motor parado e mensagem sem resposta)
-- =====================================================================
create or replace function public.whatsapp_pessoal_limpar() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.whatsapp_pessoal_mensagens where em < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from public.whatsapp_pessoal_fila where criado_em < now() - interval '30 days';
  return n;
end $$;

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
            || ' de trabalho sem resposta há mais de ' || v_h || ' h. A lista está em Sistema › WhatsApp › Meu número.';
    perform public.whatsapp_interno(v_texto);
    v_alertas := v_alertas || jsonb_build_object('sem_resposta_em', now());
  end if;
  update public.whatsapp_pessoal_conexao set vigiado_em = now(), alertas = v_alertas where id = 1;
  return jsonb_build_object('ligado', true, 'sem_resposta', v_sem, 'alertas', v_alertas);
end $$;

-- Quem pode chamar o quê
-- As funções INTERNAS ficam fechadas: são security definer e leem a tabela config e o cadastro de clientes por dentro,
-- então deixá-las no padrão do Postgres (aberto a todos) entregaria a lista de contatos do Danilo e permitiria
-- descobrir, telefone por telefone, quem é cliente da oficina — com a chave publicável, que é pública.
revoke all on function public.whatsapp_pessoal_cfg(), public.whatsapp_pessoal_num(jsonb, int, int, int),
  public.whatsapp_pessoal_bool(jsonb, boolean), public.whatsapp_pessoal_min(text, int),
  public.whatsapp_pessoal_no_expediente(jsonb), public.whatsapp_pessoal_no_silencio(jsonb),
  public.whatsapp_pessoal_excluido(text), public.whatsapp_pessoal_grupo(text, jsonb),
  public.whatsapp_pessoal_pode_ler(text, jsonb), public.whatsapp_pessoal_decidir(text, timestamptz, jsonb),
  public.whatsapp_pessoal_conferir(text)
  from public, anon, authenticated;
revoke all on function public.whatsapp_pessoal_nova_chave(), public.whatsapp_pessoal_revogar(),
  public.whatsapp_pessoal_pedir(text), public.whatsapp_pessoal_resumo(), public.whatsapp_pessoal_mensagens_de(text, int)
  from public, anon;
grant execute on function public.whatsapp_pessoal_nova_chave(), public.whatsapp_pessoal_revogar(),
  public.whatsapp_pessoal_pedir(text), public.whatsapp_pessoal_resumo(), public.whatsapp_pessoal_mensagens_de(text, int)
  to authenticated;
-- o motor entra com a chave publicável (anon) + a chave do motor, conferida dentro de cada função
grant execute on function public.whatsapp_pessoal_motor_pulso(text, text, jsonb, text, text, text, text),
  public.whatsapp_pessoal_motor_ler(text, text[]), public.whatsapp_pessoal_motor_gravar(text, jsonb),
  public.whatsapp_pessoal_motor_guardar(text, text, jsonb), public.whatsapp_pessoal_motor_proxima(text, text),
  public.whatsapp_pessoal_motor_resultado(text, text, bigint, boolean, text, text),
  public.whatsapp_pessoal_motor_clientes(text) to anon, authenticated;
revoke all on function public.whatsapp_pessoal_clientes_chaves(), public.whatsapp_pessoal_clientes_hash() from public, anon, authenticated;
revoke all on function public.whatsapp_pessoal_limpar(), public.whatsapp_pessoal_vigiar() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Agendamentos: limpeza diária e vigia de 10 em 10 minutos
-- ---------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('dtcar-pessoal-limpar') where exists (select 1 from cron.job where jobname = 'dtcar-pessoal-limpar');
    perform cron.schedule('dtcar-pessoal-limpar', '20 6 * * *', 'select public.whatsapp_pessoal_limpar()');
    perform cron.unschedule('dtcar-pessoal-vigia') where exists (select 1 from cron.job where jobname = 'dtcar-pessoal-vigia');
    perform cron.schedule('dtcar-pessoal-vigia', '*/10 * * * *', 'select public.whatsapp_pessoal_vigiar()');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Espelho do sistema antigo: estas tabelas são PRESERVADAS (não existem no OS Oficina e não são dado da oficina).
-- Não entram em espelho_legado_zerar(), no backup, no banco do PC nem na restauração — como as outras do WhatsApp.
-- ---------------------------------------------------------------------
