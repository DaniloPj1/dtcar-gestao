-- v104: a consulta saiu no horário, mas com erro na ciência das notas → um aviso, com o motivo; sem erro, nenhum aviso
do $$ declare r jsonb; n int; t text; begin
  select count(*) into n from public.zap_teste;
  update public.sefaz_config set ativo = true, ultima_consulta = '2026-12-20 11:01Z', worker_em = '2026-12-20 11:01Z', worker_erro = '', ultimo_erro = 'Notas consultadas, mas a ciência falhou: unable to get local issuer certificate' where id = 1;
  r := public.sefaz_vigiar(8, '2026-12-20 12:00Z');
  select texto into t from public.zap_teste order by id desc limit 1;
  if r ->> 'acao' <> 'avisado' or t not like '%das 8h saiu com erro.%a ciência falhou%' then raise exception 'FALHOU: aviso do erro % / %', r, t; end if;
  if public.sefaz_vigiar(8, '2026-12-20 12:05Z') ->> 'acao' <> 'ja_avisado' then raise exception 'FALHOU: avisou de novo'; end if;
  update public.sefaz_config set ultima_consulta = '2026-12-20 19:01Z', ultimo_erro = '' where id = 1;
  if public.sefaz_vigiar(16, '2026-12-20 20:00Z') ->> 'acao' <> 'ok' then raise exception 'FALHOU: sem erro'; end if;
  if (select count(*) from public.zap_teste) <> n + 1 then raise exception 'FALHOU: total de avisos'; end if;
end $$;
