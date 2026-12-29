-- DTCar Gestão — v99 (23/12/2026): o Jarvis do PC vigia a linha de WhatsApp da oficina, SÓ LEITURA, pela função "jarvis-consulta" (ação whatsapp_situacao).
-- A ferramenta whatsapp_situacao do conector chama whatsapp_resumo(), que exige administrador logado; o Jarvis não tem login. Esta função, SÓ da chave de
-- servidor (service_role), assume o primeiro administrador ativo na transação e devolve o MESMO resumo, mas só com o que o vigia precisa:
--   fica: situação, detalhe, motor do Android, como está saindo o envio, horário de envio, fila (contagens), quantas não lidas, alertas abertos
--         (tipo, texto, desde), última vigia e, das conversas sem resposta há mais de 2 h, só a QUANTIDADE e a espera da mais antiga (em horas);
--   sai: o número da linha, o telefone de alerta, as regras de horário, e de cada conversa o telefone, o nome do cliente, o nome no WhatsApp e o texto da mensagem.
-- Números de telefone que apareçam dentro do texto de um alerta ou do detalhe são trocados por "(número)". Não envia, não marca como lida, não grava nada.
-- Sem tabela nova (nada muda em backup, banco do PC ou espelho). Teste: bash teste/teste_v99.sh
create or replace function public.jarvis_whatsapp_situacao() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare r jsonb; v_sem jsonb;
begin
  perform public._jarvis_como_admin();
  r := public.whatsapp_resumo();
  v_sem := coalesce(r -> 'sem_resposta', '[]'::jsonb);
  return jsonb_build_object(
    'situacao', r -> 'situacao',
    'detalhe', to_jsonb(regexp_replace(coalesce(r ->> 'detalhe', ''), '\+?\d[\d\s().-]{6,}\d', '(número)', 'g')),
    'motor_do_android', r -> 'motor_do_android',
    'envio_agora', r -> 'envio_agora',
    'no_horario_de_envio', r -> 'no_horario_de_envio',
    'fila', r -> 'fila',
    'nao_lidas', r -> 'nao_lidas',
    'alertas', coalesce((select jsonb_agg(jsonb_build_object('tipo', a ->> 'tipo',
                         'texto', regexp_replace(coalesce(a ->> 'texto', ''), '\+?\d[\d\s().-]{6,}\d', '(número)', 'g'), 'desde', a ->> 'desde'))
                           from jsonb_array_elements(coalesce(r -> 'alertas', '[]'::jsonb)) a), '[]'::jsonb),
    'vigiado_em', r -> 'vigiado_em',
    'sem_resposta_quantidade', jsonb_array_length(v_sem),
    'sem_resposta_mais_antiga_horas', (select round(extract(epoch from (now() - min((x ->> 'ultima_em')::timestamptz))) / 3600.0, 1) from jsonb_array_elements(v_sem) x));
end $$;
revoke all on function public.jarvis_whatsapp_situacao() from public, anon, authenticated;
grant execute on function public.jarvis_whatsapp_situacao() to service_role;
