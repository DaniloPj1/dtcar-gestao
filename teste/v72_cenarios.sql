-- Cenários do v72 (linha pessoal do WhatsApp: monitorar o número do Danilo, filtrar trabalho × pessoal e responder fora de hora).
-- Vale: contato fora de grupo marcado NÃO é guardado; o número da oficina e o dos avisos nunca entram (laço de robô);
-- grupo marcado "clientes" pega o cliente do cadastro; resposta só fora do expediente, uma por contato, com teto por dia;
-- PARAR respeitado; mensagem antiga não é respondida; o que o Danilo responde pelo celular dele impede a resposta do robô;
-- chave errada do motor é recusada; sessão não é lida por ninguém do sistema; limpeza de 30 dias; sem resposta há mais de 2 h.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888', 'mec@oficina.test', '{"nome": "Mecânico"}') on conflict do nothing;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.perfis (id, nome, papel, ativo) values ('88888888-8888-8888-8888-888888888888', 'Mecânico', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;

delete from public.whatsapp_pessoal_mensagens;
delete from public.whatsapp_pessoal_fila;
delete from public.whatsapp_optout;
delete from public.whatsapp_fila;

-- a linha da oficina: número e número dos avisos (o robô pessoal nunca lê esses dois)
update public.whatsapp_conexao set numero = '5527992470140', alerta_telefone = '5527997696545' where id = 1;
-- a linha pessoal, já vinculada, com a chave do motor (o banco guarda só o hash)
update public.whatsapp_pessoal_conexao
   set numero = '5527997696545', situacao = 'conectado', dono_id = 'motor-p1', dono_ate = now() + interval '90 seconds',
       motor_visto = now(), respostas_dia = 0, respostas_data = (now() at time zone 'America/Sao_Paulo')::date,
       motor_hash = encode(sha256(convert_to('chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres', 'UTF8')), 'hex')
 where id = 1;

-- um cliente do cadastro, para o grupo marcado "clientes"
insert into public.clientes (id, nome, telefone) values ('77777777-7777-7777-7777-777777777771', 'JOSE DA SILVA', '27988887777')
  on conflict (id) do update set telefone = '27988887777';

-- grupos de contatos do Danilo: "Clientes" (lê e responde, pelo cadastro) e "Família" (não entra na lista)
update public.config set dados = jsonb_set(coalesce(dados, '{}'::jsonb), '{zapPessoal}', jsonb_build_object(
  'ligado', true, 'responder', true, 'so_fora_horario', true, 'avisar', true, 'por_dia', 2, 'espera_resposta_h', 12,
  'idade_max_min', 30,
  'horario', jsonb_build_object('dias', jsonb_build_array(1,2,3,4,5,6), 'inicio', '08:00', 'fim', '18:00', 'sabado_fim', '12:00'),
  'silencio', jsonb_build_object('de', '22:00', 'ate', '07:00'),
  'grupos', jsonb_build_array(
    jsonb_build_object('id', 'g1', 'nome', 'Clientes', 'ler', true, 'responder', true, 'clientes', true,
                       'resposta', 'Assistente do Danilo: ele responde no próximo expediente.', 'numeros', jsonb_build_array('27933334444')),
    jsonb_build_object('id', 'g2', 'nome', 'Fornecedores', 'ler', true, 'responder', false, 'clientes', false,
                       'numeros', jsonb_build_array('27955556666'))))) where id = 1;

\set CHAVE '''chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres'''

do $$
declare ch text := 'chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres';
        r jsonb; d jsonb; n int; t text; v_sil boolean;
begin
  -- 1. chave errada do motor: recusa em todas as funções do motor
  begin perform public.whatsapp_pessoal_motor_pulso('chave-errada', 'x'); raise exception 'FALHOU 1: aceitou chave errada';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform public.whatsapp_pessoal_motor_guardar('chave-errada', 'x', '[]'::jsonb); raise exception 'FALHOU 1b: aceitou chave errada';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform public.whatsapp_pessoal_motor_ler('chave-errada', array['creds']); raise exception 'FALHOU 1c: aceitou chave errada';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;

  -- 2. sinal do motor: devolve a vez, a lista branca dos números e se há grupo por cadastro
  r := public.whatsapp_pessoal_motor_pulso(ch, 'motor-p1', '{"versao":"1.0"}'::jsonb, 'conectado', '5527997696545', '', 'Vinculado.');
  if not (r ->> 'vez')::boolean then raise exception 'FALHOU 2: motor sem a vez: %', r; end if;
  if not (r ->> 'ligado')::boolean or not (r ->> 'clientes')::boolean then raise exception 'FALHOU 2b: %', r; end if;
  if not (r -> 'chaves' @> to_jsonb(public.whatsapp_chave_tel('27933334444'))) then raise exception 'FALHOU 2c: lista branca sem o número do grupo: %', r; end if;
  if r -> 'chaves' @> to_jsonb(public.whatsapp_chave_tel('27900001111')) then raise exception 'FALHOU 2d: número de fora na lista branca'; end if;

  -- 3. outro motor não rouba a linha enquanto a vez vale
  r := public.whatsapp_pessoal_motor_pulso(ch, 'motor-intruso');
  if (r ->> 'vez')::boolean then raise exception 'FALHOU 3: dois motores com a mesma linha'; end if;

  -- 4. o filtro do banco é o que vale: só o contato de grupo marcado é guardado
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id', 'P1', 'telefone', '5527933334444', 'nome', 'Cliente Novo', 'texto', 'meu carro está falhando', 'tipo', 'texto', 'em', now()),
    jsonb_build_object('msg_id', 'P2', 'telefone', '5527988887777', 'nome', 'Jose', 'texto', 'quanto fica a revisão?', 'tipo', 'texto', 'em', now()),
    jsonb_build_object('msg_id', 'P3', 'telefone', '5527911112222', 'nome', 'Tia Maria', 'texto', 'almoço domingo?', 'tipo', 'texto', 'em', now()),
    jsonb_build_object('msg_id', 'P4', 'telefone', '5527992470140', 'nome', 'Oficina', 'texto', 'aviso do sistema', 'tipo', 'texto', 'em', now())));
  if (r ->> 'guardadas')::int <> 2 then raise exception 'FALHOU 4: guardou % (esperado 2: o do grupo e o cliente do cadastro) %', r ->> 'guardadas', r; end if;
  if exists (select 1 from public.whatsapp_pessoal_mensagens where msg_id in ('P3', 'P4')) then
    raise exception 'FALHOU 4b: guardou contato fora dos grupos ou número do sistema';
  end if;
  select grupo_nome into t from public.whatsapp_pessoal_mensagens where msg_id = 'P2';
  if t <> 'Clientes' then raise exception 'FALHOU 4c: cliente do cadastro caiu no grupo "%"', t; end if;
  if (select cliente_id from public.whatsapp_pessoal_mensagens where msg_id = 'P2') is null then
    raise exception 'FALHOU 4d: não ligou ao cadastro do cliente';
  end if;

  -- 5. o mesmo msg_id não duplica
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id', 'P1', 'telefone', '5527933334444', 'texto', 'repetida', 'em', now())));
  if (r ->> 'guardadas')::int <> 0 or (select count(*) from public.whatsapp_pessoal_mensagens) <> 2 then raise exception 'FALHOU 5: duplicou'; end if;

  -- 6. resposta automática: fora do expediente e do silêncio, sai uma por contato.
  -- (o cenário 4 pode já ter gerado resposta, se o teste rodar fora de hora: zera a fila e a conta do dia)
  delete from public.whatsapp_pessoal_fila;
  update public.whatsapp_pessoal_conexao set respostas_dia = 0 where id = 1;
  update public.whatsapp_pessoal_mensagens set avisado_em = null;
  v_sil := public.whatsapp_pessoal_no_silencio();
  if public.whatsapp_pessoal_no_expediente() or v_sil then
    -- o teste pode rodar dentro do expediente ou na madrugada: aí a decisão tem de ser NÃO, com o motivo certo
    d := public.whatsapp_pessoal_decidir('5527933334444', now());
    if (d ->> 'responder')::boolean then raise exception 'FALHOU 6: respondeu dentro do expediente/silêncio: %', d; end if;
    if (d ->> 'motivo') not in ('dentro do expediente', 'silêncio da madrugada') then raise exception 'FALHOU 6b: motivo %', d; end if;
    -- força fora do expediente para seguir o resto do teste: expediente de um minuto só
    update public.config set dados = jsonb_set(dados, '{zapPessoal,horario}', jsonb_build_object(
      'dias', jsonb_build_array(1,2,3,4,5,6), 'inicio', '08:00', 'fim', '08:01', 'sabado_fim', '08:01')) where id = 1;
    update public.config set dados = jsonb_set(dados, '{zapPessoal,silencio}',
      jsonb_build_object('de', '03:00', 'ate', '03:01')) where id = 1;
    if public.whatsapp_pessoal_no_expediente() or public.whatsapp_pessoal_no_silencio() then
      raise exception 'FALHOU 6c: não consegui sair do expediente/silêncio para o teste';
    end if;
  end if;
  d := public.whatsapp_pessoal_decidir('5527933334444', now());
  if not (d ->> 'responder')::boolean then raise exception 'FALHOU 6d: não respondeu fora do expediente: %', d; end if;
  if d ->> 'texto' not like 'Assistente do Danilo%' then raise exception 'FALHOU 6e: usou outro texto: %', d; end if;

  -- 7. grupo sem "responder" não recebe resposta (fornecedor), mas é lido
  d := public.whatsapp_pessoal_decidir('5527955556666', now());
  if (d ->> 'responder')::boolean or d ->> 'motivo' not like '%não é respondido%' then raise exception 'FALHOU 7: %', d; end if;
  if not public.whatsapp_pessoal_pode_ler('5527955556666') then raise exception 'FALHOU 7b: grupo marcado para ler não é lido'; end if;

  -- 8. contato fora dos grupos e número do sistema: nunca respondidos
  d := public.whatsapp_pessoal_decidir('5527911112222', now());
  if (d ->> 'responder')::boolean or d ->> 'motivo' <> 'contato fora dos grupos' then raise exception 'FALHOU 8: %', d; end if;
  d := public.whatsapp_pessoal_decidir('5527992470140', now());
  if (d ->> 'responder')::boolean or d ->> 'motivo' <> 'número do sistema' then raise exception 'FALHOU 8b: %', d; end if;
  d := public.whatsapp_pessoal_decidir('5527997696545', now());
  if (d ->> 'responder')::boolean or d ->> 'motivo' <> 'número do sistema' then raise exception 'FALHOU 8c: o próprio número foi respondido: %', d; end if;

  -- 9. mensagem antiga (motor parado, histórico do celular) não é respondida
  d := public.whatsapp_pessoal_decidir('5527933334444', now() - interval '2 hours');
  if (d ->> 'responder')::boolean or d ->> 'motivo' <> 'mensagem antiga' then raise exception 'FALHOU 9: %', d; end if;

  -- 10. PARAR: não responde
  insert into public.whatsapp_optout (telefone, texto) values (public.whatsapp_chave_tel('27933334444'), 'PARAR')
    on conflict (telefone) do nothing;
  d := public.whatsapp_pessoal_decidir('5527933334444', now());
  if (d ->> 'responder')::boolean or d ->> 'motivo' <> 'o contato pediu PARAR' then raise exception 'FALHOU 10: %', d; end if;
  delete from public.whatsapp_optout where telefone = public.whatsapp_chave_tel('27933334444');

  -- 11. guardar fora do expediente: entra a resposta na fila, conta no dia e o Danilo é avisado pela fila da oficina
  delete from public.whatsapp_fila;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id', 'P5', 'telefone', '5527933334444', 'nome', 'Cliente Novo', 'texto', 'oi, está aberto?', 'tipo', 'texto', 'em', now())));
  if (r ->> 'respostas')::int <> 1 then raise exception 'FALHOU 11: respostas % %', r ->> 'respostas', r; end if;
  if (select count(*) from public.whatsapp_pessoal_fila where situacao = 'pendente' and origem = 'auto') <> 1 then raise exception 'FALHOU 11b: fila'; end if;
  if (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1) <> 1 then raise exception 'FALHOU 11c: não contou a resposta do dia'; end if;
  if not exists (select 1 from public.whatsapp_fila where interno and texto like '%Mensagens no seu número%') then
    raise exception 'FALHOU 11d: o Danilo não foi avisado pela fila da oficina';
  end if;

  -- 12. o mesmo contato escrevendo de novo não recebe segunda resposta nem segundo aviso em seguida
  delete from public.whatsapp_fila;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id', 'P6', 'telefone', '5527933334444', 'texto', 'alô?', 'tipo', 'texto', 'em', now())));
  if (r ->> 'respostas')::int <> 0 then raise exception 'FALHOU 12: respondeu duas vezes o mesmo contato'; end if;
  if exists (select 1 from public.whatsapp_fila where interno and texto like '%Mensagens no seu número%') then
    raise exception 'FALHOU 12b: avisou duas vezes seguidas do mesmo contato';
  end if;

  -- 13. teto do dia (por_dia = 2): o cliente do cadastro leva a segunda; a terceira não sai
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id', 'P7', 'telefone', '5527988887777', 'texto', 'bom dia', 'tipo', 'texto', 'em', now())));
  if (r ->> 'respostas')::int <> 1 then raise exception 'FALHOU 13: cliente do cadastro não foi respondido: %', r; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos,0,numeros}', jsonb_build_array('27933334444', '27977778888')) where id = 1;
  d := public.whatsapp_pessoal_decidir('5527977778888', now());
  if (d ->> 'responder')::boolean or d ->> 'motivo' <> 'teto de respostas do dia' then raise exception 'FALHOU 13b: passou do teto: %', d; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,por_dia}', '40'::jsonb) where id = 1;

  -- 14. o Danilo respondendo pelo celular dele impede a resposta do robô (contato novo, sem resposta do robô antes)
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos,0,numeros}',
    jsonb_build_array('27933334444', '27977778888', '27966665555')) where id = 1;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id', 'P9', 'telefone', '5527966665555', 'de_mim', true, 'texto', 'já te passo', 'tipo', 'texto', 'em', now())));
  if (r ->> 'guardadas')::int <> 1 or (r ->> 'respostas')::int <> 0 then raise exception 'FALHOU 14: o que ele escreveu virou resposta: %', r; end if;
  d := public.whatsapp_pessoal_decidir('5527966665555', now());
  if (d ->> 'responder')::boolean or d ->> 'motivo' <> 'o Danilo já respondeu esse contato' then raise exception 'FALHOU 14b: %', d; end if;

  -- 15. fila: o motor pega uma de cada vez e o resultado fecha a linha
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 minute' where situacao = 'pendente';
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if not (r ->> 'tem')::boolean then raise exception 'FALHOU 15: fila não entregou: %', r; end if;
  if public.whatsapp_chave_tel(r ->> 'telefone') <> public.whatsapp_chave_tel('27933334444') then raise exception 'FALHOU 15b: telefone errado: %', r; end if;
  d := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (d ->> 'tem')::boolean then raise exception 'FALHOU 15c: entregou duas ao mesmo tempo'; end if;
  perform public.whatsapp_pessoal_motor_resultado(ch, 'motor-p1', (r ->> 'id')::bigint, true, 'WA-1');
  if (select situacao from public.whatsapp_pessoal_fila where id = (r ->> 'id')::bigint) <> 'enviada' then raise exception 'FALHOU 15d: não marcou enviada'; end if;

  -- 16. motor sem a vez não pega da fila
  begin perform public.whatsapp_pessoal_motor_proxima(ch, 'motor-intruso'); raise exception 'FALHOU 16: motor sem a vez pegou da fila';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;

  -- 17. sessão: o motor grava e lê; apagar com null
  n := public.whatsapp_pessoal_motor_gravar(ch, jsonb_build_object('creds', '{"me":{"id":"5527997696545:1@s.whatsapp.net"}}'::jsonb));
  if n <> 1 then raise exception 'FALHOU 17: gravou %', n; end if;
  r := public.whatsapp_pessoal_motor_ler(ch, array['creds']);
  if r -> 'creds' -> 'me' ->> 'id' is null then raise exception 'FALHOU 17b: não leu a sessão: %', r; end if;
  perform public.whatsapp_pessoal_motor_gravar(ch, jsonb_build_object('creds', null));
  if exists (select 1 from public.whatsapp_pessoal_sessao where chave = 'creds') then raise exception 'FALHOU 17c: não apagou a chave'; end if;

  -- 18. pedido da tela ao motor e a chave nova
  perform public.whatsapp_pessoal_pedir('parear');
  if (select pedido from public.whatsapp_pessoal_conexao where id = 1) <> 'parear' then raise exception 'FALHOU 18: pedido não gravou'; end if;
  r := public.whatsapp_pessoal_motor_pulso(ch, 'motor-p1');
  if r ->> 'pedido' <> 'parear' then raise exception 'FALHOU 18b: motor não recebeu o pedido: %', r; end if;
  r := public.whatsapp_pessoal_motor_pulso(ch, 'motor-p1');
  if r ->> 'pedido' is not null then raise exception 'FALHOU 18c: pedido repetido'; end if;
  begin perform public.whatsapp_pessoal_pedir('apagar tudo'); raise exception 'FALHOU 18d: aceitou pedido desconhecido';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;

  -- 19. resumo da tela: conversas, fila e sem resposta
  r := public.whatsapp_pessoal_resumo();
  if jsonb_array_length(r -> 'conversas') < 2 then raise exception 'FALHOU 19: resumo sem conversas: %', r -> 'conversas'; end if;
  if (r ->> 'guardadas')::int <> (select count(*) from public.whatsapp_pessoal_mensagens) then raise exception 'FALHOU 19b: contagem'; end if;

  -- 20. sem resposta há mais de 2 h entra na lista; respondida sai
  update public.whatsapp_pessoal_mensagens set em = now() - interval '5 hours' where chave_tel = public.whatsapp_chave_tel('27988887777');
  r := public.whatsapp_pessoal_resumo();
  if not (r -> 'sem_resposta' @> jsonb_build_array(jsonb_build_object('chave_tel', public.whatsapp_chave_tel('27988887777')))) then
    raise exception 'FALHOU 20: conversa sem resposta não apareceu: %', r -> 'sem_resposta';
  end if;
  insert into public.whatsapp_pessoal_mensagens (msg_id, telefone, chave_tel, de_mim, texto, em)
  values ('P10', '5527988887777', public.whatsapp_chave_tel('27988887777'), true, 'respondi', now() - interval '1 hour');
  r := public.whatsapp_pessoal_resumo();
  if r -> 'sem_resposta' @> jsonb_build_array(jsonb_build_object('chave_tel', public.whatsapp_chave_tel('27988887777'))) then
    raise exception 'FALHOU 20b: conversa respondida continua na lista';
  end if;

  -- 21. robô desligado: nada é guardado
  update public.config set dados = jsonb_set(dados, '{zapPessoal,ligado}', 'false'::jsonb) where id = 1;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id', 'P99', 'telefone', '5527933334444', 'texto', 'com o robô desligado', 'em', now())));
  if (r ->> 'guardadas')::int <> 0 or exists (select 1 from public.whatsapp_pessoal_mensagens where msg_id = 'P99') then
    raise exception 'FALHOU 21: guardou com o robô desligado';
  end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,ligado}', 'true'::jsonb) where id = 1;

  -- 22. limpeza de 30 dias
  update public.whatsapp_pessoal_mensagens set em = now() - interval '45 days' where msg_id = 'P1';
  n := public.whatsapp_pessoal_limpar();
  if n <> 1 or exists (select 1 from public.whatsapp_pessoal_mensagens where msg_id = 'P1') then raise exception 'FALHOU 22: limpeza apagou %', n; end if;

  -- 23. vigia: motor sem sinal avisa uma vez e avisa de novo quando volta
  delete from public.whatsapp_fila;
  update public.whatsapp_pessoal_conexao set motor_visto = now() - interval '30 minutes', alertas = '{}'::jsonb where id = 1;
  perform public.whatsapp_pessoal_vigiar();
  if not exists (select 1 from public.whatsapp_fila where interno and texto like '%sem sinal%') then raise exception 'FALHOU 23: não avisou motor parado'; end if;
  if not ((select alertas from public.whatsapp_pessoal_conexao where id = 1) ? 'motor') then raise exception 'FALHOU 23b: alerta não ficou aberto'; end if;
  delete from public.whatsapp_fila;
  perform public.whatsapp_pessoal_vigiar();
  if exists (select 1 from public.whatsapp_fila where interno and texto like '%sem sinal%') then raise exception 'FALHOU 23c: avisou duas vezes'; end if;
  update public.whatsapp_pessoal_conexao set motor_visto = now() where id = 1;
  perform public.whatsapp_pessoal_vigiar();
  if not exists (select 1 from public.whatsapp_fila where interno and texto like '%voltou a funcionar%') then raise exception 'FALHOU 23d: não avisou a volta'; end if;

  raise notice 'v72 OK — 23 cenários';
end $$;

-- 24. quem não é administrador não lê nada da linha pessoal
select null from set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
do $$ begin
  begin perform public.whatsapp_pessoal_resumo(); raise exception 'FALHOU 24: mecânico leu o resumo';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform public.whatsapp_pessoal_nova_chave(); raise exception 'FALHOU 24b: mecânico gerou a chave do motor';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform public.whatsapp_pessoal_pedir('desconectar'); raise exception 'FALHOU 24c: mecânico comandou a linha';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  raise notice 'v72 OK — permissões';
end $$;

-- 25. a sessão não tem política de leitura: ninguém do sistema lê (nem o administrador)
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$ declare n int; begin
  if exists (select 1 from pg_policies where tablename = 'whatsapp_pessoal_sessao') then
    raise exception 'FALHOU 25: a sessão ganhou política de leitura';
  end if;
  select count(*) into n from information_schema.role_table_grants
   where table_name = 'whatsapp_pessoal_sessao' and grantee in ('authenticated', 'anon', 'public');
  if n > 0 then raise exception 'FALHOU 25b: a sessão está liberada para o sistema'; end if;
  select count(*) into n from information_schema.role_column_grants
   where table_name = 'whatsapp_pessoal_conexao' and grantee = 'authenticated' and column_name = 'motor_hash';
  if n > 0 then raise exception 'FALHOU 25c: a tela lê o resumo da chave do motor'; end if;
  raise notice 'v72 OK — segredos fora do alcance do sistema';
end $$;
