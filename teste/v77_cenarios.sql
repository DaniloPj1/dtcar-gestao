-- Cenários do v77 (Central do número: responder pelo sistema). Rodar DEPOIS do v72_cenarios.
\set ON_ERROR_STOP on
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$
declare r jsonb; r2 jsonb; ok boolean; f record;
begin
  if not public.whatsapp_pessoal_tem_enviar() then raise exception 'FALHOU 0: marca do v77 ausente'; end if;
  delete from public.whatsapp_pessoal_fila;
  -- 1. administrador enfileira: origem danilo, pendente, número com DDI
  r := public.whatsapp_pessoal_enviar('(27) 91111-2222', '  Oi, já vou aí  ');
  select * into f from public.whatsapp_pessoal_fila where id = (r ->> 'id')::bigint;
  if f.origem <> 'danilo' or f.situacao <> 'pendente' or f.telefone <> '5527911112222' or f.texto <> 'Oi, já vou aí' then
    raise exception 'FALHOU 1: fila errada %', to_jsonb(f); end if;
  -- 2. duplo clique: o mesmo texto em 20 s devolve a mesma
  r2 := public.whatsapp_pessoal_enviar('27911112222', 'Oi, já vou aí');
  if (r2 ->> 'id') <> (r ->> 'id') or not (r2 ->> 'repetida')::boolean then raise exception 'FALHOU 2: duplicou'; end if;
  if (select count(*) from public.whatsapp_pessoal_fila) <> 1 then raise exception 'FALHOU 2b: duas linhas'; end if;
  -- 3. texto diferente cria outra
  perform public.whatsapp_pessoal_enviar('27911112222', 'Outra');
  if (select count(*) from public.whatsapp_pessoal_fila) <> 2 then raise exception 'FALHOU 3'; end if;
  -- 4. recusas: vazio, grande, número ruim
  begin perform public.whatsapp_pessoal_enviar('27911112222', '   '); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 4a: texto vazio aceito'; end if;
  begin perform public.whatsapp_pessoal_enviar('27911112222', repeat('a', 1201)); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 4b: texto de 1201 aceito'; end if;
  begin perform public.whatsapp_pessoal_enviar('123', 'oi'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 4c: número curto aceito'; end if;
  -- 5. a lista da conversa traz o que ele escreveu e o estado
  if jsonb_array_length(public.whatsapp_pessoal_fila_de('27911112222')) <> 2 then raise exception 'FALHOU 5: fila_de'; end if;
  if jsonb_array_length(public.whatsapp_pessoal_fila_de('27900000000')) <> 0 then raise exception 'FALHOU 5b: fila_de de outro número'; end if;

  raise notice 'v77 OK — enfileirar, duplo clique, recusas, fila_de';
end $$;

-- permissões: só administrador e logado
do $$ declare ok boolean; begin
  perform set_config('role', 'anon', true);
  begin perform public.whatsapp_pessoal_enviar('27911112222', 'oi'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P1: anon enfileirou'; end if;
  begin perform public.whatsapp_pessoal_fila_de('27911112222'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P2: anon leu a fila'; end if;
  perform set_config('role', 'postgres', true);
  raise notice 'v77 OK — permissões';
end $$;
