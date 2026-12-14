-- Cenários do v76 (contatos do "Meu número"). Rodar DEPOIS do v72_cenarios (reaproveita o cenário dele).
\set ON_ERROR_STOP on
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$
declare CH constant text := 'chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres';
        r jsonb; n int; g jsonb; ok boolean;
begin
  if not public.whatsapp_pessoal_tem_contatos() then raise exception 'FALHOU 0: marca do v76 ausente'; end if;
  delete from public.whatsapp_pessoal_contatos;
  update public.config set dados = dados #- '{zapPessoal,sincronizar_contatos}' where id = 1;
  -- grupos do cenário: g1 lê e responde; g2 lê e NÃO responde
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos}', jsonb_build_array(
    jsonb_build_object('id','g1','nome','Clientes','ler',true,'responder',true,'clientes',false,'resposta','x','numeros','[]'::jsonb),
    jsonb_build_object('id','g2','nome','Fornecedores','ler',true,'responder',false,'clientes',false,'resposta','','numeros','[]'::jsonb))) where id = 1;

  -- 1. sincronização DESLIGADA (padrão): a agenda não entra
  n := public.whatsapp_pessoal_motor_contatos(CH, '[{"telefone":"5527911112222","nome":"Maria"}]'::jsonb);
  if n <> 0 or exists (select 1 from public.whatsapp_pessoal_contatos) then raise exception 'FALHOU 1: agenda entrou com a sincronização desligada'; end if;
  r := public.whatsapp_pessoal_motor_pulso(CH, 'motor-p1');
  if (r ->> 'contatos')::boolean then raise exception 'FALHOU 1b: pulso diz que pode mandar a agenda'; end if;

  -- 2. ligada: entra; número ruim, o da oficina e o dos avisos ficam de fora; repetido não duplica
  update public.config set dados = jsonb_set(dados, '{zapPessoal,sincronizar_contatos}', 'true'::jsonb) where id = 1;
  r := public.whatsapp_pessoal_motor_pulso(CH, 'motor-p1');
  if not (r ->> 'contatos')::boolean then raise exception 'FALHOU 2a: pulso não liberou a agenda'; end if;
  n := public.whatsapp_pessoal_motor_contatos(CH, jsonb_build_array(
        jsonb_build_object('telefone','5527911112222','nome','Maria'),
        jsonb_build_object('telefone','27911112222','nome','Maria Souza'),
        jsonb_build_object('telefone','123','nome','Curto'),
        jsonb_build_object('telefone','5527992470140','nome','Oficina'),
        jsonb_build_object('telefone','5527997696545','nome','Avisos')));
  if (select count(*) from public.whatsapp_pessoal_contatos) <> 1 then
    raise exception 'FALHOU 2b: esperava 1 contato, veio %', (select count(*) from public.whatsapp_pessoal_contatos);
  end if;
  if (select nome from public.whatsapp_pessoal_contatos) <> 'Maria Souza' then raise exception 'FALHOU 2c: nome não atualizou'; end if;

  -- 3. chave errada do motor é recusada
  begin perform public.whatsapp_pessoal_motor_contatos('chave-errada-chave-errada-chave-errada-xxxxxxxx', '[]'::jsonb); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 3: chave errada aceita'; end if;

  -- 4. contato sem grupo: o filtro não muda (cai em nada)
  if public.whatsapp_pessoal_grupo('27911112222') is not null then raise exception 'FALHOU 4: contato sem grupo caiu em grupo'; end if;
  if (public.whatsapp_pessoal_pode_ler('27911112222')) then raise exception 'FALHOU 4b: contato sem grupo pode ser lido'; end if;

  -- 5. com o grupo escolhido (g1 lê e responde): passa a ser lido e entra na lista branca do motor
  perform public.whatsapp_pessoal_contato_salvar('27911112222', '', 'g1', 'padrao');
  g := public.whatsapp_pessoal_grupo('27911112222');
  if g ->> 'id' <> 'g1' then raise exception 'FALHOU 5: grupo escolhido não valeu: %', g; end if;
  if not public.whatsapp_pessoal_pode_ler('27911112222') then raise exception 'FALHOU 5b: contato do grupo não pode ser lido'; end if;
  r := public.whatsapp_pessoal_motor_pulso(CH, 'motor-p1');
  if not (r -> 'chaves') ? public.whatsapp_chave_tel('27911112222') then raise exception 'FALHOU 5c: contato fora da lista branca: %', r -> 'chaves'; end if;

  -- 6. "nunca" corta só o responder; "sempre" liga o responder de um grupo que não responde
  perform public.whatsapp_pessoal_contato_salvar('27911112222', '', 'g1', 'nunca');
  if (public.whatsapp_pessoal_grupo('27911112222') ->> 'responder')::boolean then raise exception 'FALHOU 6: nunca não cortou'; end if;
  if not public.whatsapp_pessoal_pode_ler('27911112222') then raise exception 'FALHOU 6b: nunca também impediu ler'; end if;
  perform public.whatsapp_pessoal_contato_salvar('27911112222', '', 'g2', 'sempre');
  if not (public.whatsapp_pessoal_grupo('27911112222') ->> 'responder')::boolean then raise exception 'FALHOU 6c: sempre não ligou'; end if;
  -- "sempre" sem grupo não faz nada (o robô nunca fala com quem não está em grupo)
  perform public.whatsapp_pessoal_contato_salvar('27911112222', '', null, 'sempre');
  if public.whatsapp_pessoal_grupo('27911112222') is not null then raise exception 'FALHOU 6d: sempre sem grupo respondeu'; end if;

  -- 6e. "sem grupo" de propósito ('-') vence até o grupo automático por número e a linha fica guardada
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos,0,numeros}', '["27944445555"]'::jsonb) where id = 1;
  if public.whatsapp_pessoal_grupo('27944445555') is null then raise exception 'FALHOU 6e: grupo automático por número não achou'; end if;
  perform public.whatsapp_pessoal_contato_salvar('27944445555', 'Auto', '-', 'padrao');
  if public.whatsapp_pessoal_grupo('27944445555') is not null then raise exception 'FALHOU 6f: sem grupo de propósito não valeu'; end if;
  if public.whatsapp_pessoal_pode_ler('27944445555') then raise exception 'FALHOU 6g: sem grupo ainda pode ser lido'; end if;
  if not exists (select 1 from public.whatsapp_pessoal_contatos where telefone = '27944445555') then raise exception 'FALHOU 6h: linha do sem-grupo sumiu'; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos,0,numeros}', '[]'::jsonb) where id = 1;
  delete from public.whatsapp_pessoal_contatos where telefone = '27944445555';

  -- 7. grupo que não existe é recusado; grupo apagado depois volta ao filtro normal
  begin perform public.whatsapp_pessoal_contato_salvar('27911112222', '', 'gZZ', 'padrao'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 7: grupo inexistente aceito'; end if;
  perform public.whatsapp_pessoal_contato_salvar('27911112222', '', 'g1', 'padrao');
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos}',
    (select jsonb_agg(x) from jsonb_array_elements(dados #> '{zapPessoal,grupos}') x where x ->> 'id' <> 'g1')) where id = 1;
  if public.whatsapp_pessoal_grupo('27911112222') is not null then raise exception 'FALHOU 7b: grupo apagado ainda vale'; end if;

  -- 8. número do sistema não vira contato; nenhuma escolha e fora da agenda = linha some
  begin perform public.whatsapp_pessoal_contato_salvar('5527992470140', '', null, 'padrao'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 8: número da oficina aceito'; end if;
  perform public.whatsapp_pessoal_contato_salvar('27955550000', 'Joao', null, 'padrao');
  if exists (select 1 from public.whatsapp_pessoal_contatos where telefone = '27955550000') then raise exception 'FALHOU 8b: linha vazia ficou'; end if;
  perform public.whatsapp_pessoal_contato_salvar('27955550000', 'Joao', null, 'nunca');
  if not exists (select 1 from public.whatsapp_pessoal_contatos where telefone = '27955550000') then raise exception 'FALHOU 8c: escolha não gravou'; end if;

  -- 9. lista da tela: contatos + clientes + quem escreveu, sem repetir; busca por nome e número
  insert into public.whatsapp_pessoal_mensagens (msg_id, telefone, chave_tel, de_mim, texto, tipo, em, nome)
    values ('L9', '5527966667777', public.whatsapp_chave_tel('5527966667777'), false, 'oi', 'texto', now(), 'Pedro')
    on conflict do nothing;
  r := public.whatsapp_pessoal_contatos_lista('', '', 100, 0);
  if (r ->> 'total')::int < 3 then raise exception 'FALHOU 9: lista curta: %', r; end if;
  r := public.whatsapp_pessoal_contatos_lista('jose', '', 100, 0);
  if (r ->> 'total')::int <> 1 or r -> 'itens' -> 0 ->> 'origem' <> 'cliente' then raise exception 'FALHOU 9b: busca por nome: %', r; end if;
  r := public.whatsapp_pessoal_contatos_lista('66667777', '', 100, 0);
  if (r ->> 'total')::int <> 1 or r -> 'itens' -> 0 ->> 'origem' <> 'mensagem' then raise exception 'FALHOU 9c: busca por número: %', r; end if;
  -- o cliente do cadastro, sem escolha, cai no grupo "clientes" se existir; aqui g1 foi apagado: sem grupo
  r := public.whatsapp_pessoal_contatos_lista('', '-', 100, 0);
  if (r ->> 'total')::int < 1 then raise exception 'FALHOU 9d: filtro sem grupo vazio'; end if;

  -- 10. limpar agenda: some a sem escolha e mantém a com escolha
  delete from public.whatsapp_pessoal_contatos;
  perform public.whatsapp_pessoal_motor_contatos(CH, '[{"telefone":"5527911112222","nome":"A"},{"telefone":"5527922223333","nome":"B"}]'::jsonb);
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos}', '[{"id":"g1","nome":"Clientes","ler":true,"responder":true,"numeros":[]}]'::jsonb) where id = 1;
  perform public.whatsapp_pessoal_contato_salvar('27911112222', '', 'g1', 'padrao');
  n := public.whatsapp_pessoal_contatos_limpar_agenda();
  if n <> 1 or (select count(*) from public.whatsapp_pessoal_contatos) <> 1 then raise exception 'FALHOU 10: limpar agenda (apagou %)', n; end if;

  -- 11. quem não é administrador não vê nem mexe
  perform set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
  begin perform public.whatsapp_pessoal_contatos_lista('', '', 10, 0); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 11: mecânico leu a lista'; end if;
  begin perform public.whatsapp_pessoal_contato_salvar('27911112222', '', null, 'nunca'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU 11b: mecânico gravou'; end if;
  perform set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
  raise notice 'v76 OK — contatos';
end $$;

-- permissões: internas fechadas, tabela fechada
do $$ declare ok boolean; begin
  perform set_config('role', 'anon', true);
  begin perform public.whatsapp_pessoal_grupo('27911112222'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P1: anon chamou a função interna de grupo'; end if;
  begin perform count(*) from public.whatsapp_pessoal_contatos; ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P2: anon leu a tabela de contatos'; end if;
  begin perform public.whatsapp_pessoal_contatos_lista('', '', 1, 0); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P3: anon chamou a lista'; end if;
  perform set_config('role', 'postgres', true);
  raise notice 'v76 OK — permissões';
end $$;
