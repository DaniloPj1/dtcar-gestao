-- DTCar Gestão — v106 (23/12/2026, pedido do Danilo): BACKUP QUE RESTAURA, AUTOMÁTICO, TODO DIA.
-- Até aqui só a cópia de leitura saía sozinha; o arquivo que volta para o sistema era feito à mão (o último, de 16/12).
--   1) restaurar_tabela passa a aceitar comissoes e comissao_itens: estavam no arquivo do backup, mas a restauração parava nelas.
--   2) pasta privada "backup-restauravel": só o administrador lê; só o robô (chave do servidor) grava e apaga.
--   3) às 18h30 o banco pede ao GitHub para rodar o robô (worker/backup.mjs); o agendamento do GitHub fica de reserva.
--   4) às 19h10, em dia de semana, se o arquivo do dia não estiver na pasta, avisa no WhatsApp de alerta.
-- Nenhum dado muda. Antes e depois da virada: igual. Idempotente. Tabela nova: nenhuma.

do $$
declare fonte text; novo text;
begin
  select pg_get_functiondef(p.oid) into fonte from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'restaurar_tabela';
  if fonte is null then raise exception 'restaurar_tabela não existe: rode os SQL anteriores antes do v106.'; end if;
  if position('''comissao_itens''' in fonte) > 0 then return; end if;   -- já aceita: nada a fazer
  novo := replace(fonte, '''veiculo_figuras'')', '''veiculo_figuras'', ''comissoes'', ''comissao_itens'')');
  if novo = fonte then raise exception 'não achei a lista de tabelas de restaurar_tabela: confira o v106 à mão.'; end if;
  execute novo;
end $$;
revoke all on function public.restaurar_tabela(text, jsonb) from public, anon;
grant execute on function public.restaurar_tabela(text, jsonb) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backup-restauravel', 'backup-restauravel', false, 52428800, array['application/gzip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists backup_restauravel_ler on storage.objects;
create policy backup_restauravel_ler on storage.objects for select to authenticated using (bucket_id = 'backup-restauravel' and (select public.e_admin()));

-- usa a mesma chave do GitHub da consulta da SEFAZ (v49); sem ela, vale o agendamento do próprio GitHub
create or replace function public.backup_restauravel_disparar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_token text := public.sefaz_token_github(); v_id bigint;
begin
  if v_token is null then return jsonb_build_object('acao', 'sem_token'); end if;
  v_id := net.http_post(
    url := 'https://api.github.com/repos/DaniloPj1/dtcar-gestao/actions/workflows/backup.yml/dispatches',
    body := '{"ref":"main"}'::jsonb,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_token, 'Accept', 'application/vnd.github+json', 'X-GitHub-Api-Version', '2022-11-28',
                                  'User-Agent', 'dtcar-gestao-backup', 'Content-Type', 'application/json'),
    timeout_milliseconds := 15000);
  return jsonb_build_object('acao', 'chamado', 'pedido_id', v_id);
end $$;

create or replace function public.backup_restauravel_vigiar(p_agora timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_desde timestamptz := date_trunc('day', p_agora at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'; v_ult timestamptz; v_fila bigint;
begin
  select max(coalesce(updated_at, created_at)) into v_ult from storage.objects where bucket_id = 'backup-restauravel' and name like 'dtcar-backup-%.json.gz';
  if v_ult >= v_desde then return jsonb_build_object('acao', 'ok', 'ultimo', v_ult); end if;
  begin
    v_fila := public.whatsapp_alerta_na_fila('⚠️ DTCar Gestão: o backup automático de hoje não saiu. '
      || case when v_ult is null then 'Ainda não há nenhum guardado.' else 'O último é de ' || to_char(v_ult at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.' end
      || ' Faça um à mão em Sistema › Backup › Baixar backup.');
  exception when others then return jsonb_build_object('acao', 'sem_aviso', 'motivo', left(sqlerrm, 200));
  end;
  return jsonb_build_object('acao', 'avisado', 'fila', v_fila);
end $$;
revoke all on function public.backup_restauravel_disparar(), public.backup_restauravel_vigiar(timestamptz) from public, anon, authenticated;

select cron.schedule('dtcar-backup-restauravel', '30 21 * * *', $cron$ select public.backup_restauravel_disparar() $cron$);
select cron.schedule('dtcar-backup-restauravel-vigia', '10 22 * * 1-5', $cron$ select public.backup_restauravel_vigiar() $cron$);
