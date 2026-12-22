-- =====================================================================
-- DTCar Gestão — v97 (22/12/2026): MODO AUSENTE da linha pessoal do WhatsApp.
--
-- Pedido do Danilo: ligar/desligar falando com o Jarvis, com hora para acabar, e quem escrever nesse período recebe
-- "não estou disponível". Reaproveita TUDO que já existe (v72-v74): o filtro de contatos liberados, o motor do tablet,
-- a fila de respostas, a trava de uma resposta por pessoa, "PARAR", idade máxima da mensagem e teto por dia.
-- Só acrescenta: cfg.zapPessoal.ausente = { ate, texto, desde } e um desvio na decisão da resposta.
--
--  - Durante o período, TODA conversa individual recebe UMA resposta por período ligado (o texto que o Danilo ditou),
--    mesmo dentro do expediente/silêncio e sem "responder" ligado. EXCEÇÃO: quem ele marcou "nunca responde"
--    (tabela whatsapp_pessoal_contatos, resposta='nunca': família e quem ele disser, por voz) e grupo marcado para não ler.
--  - Só conversa individual: grupo, status, número da oficina e da própria linha seguem de fora.
--  - O motor do tablet (1.7) passa a deixar sair as mensagens de contatos fora da lista branca SÓ enquanto o modo está ligado.
--  - Se o Danilo já falou com a pessoa depois que o modo ligou, o robô não entra na frente.
--  - Acaba sozinho na hora (ate); o Jarvis também desliga a pedido.
-- Funções de ligar/desligar: só administrador. Desfazer: ausente_desligar() ou apagar a chave 'ausente' do config.
-- Idempotente. Precisa do v72–v74.
-- =====================================================================

create or replace function public.whatsapp_pessoal_ausente_ativo(p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); a jsonb := c -> 'ausente'; v_ate timestamptz;
begin
  if a is null or jsonb_typeof(a) <> 'object' then return null; end if;
  begin v_ate := (a ->> 'ate')::timestamptz; exception when others then return null; end;
  if v_ate is null or v_ate <= now() then return null; end if;
  if nullif(btrim(coalesce(a ->> 'texto', '')), '') is null then return null; end if;
  return a;
end $$;
revoke all on function public.whatsapp_pessoal_ausente_ativo(jsonb) from public, anon, authenticated;


-- Contato "nunca responde" (marcado pelo Danilo): fora do modo ausente, dentro dele e sempre
create or replace function public.whatsapp_pessoal_contato_nunca(p_tel text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.whatsapp_pessoal_contatos ct
                  where ct.chave = public.whatsapp_chave_tel(p_tel) and ct.resposta = 'nunca')
$$;
revoke all on function public.whatsapp_pessoal_contato_nunca(text) from public, anon, authenticated;

-- Durante o modo ausente, quem não está em nenhum grupo cai num grupo "Ausente" (lê, não responde por regra de grupo);
-- o desvio da decisão abaixo é que manda a resposta (e "nunca responde" é barrado lá). Número do sistema fica de fora.
create or replace function public.whatsapp_pessoal_grupo(p_tel text, p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); v jsonb; k text;
begin
  v := public.whatsapp_pessoal_grupo(p_tel, c, null::boolean);
  if v is not null then return v; end if;
  k := public.whatsapp_chave_tel(p_tel);
  if coalesce(k, '') = '' or public.whatsapp_pessoal_ausente_ativo(c) is null then return null; end if;
  -- "sem grupo de propósito" (grupo_id '-') fica de fora; "nunca responde" ENTRA (guarda, para o resumo mostrar que não foi respondido)
  if exists (select 1 from public.whatsapp_pessoal_contatos ct where ct.chave = k and ct.grupo_id = '-') then return null; end if;
  if public.whatsapp_pessoal_excluido(p_tel) then return null; end if;
  return jsonb_build_object('id', 'ausente', 'nome', 'Ausente', 'ler', true, 'responder', false, 'clientes', false, 'numeros', '[]'::jsonb);
end $$;

create or replace function public.whatsapp_pessoal_decidir(p_tel text, p_em timestamptz, p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); g jsonb; v_espera int; v_texto text;
        v_hoje int; v_ultima timestamptz; v_dele timestamptz;
        v_aus jsonb := public.whatsapp_pessoal_ausente_ativo(coalesce(p_cfg, public.whatsapp_pessoal_cfg()));
        v_desde timestamptz;
begin
  if not coalesce((c ->> 'ligado')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'robô desligado'); end if;
  if v_aus is null and not coalesce((c ->> 'responder')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'resposta automática desligada'); end if;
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
  if v_aus is not null and public.whatsapp_pessoal_contato_nunca(p_tel) then
    return jsonb_build_object('responder', false, 'motivo', 'contato marcado para nunca responder');
  end if;
  if v_aus is null then
    if not coalesce((g ->> 'responder')::boolean, false) then
      return jsonb_build_object('responder', false, 'motivo', 'o grupo "' || coalesce(g ->> 'nome', '') || '" não é respondido');
    end if;
    if public.whatsapp_pessoal_no_silencio(c) then return jsonb_build_object('responder', false, 'motivo', 'silêncio da madrugada'); end if;
    if coalesce((c ->> 'so_fora_horario')::boolean, true) and public.whatsapp_pessoal_no_expediente(c) then
      return jsonb_build_object('responder', false, 'motivo', 'dentro do expediente');
    end if;
  end if;
  if p_em is not null and p_em < now() - make_interval(mins => coalesce((c ->> 'idade_max_min')::int, 30)) then
    return jsonb_build_object('responder', false, 'motivo', 'mensagem antiga');
  end if;
  v_espera := coalesce((c ->> 'espera_resposta_h')::int, 12);
  -- modo ausente: a janela de "já respondeu" é o PERÍODO ligado (uma resposta por pessoa por período)
  v_desde := case when v_aus is not null then coalesce((v_aus ->> 'desde')::timestamptz, now() - interval '48 hours')
                  else now() - make_interval(hours => v_espera) end;
  select max(f.criado_em) into v_ultima from public.whatsapp_pessoal_fila f
   where public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel)
     and f.origem in ('auto', 'ligacao') and f.situacao in ('pendente', 'enviando', 'enviada', 'erro');
  if v_ultima is not null and v_ultima > v_desde then
    return jsonb_build_object('responder', false, 'motivo', 'já respondeu a esse contato há pouco');
  end if;
  select max(m.em) into v_dele from public.whatsapp_pessoal_mensagens m
   where m.chave_tel = public.whatsapp_chave_tel(p_tel) and m.de_mim;
  if v_dele is not null and v_dele > v_desde then
    return jsonb_build_object('responder', false, 'motivo', 'o Danilo já respondeu esse contato');
  end if;
  select case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date then respostas_dia else 0 end
    into v_hoje from public.whatsapp_pessoal_conexao where id = 1;
  if coalesce(v_hoje, 0) >= coalesce((c ->> 'por_dia')::int, 40) then
    return jsonb_build_object('responder', false, 'motivo', 'teto de respostas do dia');
  end if;
  if v_aus is not null then
    return jsonb_build_object('responder', true, 'motivo', '', 'grupo', coalesce(g ->> 'nome', '') || ' · ausente', 'texto', left(btrim(v_aus ->> 'texto'), 600));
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

-- Situação do modo (o Jarvis lê): ativo?, até quando, texto, quantas respostas já saíram
create or replace function public.whatsapp_pessoal_ausente_ver() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb; a jsonb; v_desde timestamptz;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  c := public.whatsapp_pessoal_cfg(); a := public.whatsapp_pessoal_ausente_ativo(c);
  if a is null then return jsonb_build_object('ativo', false); end if;
  v_desde := coalesce((a ->> 'desde')::timestamptz, now());
  return jsonb_build_object('ativo', true, 'ate', a ->> 'ate', 'desde', a ->> 'desde', 'texto', a ->> 'texto',
    'respondidas', (select count(*) from public.whatsapp_pessoal_fila f where f.origem = 'auto' and f.criado_em >= v_desde and f.motivo like '%ausente%'),
    'excecoes', (select count(*) from public.whatsapp_pessoal_contatos ct where ct.resposta = 'nunca'));
end $$;

create or replace function public.whatsapp_pessoal_ausente_ligar(p_ate timestamptz, p_texto text, p_sem_excecoes boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_txt text := btrim(coalesce(p_texto, '')); v_agora timestamptz := now();
begin
  if not public.e_admin() then raise exception 'Só o administrador liga o modo ausente.' using errcode = '42501'; end if;
  if length(v_txt) = 0 then raise exception 'Escreva o texto da resposta.' using errcode = '22023'; end if;
  if length(v_txt) > 600 then raise exception 'O texto passa de 600 letras.' using errcode = '22023'; end if;
  if p_ate is null or p_ate <= v_agora + interval '5 minutes' then raise exception 'O horário para acabar precisa ser daqui a pelo menos 5 minutos.' using errcode = '22023'; end if;
  if p_ate > v_agora + interval '48 hours' then raise exception 'O modo ausente dura no máximo 48 horas.' using errcode = '22023'; end if;
  -- a primeira vez não liga sem a lista de exceções (família): ou há alguém marcado, ou o Danilo disse que não há
  if not coalesce(p_sem_excecoes, false) and not exists (select 1 from public.whatsapp_pessoal_contatos where resposta = 'nunca') then
    raise exception 'Nenhuma exceção cadastrada (família e quem não deve receber). Diga quem são, ou confirme que não há.' using errcode = '22023';
  end if;
  perform public.whatsapp_pessoal_ausente_fechar('desligado');   -- se já havia um período aberto, fecha (e resume) antes
  update public.config
     set dados = jsonb_set(coalesce(dados, '{}'::jsonb), '{zapPessoal}',
           coalesce(dados -> 'zapPessoal', '{}'::jsonb)
           || jsonb_build_object('ausente', jsonb_build_object('ate', p_ate, 'texto', v_txt, 'desde', v_agora)), true)
   where id = 1;
  return jsonb_build_object('ativo', true, 'ate', p_ate, 'desde', v_agora);
end $$;

create or replace function public.whatsapp_pessoal_ausente_desligar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador desliga o modo ausente.' using errcode = '42501'; end if;
  v := public.whatsapp_pessoal_ausente_fechar('desligado');
  return jsonb_build_object('ativo', false, 'resumo', v);
end $$;

-- Exceção do modo ausente (família e quem ele disser): marca "nunca responde". Só administrador.
-- p_remover = true devolve ao padrão (não apaga linha que veio da agenda nem mexe em grupo escolhido).
create or replace function public.whatsapp_pessoal_ausente_excecao(p_telefone text, p_nome text, p_remover boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_k text := public.whatsapp_chave_tel(p_telefone); v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
begin
  if not public.e_admin() then raise exception 'Só o administrador muda as exceções.' using errcode = '42501'; end if;
  if coalesce(v_k, '') = '' or length(v_tel) < 10 then raise exception 'Número inválido.' using errcode = '22023'; end if;
  if coalesce(p_remover, false) then
    update public.whatsapp_pessoal_contatos set resposta = 'padrao', atualizado_em = now() where chave = v_k;
    delete from public.whatsapp_pessoal_contatos where chave = v_k and not da_agenda and grupo_id is null and resposta = 'padrao';
    return jsonb_build_object('excecao', false);
  end if;
  insert into public.whatsapp_pessoal_contatos (chave, telefone, nome, resposta)
  values (v_k, v_tel, left(btrim(coalesce(p_nome, '')), 80), 'nunca')
  on conflict (chave) do update set resposta = 'nunca', atualizado_em = now(),
    nome = case when public.whatsapp_pessoal_contatos.nome = '' then excluded.nome else public.whatsapp_pessoal_contatos.nome end;
  return jsonb_build_object('excecao', true);
end $$;

-- Quem está na lista de "nunca responde" (nome e final do número; o telefone inteiro não sai daqui)
create or replace function public.whatsapp_pessoal_ausente_excecoes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('nome', nullif(ct.nome, ''), 'final', right(ct.telefone, 4)) order by ct.nome)
                     from public.whatsapp_pessoal_contatos ct where ct.resposta = 'nunca'), '[]'::jsonb);
end $$;

-- Procura contato por NOME (agenda sincronizada, exceções já feitas, quem já escreveu): o Jarvis confirma antes de marcar
create or replace function public.whatsapp_pessoal_contato_buscar(p_nome text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_n text := btrim(coalesce(p_nome, ''));
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  if length(v_n) < 2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x) from (
    select distinct on (t.chave) t.nome, t.telefone, t.chave from (
      select ct.chave, ct.nome, ct.telefone from public.whatsapp_pessoal_contatos ct where ct.nome ilike '%' || v_n || '%'
      union all
      select m.chave_tel, m.nome, m.telefone from public.whatsapp_pessoal_mensagens m
       where m.nome ilike '%' || v_n || '%' and not m.de_mim and m.telefone <> ''
    ) t order by t.chave, t.nome desc limit 8) x), '[]'::jsonb);
end $$;

-- O sinal do motor (v76) + o modo ausente: o tablet só deixa sair mensagem de contato fora da lista branca
-- enquanto 'ausente' for verdadeiro, e nunca a de quem está "sem grupo de propósito" ('ausente_nunca').
create or replace function public.whatsapp_pessoal_motor_pulso(
  p_chave text, p_id text, p_info jsonb default '{}'::jsonb, p_situacao text default null,
  p_numero text default null, p_qr text default null, p_detalhe text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; v_pedido text; v_vez boolean; v_chaves jsonb; v_clientes boolean; v_aus boolean; v_nunca jsonb;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  c := public.whatsapp_pessoal_cfg();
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
  v_aus := public.whatsapp_pessoal_ausente_ativo(c) is not null;
  v_nunca := case when v_aus then coalesce((select jsonb_agg(ct.chave) from public.whatsapp_pessoal_contatos ct
                                             where ct.grupo_id = '-'), '[]'::jsonb) else '[]'::jsonb end;
  return jsonb_build_object(
    'vez', v_vez, 'pedido', case when v_vez then v_pedido end,
    'ligado', coalesce((c ->> 'ligado')::boolean, false),
    'responder', coalesce((c ->> 'responder')::boolean, false),
    'transcrever', coalesce((c ->> 'transcrever')::boolean, true),
    'contatos', public.whatsapp_pessoal_bool(c -> 'sincronizar_contatos', false),
    'chaves', coalesce(v_chaves, '[]'::jsonb), 'clientes', coalesce(v_clientes, false),
    'clientes_hash', case when coalesce(v_clientes, false) then public.whatsapp_pessoal_clientes_hash() end,
    'ausente', v_aus, 'ausente_nunca', v_nunca);
end $$;


-- ---------------------------------------------------------------------
-- RESUMO do período: quando o horário vence ou ele desliga, quem escreveu e o que queria (urgente primeiro),
-- incluindo quem ficou de fora da resposta automática (marcado "não respondido"). Um só por período, guardado
-- (nada se perde se o PC estiver desligado), avisado no WhatsApp dele (sem o corte de fim de semana; só o silêncio da madrugada
-- segura) e anunciado pelo Jarvis assim que ele puder falar (resumos_novos / resumo_visto).
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_pessoal_ausente_resumos (
  id bigserial primary key,
  desde timestamptz not null unique,
  ate timestamptz not null,
  fim text not null default 'tempo' check (fim in ('tempo', 'desligado')),
  conteudo jsonb not null default '[]'::jsonb,
  texto text not null default '',
  criado_em timestamptz not null default now(),
  entregue_ao_jarvis_em timestamptz
);
alter table public.whatsapp_pessoal_ausente_resumos enable row level security;
revoke all on public.whatsapp_pessoal_ausente_resumos from public, anon, authenticated;
revoke all on sequence public.whatsapp_pessoal_ausente_resumos_id_seq from public, anon, authenticated;

create or replace function public.whatsapp_pessoal_ausente_urgente(p_texto text) returns boolean
language sql immutable as $$
  select coalesce(p_texto, '') ~* '(urgen|emerg|socorro|acident|hospital|ajuda|pane|guincho|quebr|parou|não liga|nao liga|me liga|ligue|ligar agora|importante|pelo amor|preciso agora)'
$$;

create or replace function public.whatsapp_pessoal_ausente_montar(p_desde timestamptz, p_ate timestamptz, p_fim text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_lista jsonb; v_txt text := ''; r record; v_cab text;
begin
  select coalesce(jsonb_agg(x order by (x ->> 'urgente')::boolean desc, x ->> 'ultima' desc), '[]'::jsonb) into v_lista from (
    select jsonb_build_object(
      'nome', coalesce(nullif(max(m.nome), ''), '+' || right(max(m.telefone), 4)),
      'final', right(max(m.telefone), 4),
      'qtd', count(*),
      'urgente', bool_or(public.whatsapp_pessoal_ausente_urgente(m.texto) or m.tipo like 'ligacao%'),
      'ligou', bool_or(m.tipo like 'ligacao%'),
      'excecao', public.whatsapp_pessoal_contato_nunca(max(m.telefone)),
      'respondido', exists (select 1 from public.whatsapp_pessoal_fila f where public.whatsapp_chave_tel(f.telefone) = m.chave_tel
                             and f.origem = 'auto' and f.criado_em >= p_desde and f.situacao = 'enviada'),
      'voce_respondeu', exists (select 1 from public.whatsapp_pessoal_mensagens d where d.chave_tel = m.chave_tel and d.de_mim and d.em >= p_desde),
      'ultima', max(m.em),
      'trechos', (select coalesce(jsonb_agg(left(t.texto, 160)), '[]'::jsonb) from (
                    select y.texto from public.whatsapp_pessoal_mensagens y
                     where y.chave_tel = m.chave_tel and not y.de_mim and y.em >= p_desde and y.em <= p_ate and y.tipo not in ('reacao')
                     order by y.em desc limit 2) t)) as x
      from public.whatsapp_pessoal_mensagens m
     where not m.de_mim and m.em >= p_desde and m.em <= p_ate and m.tipo not in ('reacao')
     group by m.chave_tel) z;
  v_cab := case when p_fim = 'desligado' then '📵 *Modo ausente desligado*' else '📵 *Modo ausente terminou*' end;
  if jsonb_array_length(v_lista) = 0 then
    v_txt := v_cab || chr(10) || 'Ninguém escreveu no seu número nesse período.';
  else
    v_txt := v_cab || chr(10) || 'Quem escreveu enquanto você estava ausente (urgente primeiro):';
    for r in select e.value as x from jsonb_array_elements(v_lista) e loop
      v_txt := v_txt || chr(10) || chr(10)
        || case when (r.x ->> 'urgente')::boolean then '🔴 ' else '• ' end
        || '*' || (r.x ->> 'nome') || '*' || ' (' || (r.x ->> 'qtd') || ' msg)'
        || case when (r.x ->> 'voce_respondeu')::boolean then ' — você já respondeu'
                when (r.x ->> 'respondido')::boolean then ' — assistente respondeu'
                when (r.x ->> 'excecao')::boolean then ' — NÃO respondido (exceção)'
                else ' — NÃO respondido' end
        || case when (r.x ->> 'ligou')::boolean then chr(10) || '📞 ligou' else '' end
        || coalesce((select string_agg(chr(10) || '“' || t.value || '”', '') from jsonb_array_elements_text(r.x -> 'trechos') t), '');
    end loop;
  end if;
  return jsonb_build_object('contatos', v_lista, 'texto', left(v_txt, 3800));
end $$;
revoke all on function public.whatsapp_pessoal_ausente_montar(timestamptz, timestamptz, text),
  public.whatsapp_pessoal_ausente_urgente(text) from public, anon, authenticated;


-- Aviso do resumo: entra na fila do número da oficina SEM o corte de fim de semana e SEM esperar o expediente
-- (o resumo não pode ficar preso). Só o silêncio da madrugada da fila segura (22h–7h), como todo aviso interno.
create or replace function public.whatsapp_pessoal_ausente_aviso(p_texto text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_tel text; v_id bigint;
begin
  select alerta_telefone into v_tel from public.whatsapp_conexao where id = 1;
  if coalesce(v_tel, '') = '' then return null; end if;
  insert into public.whatsapp_fila (telefone, texto, cliente_nome, origem, pedido_por, interno, fora_horario, liberar_em, status)
  values (v_tel, left(btrim(p_texto), 2000), 'Danilo (aviso do sistema)', 'sistema', 'resumo do modo ausente', true, true, null, 'pendente')
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.whatsapp_pessoal_ausente_aviso(text) from public, anon, authenticated;

-- Fecha o período: monta e guarda o resumo (um só por período), manda o aviso e tira o modo da configuração
create or replace function public.whatsapp_pessoal_ausente_fechar(p_fim text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a jsonb; v_desde timestamptz; v_ate timestamptz; v_m jsonb; v_id bigint;
begin
  select dados -> 'zapPessoal' -> 'ausente' into a from public.config where id = 1 for update;
  if a is null or jsonb_typeof(a) <> 'object' then return null; end if;
  v_desde := coalesce((a ->> 'desde')::timestamptz, now() - interval '1 hour');
  v_ate := least(coalesce((a ->> 'ate')::timestamptz, now()), now());
  v_m := public.whatsapp_pessoal_ausente_montar(v_desde, v_ate, p_fim);
  insert into public.whatsapp_pessoal_ausente_resumos (desde, ate, fim, conteudo, texto)
  values (v_desde, v_ate, case when p_fim = 'desligado' then 'desligado' else 'tempo' end, v_m -> 'contatos', v_m ->> 'texto')
  on conflict (desde) do nothing returning id into v_id;
  update public.config set dados = dados #- '{zapPessoal,ausente}' where id = 1;
  if v_id is not null then perform public.whatsapp_pessoal_ausente_aviso(v_m ->> 'texto'); end if;
  return jsonb_build_object('id', v_id, 'texto', v_m ->> 'texto', 'contatos', v_m -> 'contatos');
end $$;
revoke all on function public.whatsapp_pessoal_ausente_fechar(text) from public, anon, authenticated;

-- A cada minuto: o horário venceu? fecha e avisa (funciona com o PC desligado: só depende do banco e do tablet)
create or replace function public.whatsapp_pessoal_ausente_vigiar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a jsonb;
begin
  select dados -> 'zapPessoal' -> 'ausente' into a from public.config where id = 1;
  if a is null or jsonb_typeof(a) <> 'object' then return jsonb_build_object('fechou', false); end if;
  begin
    if (a ->> 'ate')::timestamptz > now() then return jsonb_build_object('fechou', false); end if;
  exception when others then null;   -- data estragada: fecha mesmo assim
  end;
  return jsonb_build_object('fechou', true, 'resumo', public.whatsapp_pessoal_ausente_fechar('tempo') is not null);
end $$;
revoke all on function public.whatsapp_pessoal_ausente_vigiar() from public, anon, authenticated;

-- O Jarvis lê o resumo mais recente (ou o que está por vir) a pedido
create or replace function public.whatsapp_pessoal_ausente_resumo_ver() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  select * into r from public.whatsapp_pessoal_ausente_resumos order by id desc limit 1;
  if not found then return jsonb_build_object('tem', false); end if;
  return jsonb_build_object('tem', true, 'id', r.id, 'desde', r.desde, 'ate', r.ate, 'fim', r.fim, 'texto', r.texto, 'contatos', r.conteudo,
                            'ja_visto', r.entregue_ao_jarvis_em is not null);
end $$;


-- O Jarvis (PC e celular) busca o que ainda não anunciou, sem marcar; depois de falar, marca como visto
create or replace function public.whatsapp_pessoal_ausente_resumos_novos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'desde', r.desde, 'ate', r.ate, 'fim', r.fim, 'texto', r.texto) order by r.id)
                     from public.whatsapp_pessoal_ausente_resumos r where r.entregue_ao_jarvis_em is null), '[]'::jsonb);
end $$;
create or replace function public.whatsapp_pessoal_ausente_resumo_visto(p_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  update public.whatsapp_pessoal_ausente_resumos set entregue_ao_jarvis_em = coalesce(entregue_ao_jarvis_em, now()) where id = p_id;
  return found;
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('dtcar-pessoal-ausente-fim', '* * * * *', 'select public.whatsapp_pessoal_ausente_vigiar()');
  end if;
end $$;

create or replace function public.whatsapp_pessoal_tem_ausente() returns boolean
language sql immutable as $$ select true $$;

revoke all on function public.whatsapp_pessoal_ausente_ver(), public.whatsapp_pessoal_ausente_ligar(timestamptz, text, boolean),
  public.whatsapp_pessoal_ausente_desligar(), public.whatsapp_pessoal_ausente_excecao(text, text, boolean),
  public.whatsapp_pessoal_ausente_excecoes(), public.whatsapp_pessoal_contato_buscar(text), public.whatsapp_pessoal_ausente_resumo_ver(), public.whatsapp_pessoal_ausente_resumos_novos(), public.whatsapp_pessoal_ausente_resumo_visto(bigint) from public, anon;
grant execute on function public.whatsapp_pessoal_ausente_ver(), public.whatsapp_pessoal_ausente_ligar(timestamptz, text, boolean),
  public.whatsapp_pessoal_ausente_desligar(), public.whatsapp_pessoal_ausente_excecao(text, text, boolean),
  public.whatsapp_pessoal_ausente_excecoes(), public.whatsapp_pessoal_contato_buscar(text), public.whatsapp_pessoal_ausente_resumo_ver(), public.whatsapp_pessoal_ausente_resumos_novos(), public.whatsapp_pessoal_ausente_resumo_visto(bigint),
  public.whatsapp_pessoal_tem_ausente() to authenticated;
