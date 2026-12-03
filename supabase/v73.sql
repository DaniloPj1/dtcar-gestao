-- =====================================================================
-- DTCar Gestão — v73 (03/12/2026): PAUSA DO ALMOÇO no expediente da linha pessoal do WhatsApp.
--
-- A oficina fecha das 11h às 13h. No v72 o expediente era uma faixa só (8h–18h), então uma mensagem que chegava ao
-- meio-dia caía como "dentro do expediente" e o robô ficava calado — justamente quando não tem ninguém na oficina
-- para responder, que é o que incomoda o Danilo. Com a pausa gravada, o horário do almoço conta como FORA do
-- expediente: o assistente responde e avisa, e o Danilo pega o assunto quando voltar.
--
-- A pausa fica em cfg.zapPessoal.horario.pausa = { "de": "11:00", "ate": "13:00" } (tabela config, sem tabela nova).
-- SEM a pausa gravada nada muda: continua uma faixa só, como no v72. A pausa só vale se as duas horas estiverem
-- escritas e o fim for depois do começo (não atravessa a meia-noite) — a mesma regra da pausaValida de js/zappessoal.js.
--
-- Só esta função muda. Nenhuma tabela nova, nada em backup, banco do PC, restauração ou espelho.
-- Idempotente. Precisa do v72 rodado.
-- =====================================================================

create or replace function public.whatsapp_pessoal_no_expediente(p_cfg jsonb default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); h jsonb; pausa jsonb; agora timestamp;
        dia int; m int; fim int; p_de int; p_ate int;
begin
  h := coalesce(c -> 'horario', '{}'::jsonb);
  agora := now() at time zone 'America/Sao_Paulo';
  dia := case when extract(dow from agora)::int = 0 then 7 else extract(dow from agora)::int end;
  if not (coalesce(h -> 'dias', '[]'::jsonb) @> to_jsonb(dia)) then return false; end if;
  m := extract(hour from agora)::int * 60 + extract(minute from agora)::int;
  fim := case when dia = 6 and coalesce(h ->> 'sabado_fim', '') <> ''
              then public.whatsapp_pessoal_min(h ->> 'sabado_fim', 720)
              else public.whatsapp_pessoal_min(h ->> 'fim', 1080) end;
  if not (m >= public.whatsapp_pessoal_min(h ->> 'inicio', 480) and m < fim) then return false; end if;
  -- pausa do almoço: oficina fechada, então conta como FORA do expediente
  pausa := h -> 'pausa';
  if pausa is not null and jsonb_typeof(pausa) = 'object'
     and coalesce(pausa ->> 'de', '') ~ '^\d{1,2}:\d{2}$' and coalesce(pausa ->> 'ate', '') ~ '^\d{1,2}:\d{2}$' then
    p_de := public.whatsapp_pessoal_min(pausa ->> 'de', -1);
    p_ate := public.whatsapp_pessoal_min(pausa ->> 'ate', -1);
    if p_de >= 0 and p_ate > p_de and m >= p_de and m < p_ate then return false; end if;
  end if;
  return true;
end $$;

comment on function public.whatsapp_pessoal_no_expediente(jsonb) is
  'Está no expediente da oficina? (v73: a pausa do almoço em cfg.zapPessoal.horario.pausa conta como FORA do expediente, porque a oficina está fechada.)';

-- a função é interna e segue fechada: só as whatsapp_pessoal_motor_* ficam abertas para o motor (v72)
revoke all on function public.whatsapp_pessoal_no_expediente(jsonb) from public, anon, authenticated;

-- Marca que o v73 rodou, para a tela saber (mesmo papel do api.temV12()): sem ela, a tela avisa que a pausa
-- ainda não vale no robô, porque o site vai ao ar antes do SQL.
create or replace function public.whatsapp_pessoal_tem_pausa() returns boolean
language sql immutable as $$ select true $$;
revoke all on function public.whatsapp_pessoal_tem_pausa() from public, anon;
grant execute on function public.whatsapp_pessoal_tem_pausa() to authenticated;
