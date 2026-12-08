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
  -- trava por número: dois cliques ao mesmo tempo não criam duas mensagens
  perform pg_advisory_xact_lock(hashtext('wp_enviar:' || public.whatsapp_chave_tel(v_tel)));
  select f.id into v_id from public.whatsapp_pessoal_fila f
   where f.origem = 'danilo' and public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(v_tel)
     and f.texto = v_txt and f.criado_em > now() - interval '20 seconds'
     and f.situacao in ('pendente', 'enviando', 'enviada')
   order by f.id desc limit 1;
  if v_id is not null then return jsonb_build_object('id', v_id, 'repetida', true); end if;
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
       and f.criado_em > now() - interval '2 days'
     order by f.id desc limit least(greatest(coalesce(p_limite, 20), 1), 50)) x;
  return v;
end $$;
revoke all on function public.whatsapp_pessoal_fila_de(text, int) from public, anon;
grant execute on function public.whatsapp_pessoal_fila_de(text, int) to authenticated;
