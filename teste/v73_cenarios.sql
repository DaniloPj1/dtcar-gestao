-- Cenários do v73 (pausa do almoço no expediente da linha pessoal).
-- A oficina fecha 11h–13h: dentro da pausa é FORA do expediente, então o robô responde.
\set ON_ERROR_STOP on
do $$
declare c jsonb; hora int; dentro boolean;
begin
  if not public.whatsapp_pessoal_tem_pausa() then raise exception 'FALHOU 0: marca do v73 ausente'; end if;

  hora := extract(hour from now() at time zone 'America/Sao_Paulo')::int;

  -- 1. pausa que CONTÉM a hora de agora: está no expediente pela faixa, mas a pausa tira
  c := jsonb_build_object('horario', jsonb_build_object('dias', '[1,2,3,4,5,6,7]'::jsonb,
         'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59',
         'pausa', jsonb_build_object('de', lpad(hora::text, 2, '0') || ':00', 'ate', lpad((hora + 1)::text, 2, '0') || ':00')));
  if hora < 23 and public.whatsapp_pessoal_no_expediente(c) then
    raise exception 'FALHOU 1: a pausa não tirou a hora de agora do expediente';
  end if;

  -- 2. sem pausa, a mesma faixa deixa agora DENTRO do expediente
  c := jsonb_build_object('horario', jsonb_build_object('dias', '[1,2,3,4,5,6,7]'::jsonb,
         'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59'));
  if not public.whatsapp_pessoal_no_expediente(c) then raise exception 'FALHOU 2: sem pausa deveria estar no expediente'; end if;

  -- 3. pausa fora da hora de agora não muda nada
  c := jsonb_set(c, '{horario,pausa}', jsonb_build_object(
         'de', lpad(((hora + 2) % 24)::text, 2, '0') || ':00', 'ate', lpad(((hora + 3) % 24)::text, 2, '0') || ':00'));
  if (hora + 3) < 24 and not public.whatsapp_pessoal_no_expediente(c) then
    raise exception 'FALHOU 3: pausa em outro horário tirou do expediente';
  end if;

  -- 4. pausa mal escrita, invertida ou de outro tipo é ignorada (nunca derruba a conta)
  foreach c in array array[
      jsonb_set(jsonb_build_object('horario', jsonb_build_object('dias', '[1,2,3,4,5,6,7]'::jsonb, 'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59')), '{horario,pausa}', '"almoço"'::jsonb),
      jsonb_set(jsonb_build_object('horario', jsonb_build_object('dias', '[1,2,3,4,5,6,7]'::jsonb, 'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59')), '{horario,pausa}', jsonb_build_object('de', 'onze', 'ate', '13:00')),
      jsonb_set(jsonb_build_object('horario', jsonb_build_object('dias', '[1,2,3,4,5,6,7]'::jsonb, 'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59')), '{horario,pausa}', jsonb_build_object('de', '23:00', 'ate', '01:00')),
      jsonb_set(jsonb_build_object('horario', jsonb_build_object('dias', '[1,2,3,4,5,6,7]'::jsonb, 'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59')), '{horario,pausa}', 'null'::jsonb)] loop
    if not public.whatsapp_pessoal_no_expediente(c) then raise exception 'FALHOU 4: pausa inválida mudou o expediente: %', c -> 'horario' -> 'pausa'; end if;
  end loop;

  -- 5. a pausa não ressuscita dia nem faixa: fora do dia ou fora da faixa continua fora
  c := jsonb_build_object('horario', jsonb_build_object('dias', '[]'::jsonb, 'inicio', '00:00', 'fim', '23:59',
         'pausa', jsonb_build_object('de', '11:00', 'ate', '13:00')));
  if public.whatsapp_pessoal_no_expediente(c) then raise exception 'FALHOU 5: dia desmarcado entrou no expediente'; end if;

  -- 6. a decisão de responder acompanha: dentro da pausa, deixa de ser "dentro do expediente"
  if hora < 23 then
    update public.config set dados = jsonb_set(coalesce(dados, '{}'::jsonb), '{zapPessoal}', jsonb_build_object(
      'ligado', true, 'responder', true, 'so_fora_horario', true,
      'horario', jsonb_build_object('dias', '[1,2,3,4,5,6,7]'::jsonb, 'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59',
                                    'pausa', jsonb_build_object('de', lpad(hora::text, 2, '0') || ':00', 'ate', lpad((hora + 1)::text, 2, '0') || ':00')),
      'silencio', jsonb_build_object('de', '03:00', 'ate', '03:01'),
      'grupos', jsonb_build_array(jsonb_build_object('id', 'g1', 'nome', 'Clientes', 'ler', true, 'responder', true,
                                                     'numeros', jsonb_build_array('27933334444'))))) where id = 1;
    if (public.whatsapp_pessoal_decidir('5527933334444', now()) ->> 'motivo') = 'dentro do expediente' then
      raise exception 'FALHOU 6: na pausa do almoço ainda recusa por "dentro do expediente"';
    end if;
  end if;

  raise notice 'v73 OK — pausa do almoço';
end $$;
