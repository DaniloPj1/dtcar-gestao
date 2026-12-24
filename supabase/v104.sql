-- v104 — o vigia da SEFAZ avisa também quando a consulta saiu COM ERRO (23/12/2026).
-- A ciência das notas ficou três semanas parada e nenhum aviso saiu, porque o vigia só olhava se a consulta tinha rodado.
-- Só troca a função sefaz_vigiar do v49: nenhum dado muda. Pode rodar mais de uma vez.
create or replace function public.sefaz_vigiar(p_horario int, p_agora timestamptz default now()) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_dia date := (p_agora at time zone 'America/Sao_Paulo')::date;
  v_marco timestamptz; c public.sefaz_config; d public.sefaz_disparos; v_resp text; v_motivo text; v_txt text;
  v_fila bigint; v_falha text := '';
begin
  if p_horario not in (8, 16) then raise exception 'Horário inválido: %', p_horario; end if;
  if public.sefaz_token_github() is null then return jsonb_build_object('acao', 'sem_token'); end if;
  select * into c from public.sefaz_config where id = 1;
  if not coalesce(c.ativo, false) then return jsonb_build_object('acao', 'desligado'); end if;
  v_marco := (v_dia + make_interval(hours => p_horario))::timestamp at time zone 'America/Sao_Paulo';
  -- consultou, mas com erro (ex.: a ciência das notas falhou): também avisa, uma vez por horário
  if c.ultima_consulta >= v_marco and coalesce(c.ultimo_erro, '') = '' then return jsonb_build_object('acao', 'ok', 'ultima_consulta', c.ultima_consulta); end if;
  perform pg_advisory_xact_lock(hashtext('dtcar-sefaz-disparar'));
  select * into d from public.sefaz_disparos where dia = v_dia and horario = p_horario;
  if d.aviso_em is not null then return jsonb_build_object('acao', 'ja_avisado'); end if;

  -- motivo
  if c.ultima_consulta >= v_marco then
    v_motivo := left(c.ultimo_erro, 250) || '.';
  elsif d.dia is null then
    v_motivo := 'o agendamento das ' || p_horario || 'h não rodou (não houve pedido ao GitHub).';
  elsif d.situacao = 'erro' then
    v_motivo := d.resposta || '.';
  else
    v_resp := public.sefaz_resposta_github(d.pedido_id);
    if v_resp <> '' then
      v_motivo := v_resp || '.';
    -- erros do robô primeiro: falha de conexão com a SEFAZ também adia a proxima_consulta (10 min) e não pode
    -- aparecer como "a SEFAZ pediu espera" (apontamento do Codex no PR #60)
    elsif c.worker_em >= v_marco and coalesce(c.worker_erro, '') <> '' then
      v_motivo := 'o robô rodou, mas deu erro: ' || left(c.worker_erro, 200) || '.';
    elsif c.worker_em >= v_marco and coalesce(c.ultimo_erro, '') <> '' then
      v_motivo := 'o robô rodou, mas a consulta falhou: ' || left(c.ultimo_erro, 200) || '.';
    elsif c.proxima_consulta > v_marco then
      v_motivo := 'o GitHub rodou o robô, mas a SEFAZ pediu espera até '
                  || to_char(c.proxima_consulta at time zone 'America/Sao_Paulo', 'HH24:MI')
                  || ' (consulta feita pouco antes). A consulta sai no próximo giro do robô depois disso.';
    elsif c.worker_em is null or c.worker_em < v_marco then
      v_motivo := 'o GitHub aceitou o pedido, mas o robô ainda não rodou (fila do GitHub).';
    else
      v_motivo := 'o robô rodou, mas não fez a consulta.';
    end if;
  end if;
  v_txt := '⚠️ DTCar Gestão: a consulta de notas da SEFAZ das ' || p_horario || case when c.ultima_consulta >= v_marco then 'h saiu com erro. ' else 'h não saiu até as ' || (p_horario + 1) || 'h. ' end
           || 'Motivo: ' || v_motivo
           || ' Dá para pedir em Financeiro › Notas da SEFAZ › Consultar agora.';
  begin
    v_fila := public.whatsapp_alerta_na_fila(v_txt);
    if v_fila is null then v_falha := 'sem número de alerta cadastrado no WhatsApp (Sistema › WhatsApp)'; end if;
  exception when undefined_function then v_fila := null; v_falha := 'sem o v32 (aviso no WhatsApp)';
            when others then v_fila := null; v_falha := 'aviso no WhatsApp falhou: ' || left(sqlerrm, 200);
  end;
  insert into public.sefaz_disparos (dia, horario, situacao, resposta, aviso_em, aviso_fila, aviso_texto, aviso_motivo)
  values (v_dia, p_horario, 'erro', case when c.ultima_consulta >= v_marco then left(v_motivo, 250) else 'agendamento não rodou' end, p_agora, v_fila, v_txt, v_falha)
  on conflict (dia, horario) do update set
    resposta = case when sefaz_disparos.resposta = '' then coalesce(v_resp, '') else sefaz_disparos.resposta end,
    aviso_em = excluded.aviso_em, aviso_fila = excluded.aviso_fila, aviso_texto = excluded.aviso_texto, aviso_motivo = excluded.aviso_motivo;
  return jsonb_build_object('acao', 'avisado', 'fila', v_fila, 'motivo', v_motivo, 'falha_aviso', nullif(v_falha, ''));
end $$;
revoke all on function public.sefaz_vigiar(int, timestamptz) from public, anon, authenticated;
