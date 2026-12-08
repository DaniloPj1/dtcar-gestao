-- =====================================================================
-- v77 — CENTRAL DO NÚMERO: responder pelo sistema (pedido do Danilo em 08/12/2026)
--
-- "Quero as conversas reais e também poder conversar por ele." A aba Conversas da Central mostra o que o robô já
-- guarda do número pessoal (whatsapp_pessoal_mensagens) e deixa o Danilo ESCREVER: o texto entra na fila que o motor
-- do tablet já esvazia (whatsapp_pessoal_fila, origem 'danilo' — já permitida desde o v72) e sai pelo número dele.
--
-- • Só administrador. Só texto. Nada de PDF por esta linha.
-- • Duplo clique/reenvio: o mesmo texto para o mesmo número em até 20 s devolve a mesma mensagem, não cria outra.
-- • Quem pediu PARAR continua bloqueado: o motor cancela na hora do envio (whatsapp_pessoal_motor_proxima) e a
--   Central mostra "Cancelada".
-- • Não conta no teto de respostas automáticas do dia (isso é só do robô).
-- • A mensagem enviada volta do WhatsApp como "de mim" e aparece na conversa; com isso o robô para de responder
--   aquele contato por sozinho (regra "o Danilo já respondeu", v72).
--
-- • O que ele escreveu e o robô não mandou em 10 minutos expira (cancelada) em vez de sair horas depois.
-- • Freio: no máximo 20 na fila e 60 por hora. Nunca para o número da oficina, dos avisos ou da própria linha.
--
-- Seguro rodar mais de uma vez. Não mexe em nenhum dado existente.
-- =====================================================================

create or replace function public.whatsapp_pessoal_tem_enviar() returns boolean
language sql immutable as $$ select true $$;
grant execute on function public.whatsapp_pessoal_tem_enviar() to anon, authenticated;

create or replace function public.whatsapp_pessoal_enviar(p_telefone text, p_texto text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_txt text := btrim(coalesce(p_texto, ''));
  v_id bigint;
begin
  if not public.e_admin() then raise exception 'Só o administrador responde pelo número pessoal.' using errcode = '42501'; end if;
  if length(v_txt) = 0 then raise exception 'Escreva a mensagem.' using errcode = '22023'; end if;
  if length(v_txt) > 1200 then raise exception 'A mensagem passa de 1200 letras.' using errcode = '22023'; end if;
  if length(v_tel) < 10 or length(public.whatsapp_chave_tel(v_tel)) < 10 then
    raise exception 'Número inválido.' using errcode = '22023'; end if;
  if length(v_tel) in (10, 11) then v_tel := '55' || v_tel; end if;
  if length(v_tel) not between 12 and 13 then raise exception 'Número inválido.' using errcode = '22023'; end if;
  -- o número da oficina, o dos avisos e a própria linha pessoal nunca recebem (evita laço robô com robô)
  if public.whatsapp_pessoal_excluido(v_tel) then raise exception 'Esse número é do próprio sistema.' using errcode = '22023'; end if;
  -- trava por número: dois cliques ao mesmo tempo não criam duas mensagens
  perform pg_advisory_xact_lock(hashtext('wp_enviar:' || public.whatsapp_chave_tel(v_tel)));
  select f.id into v_id from public.whatsapp_pessoal_fila f
   where f.origem = 'danilo' and public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(v_tel)
     and f.texto = v_txt and f.criado_em > now() - interval '20 seconds'
     and f.situacao in ('pendente', 'enviando', 'enviada')
   order by f.id desc limit 1;
  if v_id is not null then return jsonb_build_object('id', v_id, 'repetida', true); end if;
  -- freio: o número pessoal é o dele, e rajada de texto é o que faz o WhatsApp bloquear
  if (select count(*) from public.whatsapp_pessoal_fila where origem = 'danilo' and situacao in ('pendente', 'enviando')) >= 20
     or (select count(*) from public.whatsapp_pessoal_fila where origem = 'danilo' and criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Muitas mensagens em pouco tempo. Espere o robô enviar as que estão na fila.' using errcode = '22023'; end if;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, motivo)
  values (v_tel, v_txt, 'danilo', 'Escrita por você na Central')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'repetida', false);
end $$;
revoke all on function public.whatsapp_pessoal_enviar(text, text) from public, anon;
grant execute on function public.whatsapp_pessoal_enviar(text, text) to authenticated;

-- Situação do que o Danilo escreveu para um contato (a Central mostra "Na fila / Enviada / Erro" embaixo da bolha).
create or replace function public.whatsapp_pessoal_fila_de(p_tel text, p_limite int default 20) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x order by x.id), '[]'::jsonb) into v from (
    select f.id, f.texto, f.situacao, f.erro, f.criado_em as em, f.enviada_em
      from public.whatsapp_pessoal_fila f
     where f.origem = 'danilo' and public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel)
       and (f.criado_em > now() - interval '2 days' or f.situacao in ('pendente', 'enviando'))
     order by f.id desc limit least(greatest(coalesce(p_limite, 20), 1), 50)) x;
  return v;
end $$;
revoke all on function public.whatsapp_pessoal_fila_de(text, int) from public, anon;
grant execute on function public.whatsapp_pessoal_fila_de(text, int) to authenticated;

-- A fila do Danilo expira em 10 minutos (o que não saiu não sai tarde demais). Mesma função do v74 com uma linha a mais.
create or replace function public.whatsapp_pessoal_motor_proxima(p_chave text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record; v_lig_em timestamptz;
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
  select * into v from public.whatsapp_pessoal_fila
   where situacao = 'pendente' and liberar_em <= now() order by id limit 1 for update skip locked;
  if not found then return jsonb_build_object('tem', false); end if;
  -- o contato pediu PARAR entre a hora da fila e agora
  if exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(v.telefone)) then
    update public.whatsapp_pessoal_fila set situacao = 'cancelada', erro = 'o contato pediu PARAR' where id = v.id;
    return jsonb_build_object('tem', false, 'motivo', 'cancelada: o contato pediu PARAR');
  end if;
  -- resposta de ligação: se o Danilo falou com a pessoa DEPOIS da chamada (mensagem ou reação dele), o robô não se mete
  if v.origem = 'ligacao' then
    select m.em into v_lig_em from public.whatsapp_pessoal_mensagens m where m.msg_id = v.msg_recebida;
    -- o `em` da chamada vem do relógio do TABLET; o criado_em é do banco. Vale o MENOR dos dois: com o relógio do
    -- tablet adiantado, a mensagem que o Danilo mandou depois da chamada ainda conta (errar para o lado de calar).
    if exists (select 1 from public.whatsapp_pessoal_mensagens m
                where m.chave_tel = public.whatsapp_chave_tel(v.telefone) and m.de_mim
                  and m.em >= least(coalesce(v_lig_em, v.criado_em), v.criado_em)) then
      update public.whatsapp_pessoal_fila set situacao = 'cancelada', erro = 'o Danilo falou com a pessoa' where id = v.id;
      -- a resposta não saiu: devolve a vaga no teto do dia (senão a recusada cancelada contaria como enviada)
      update public.whatsapp_pessoal_conexao
         set respostas_dia = greatest(0, respostas_dia - 1), atualizado_em = now()
       where id = 1 and respostas_data = (now() at time zone 'America/Sao_Paulo')::date;
      return jsonb_build_object('tem', false, 'motivo', 'cancelada: o Danilo falou com a pessoa');
    end if;
  end if;
  update public.whatsapp_pessoal_fila set situacao = 'enviando', tentativas = tentativas + 1 where id = v.id;
  return jsonb_build_object('tem', true, 'id', v.id, 'telefone', v.telefone, 'texto', v.texto);
end $$;
