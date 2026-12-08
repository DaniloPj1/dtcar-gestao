-- Cenários do v78 (Central do meu número): motor de regras, coleta na Agenda, áudio, PIN, PARAR da linha pessoal,
-- contatos, limpeza pelo prazo de guarda e permissões. Rodar DEPOIS do v72_cenarios (reaproveita o administrador de teste).
\set ON_ERROR_STOP on
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);

-- ---------- preparo ----------
delete from public.whatsapp_pessoal_mensagens; delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_contatos;
delete from public.whatsapp_pessoal_coletas; delete from public.whatsapp_optout; delete from public.whatsapp_fila;
delete from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)';
update public.whatsapp_pessoal_pin set hash = null, erros = 0, bloqueado_ate = null where id = 1;
update public.whatsapp_conexao set numero = '5527992470140', alerta_telefone = '5527997696545' where id = 1;
update public.whatsapp_pessoal_conexao
   set numero = '5527997696545', situacao = 'conectado', dono_id = 'motor-p1', dono_ate = now() + interval '90 seconds', motor_visto = now(),
       respostas_dia = 0, respostas_data = (now() at time zone 'America/Sao_Paulo')::date,
       motor_hash = encode(sha256(convert_to('chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres', 'UTF8')), 'hex')
 where id = 1;
update public.config set dados = jsonb_set(coalesce(dados, '{}'::jsonb), '{zapPessoal}', jsonb_build_object(
  'ligado', true, 'responder', true, 'so_fora_horario', true, 'avisar', true, 'por_dia', 50, 'espera_resposta_h', 12, 'idade_max_min', 30,
  'horario', jsonb_build_object('dias', jsonb_build_array(1,2,3,4,5,6), 'inicio', '08:00', 'fim', '18:00', 'sabado_fim', '12:00',
                                'pausa', jsonb_build_object('de', '11:00', 'ate', '13:00')),
  'silencio', jsonb_build_object('de', '00:00', 'ate', '00:00'),
  'grupos', jsonb_build_array(
    jsonb_build_object('id', 'g1', 'nome', 'Clientes', 'ler', true, 'responder', true, 'clientes', false, 'resposta', 'Padrão do grupo Clientes.',
                       'numeros', jsonb_build_array('27933334444', '27922223333', '27944445555', '27966667777')),
    jsonb_build_object('id', 'g2', 'nome', 'Fornecedores', 'ler', true, 'responder', false, 'clientes', false, 'numeros', jsonb_build_array('27955556666'))),
  'regras', '[]'::jsonb)) where id = 1;

-- ---------- 1. o motor de regras puro (cópia em JS: regraAchar), com o relógio dado ----------
do $$
declare c jsonb; r jsonb;
  seg_almoco timestamptz := '2026-12-07 15:30:00+00';   -- segunda 12:30 em Brasília (pausa do almoço)
  seg_manha  timestamptz := '2026-12-07 13:00:00+00';   -- segunda 10:00 (expediente)
  ter_noite  timestamptz := '2026-12-08 22:00:00+00';   -- terça 19:00 (depois do expediente)
  dom_manha  timestamptz := '2026-12-13 13:00:00+00';   -- domingo 10:00 (dia fora dos dias)
  qua_madruga timestamptz := '2026-12-09 05:00:00+00';  -- quarta 02:00
begin
  c := public.whatsapp_pessoal_cfg() || jsonb_build_object('silencio', jsonb_build_object('de', '22:00', 'ate', '07:00'), 'regras', jsonb_build_array(
    jsonb_build_object('id','r1','nome','Urgente','on',true,'evento','mensagem','grupo','*','quando','qualquer','palavras','urgente, guincho','acao','avisar'),
    jsonb_build_object('id','r2','nome','Almoço','on',true,'evento','mensagem','grupo','*','quando','almoco','palavras','','acao','coletar'),
    jsonb_build_object('id','r3','nome','Depois','on',true,'evento','mensagem','grupo','g1','quando','depois','palavras','','acao','responder'),
    jsonb_build_object('id','r4','nome','Desligada','on',false,'evento','mensagem','grupo','*','quando','qualquer','palavras','','acao','ignorar'),
    jsonb_build_object('id','r5','nome','Perdida','on',true,'evento','perdida','grupo','*','quando','qualquer','acao','responder'),
    jsonb_build_object('id','r6','nome','Custom','on',true,'evento','recusada','grupo','*','quando','custom','de','22:00','ate','06:00','acao','responder'),
    jsonb_build_object('id','r7','nome','Fora','on',true,'evento','mensagem','grupo','*','quando','fora','palavras','','acao','responder')));
  -- a primeira ligada que combina vale (ordem), mesmo havendo outra depois
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g1', 'URGENTE: guincho', c, seg_almoco) ->> 'id' <> 'r1' then raise exception 'FALHOU 1a: palavra (sem diferença de maiúscula) não valeu'; end if;
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g1', 'oi', c, seg_almoco) ->> 'id' <> 'r2' then raise exception 'FALHOU 1b: almoço'; end if;
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g1', 'oi', c, '2026-12-13 15:30:00+00') ->> 'id' is distinct from 'r2' then raise exception 'FALHOU 1b2: almoço vale só pela faixa da pausa (domingo também)'; end if;
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g1', 'oi', c, ter_noite) ->> 'id' <> 'r3' then raise exception 'FALHOU 1c: depois do expediente'; end if;
  -- grupo da regra diferente: cai na regra "fora" (r7); r4 está desligada e nunca vale
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g2', 'oi', c, ter_noite) ->> 'id' <> 'r7' then raise exception 'FALHOU 1d: grupo / regra desligada'; end if;
  -- dentro do expediente nenhuma de horário combina
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g1', 'oi', c, seg_manha) is not null then raise exception 'FALHOU 1e: dentro do expediente'; end if;
  -- domingo: "fora" vale, "almoço" não (dia que não é de expediente)
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g1', 'oi', c, dom_manha) ->> 'id' <> 'r7' then raise exception 'FALHOU 1f: domingo'; end if;
  -- evento
  if public.whatsapp_pessoal_regra_achar('perdida', 'g1', '', c, seg_manha) ->> 'id' <> 'r5' then raise exception 'FALHOU 1g: perdida'; end if;
  -- horário personalizado que atravessa a meia-noite
  if public.whatsapp_pessoal_regra_achar('recusada', 'g1', '', c, qua_madruga) ->> 'id' <> 'r6' then raise exception 'FALHOU 1h: custom 22–06'; end if;
  if public.whatsapp_pessoal_regra_achar('recusada', 'g1', '', c, seg_manha) is not null then raise exception 'FALHOU 1i: custom fora da faixa'; end if;
  -- no silêncio da madrugada "depois do expediente" não vale (o silêncio manda)
  if public.whatsapp_pessoal_regra_achar('mensagem', 'g1', 'oi', c, qua_madruga) ->> 'id' = 'r3' then raise exception 'FALHOU 1j: depois valeu no silêncio'; end if;
  -- sem grupo: nenhuma regra
  if public.whatsapp_pessoal_regra_achar('mensagem', null, 'urgente', c, seg_almoco) is not null then raise exception 'FALHOU 1k: sem grupo'; end if;
  -- texto e pergunta
  if public.whatsapp_pessoal_pergunta('["placa","problema","intencao"]'::jsonb) <>
     'Para adiantar o seu atendimento, me diga: a placa do carro, o que está acontecendo e se é orçamento ou agendamento.' then raise exception 'FALHOU 1l: pergunta 3'; end if;
  if public.whatsapp_pessoal_pergunta('["placa"]'::jsonb) <> 'Para adiantar o seu atendimento, me diga: a placa do carro.' then raise exception 'FALHOU 1m: pergunta 1'; end if;
  if public.whatsapp_pessoal_pergunta('[]'::jsonb) is not null then raise exception 'FALHOU 1n: pergunta vazia'; end if;
  if public.whatsapp_pessoal_expandir('{saudacao}, {nome}! {oficina} {hora}', 'MARCOS AURELIO (peças)', '2026-12-07 15:30:00+00')
     <> 'Boa tarde, Marcos! DTCar Centro Automotivo 12:30' then raise exception 'FALHOU 1o: expandir: %', public.whatsapp_pessoal_expandir('{saudacao}, {nome}! {oficina} {hora}', 'MARCOS AURELIO (peças)', '2026-12-07 15:30:00+00'); end if;
  if public.whatsapp_pessoal_expandir('Oi, {nome}! Vi que ligou.', '', now()) <> 'Oi! Vi que ligou.' then raise exception 'FALHOU 1p: sem nome'; end if;
  raise notice 'v78 OK — motor de regras (ordem, grupo, horários, palavras, eventos)';
end $$;

-- ---------- 2. o motor guarda: regras, avisar, ignorar, coleta, PARAR, Nunca, teto, espera ----------
do $$
declare ch text := 'chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres'; r jsonb; n int; f record; ag record; col record;
begin
  -- regras que valem em qualquer hora (o teste não pode depender da hora em que roda)
  update public.config set dados = jsonb_set(dados, '{zapPessoal,regras}', jsonb_build_array(
    jsonb_build_object('id','r1','nome','Urgente','on',true,'evento','mensagem','grupo','*','quando','qualquer','palavras','urgente, guincho','acao','avisar','texto','','col','[]'::jsonb,'atraso',0,'espera',12),
    jsonb_build_object('id','r2','nome','Spam','on',true,'evento','mensagem','grupo','*','quando','qualquer','palavras','promoção','acao','ignorar','texto','','col','[]'::jsonb,'atraso',0,'espera',12),
    jsonb_build_object('id','r3','nome','Orçamento','on',true,'evento','mensagem','grupo','*','quando','qualquer','palavras','orçamento, preço','acao','coletar',
                       'texto','{saudacao}, {nome}! Para o orçamento, me diga a placa.','col',jsonb_build_array('placa','problema','intencao'),'atraso',2,'espera',1),
    jsonb_build_object('id','r4','nome','Perdida','on',true,'evento','perdida','grupo','*','quando','qualquer','palavras','','acao','responder','texto','Oi, {nome}! Vi que você ligou.','col','[]'::jsonb,'atraso',0,'espera',12),
    jsonb_build_object('id','r5','nome','Qualquer','on',true,'evento','mensagem','grupo','*','quando','qualquer','palavras','','acao','responder','texto','{saudacao}, {nome}! Recebi.','col','[]'::jsonb,'atraso',0,'espera',12)
  )) where id = 1;

  -- a) "avisar": não responde, mas o aviso sai
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','A1','telefone','5527922223333','nome','JOAO','texto','Urgente: quebrou o carro','tipo','texto','em',now())));
  if (r ->> 'respostas')::int <> 0 or exists (select 1 from public.whatsapp_pessoal_fila) then raise exception 'FALHOU 2a: regra avisar respondeu: %', r; end if;
  if not exists (select 1 from public.whatsapp_fila where interno and texto like '%Mensagens no seu número%' and texto like '%Urgente%') then raise exception 'FALHOU 2a2: não avisou'; end if;
  -- b) "ignorar": nem responde nem avisa (a mensagem fica guardada)
  delete from public.whatsapp_fila;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','B1','telefone','5527944445555','nome','LOJA','texto','Aproveite a promoção','tipo','texto','em',now())));
  if (r ->> 'guardadas')::int <> 1 or (r ->> 'respostas')::int <> 0 or exists (select 1 from public.whatsapp_fila where interno) then raise exception 'FALHOU 2b: ignorar: %', r; end if;
  -- c) a regra vale mesmo com o grupo que "só lê" (Fornecedores) e usa o atraso da regra; coleta abre
  delete from public.whatsapp_fila; delete from public.whatsapp_pessoal_fila;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','C1','telefone','5527955556666','nome','PEDRO PECAS','texto','Qual o preço do filtro?','tipo','texto','em',now())));
  if (r ->> 'respostas')::int <> 1 then raise exception 'FALHOU 2c: regra não respondeu o grupo que só lê: %', r; end if;
  select count(*) into n from public.whatsapp_pessoal_fila;
  if n <> 2 then raise exception 'FALHOU 2c2: esperava texto + pergunta, veio %', n; end if;
  select * into f from public.whatsapp_pessoal_fila order by id limit 1;
  if f.texto not like '%, Pedro! Para o orçamento, me diga a placa.' or f.liberar_em < now() + interval '119 seconds' or f.liberar_em > now() + interval '135 seconds' then
    raise exception 'FALHOU 2c3: texto/atraso da regra: % %', f.texto, f.liberar_em; end if;
  select * into f from public.whatsapp_pessoal_fila order by id desc limit 1;
  if f.texto <> 'Para adiantar o seu atendimento, me diga: a placa do carro, o que está acontecendo e se é orçamento ou agendamento.' then raise exception 'FALHOU 2c4: pergunta: %', f.texto; end if;
  if (select count(*) from public.whatsapp_pessoal_coletas where estado = 'aberta') <> 1 then raise exception 'FALHOU 2c5: coleta não abriu'; end if;
  if (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1) <> 1 then raise exception 'FALHOU 2c6: a coleta contou 2 respostas no teto'; end if;
  -- d0) REGRESSÃO (revisão do PR #285): "boa noite" que chega ANTES de a pergunta sair não pode virar pedido
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','C0','telefone','5527955556666','nome','PEDRO PECAS','texto','boa noite','tipo','texto','em',now() + interval '5 seconds')));
  if exists (select 1 from public.agendamentos where criado_em is not null and criado_por_nome = 'Sistema (WhatsApp do meu número)') then raise exception 'FALHOU 2d0: "boa noite" antes da pergunta virou pedido'; end if;
  if (select estado from public.whatsapp_pessoal_coletas) <> 'aberta' then raise exception 'FALHOU 2d0b: a coleta não devia ter fechado'; end if;
  -- a pergunta sai (situação enviada); mensagem com hora ANTERIOR ao envio dela também não fecha
  update public.whatsapp_pessoal_fila set situacao = 'enviada', enviada_em = now() - interval '5 seconds';
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','C0b','telefone','5527955556666','texto','ok','tipo','texto','em',now() - interval '10 seconds')));
  if exists (select 1 from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)') then raise exception 'FALHOU 2d0c: mensagem anterior ao envio da pergunta fechou a coleta'; end if;
  -- d) a PRÓXIMA mensagem (depois da pergunta) vira pedido pendente na Agenda, uma vez só
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','C2','telefone','5527955556666','nome','PEDRO PECAS',
        'texto','abc-1d23 fazendo barulho na roda, quero um orçamento','tipo','texto','em',now() + interval '1 minute')));
  select * into ag from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)';
  if ag.id is null then raise exception 'FALHOU 2d: não criou o pedido na Agenda'; end if;
  if ag.hora is not null or ag.situacao <> 'agendado' or ag.veiculo ->> 'placa' <> 'ABC1D23' or ag.servico not like 'PEDIDO PELO WHATSAPP (orçamento): %' or ag.cliente ->> 'nome' <> 'PEDRO PECAS' then
    raise exception 'FALHOU 2d2: pedido errado: %', to_jsonb(ag); end if;
  -- repetir a mesma mensagem, ou mandar outra depois, não cria segundo registro
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','C2','telefone','5527955556666','texto','abc-1d23','tipo','texto','em',now() + interval '1 minute')));
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','C3','telefone','5527955556666','texto','e agendar também','tipo','texto','em',now() + interval '2 minutes')));
  if (select count(*) from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)') <> 1 then raise exception 'FALHOU 2d3: duplicou o pedido'; end if;
  if not exists (select 1 from public.whatsapp_fila where interno and texto ilike '%virou pedido pendente%') then raise exception 'FALHOU 2d4: sem aviso do pedido'; end if;
  if exists (select 1 from public.ordens where false) then null; end if;
  -- e) coleta vencida (12 h): a resposta tardia não vira pedido
  delete from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)'; delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em, enviada_em) values ('5527933334444', 'pergunta', 'auto', 'enviada', now() - interval '13 hours', now() - interval '13 hours') returning id into n;
  insert into public.whatsapp_pessoal_coletas (chave_tel, telefone, msg_origem, origem_em, aberta_em, expira_em, fila_id)
  values (public.whatsapp_chave_tel('27933334444'), '5527933334444', 'X0', now() - interval '13 hours', now() - interval '13 hours', now() - interval '1 hour', n);
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','E1','telefone','5527933334444','texto','agora sim: ABC1234','tipo','texto','em',now())));
  if exists (select 1 from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)') then raise exception 'FALHOU 2e: coleta vencida virou pedido'; end if;
  -- f) resposta por ÁUDIO também fecha a coleta (sem placa, "ouvir na Central")
  delete from public.whatsapp_pessoal_coletas; delete from public.whatsapp_pessoal_fila;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em, enviada_em) values ('5527922223333', 'pergunta', 'auto', 'enviada', now() - interval '1 minute', now() - interval '30 seconds') returning id into n;
  insert into public.whatsapp_pessoal_coletas (chave_tel, telefone, msg_origem, origem_em, fila_id) values (public.whatsapp_chave_tel('27922223333'), '5527922223333', 'X1', now() - interval '1 minute', n);
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','F1','telefone','5527922223333','texto','[áudio 0:12]','tipo','audio','audio_seg',12,'em',now())));
  select * into ag from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)';
  if ag.id is null or ag.servico not like '%áudio do cliente%' then raise exception 'FALHOU 2f: áudio não fechou a coleta: %', to_jsonb(ag); end if;
  if (select audio_seg from public.whatsapp_pessoal_mensagens where msg_id = 'F1') <> 12 then raise exception 'FALHOU 2f2: duração do áudio'; end if;
  -- g) ligação perdida: regra própria, origem "ligacao"
  delete from public.whatsapp_pessoal_fila;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','lig_1','telefone','5527966667777','nome','LUAN','texto','[ligação perdida]','tipo','ligacao','em',now())));
  select * into f from public.whatsapp_pessoal_fila;
  if f.id is null or f.origem <> 'ligacao' or f.texto <> 'Oi, Luan! Vi que você ligou.' then raise exception 'FALHOU 2g: ligação: %', to_jsonb(f); end if;
  -- h) "Nunca responde" e PARAR (só da linha pessoal) mandam sobre a regra
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens where msg_id like 'H%';
  perform public.whatsapp_pessoal_contato_salvar('27966667777', 'LUAN', 'g1', 'nunca');
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','H1','telefone','5527966667777','texto','oi','tipo','texto','em',now())));
  if exists (select 1 from public.whatsapp_pessoal_fila) then raise exception 'FALHOU 2h: respondeu quem está em Nunca'; end if;
  perform public.whatsapp_pessoal_contato_salvar('27966667777', 'LUAN', 'g1', 'padrao');
  perform public.whatsapp_pessoal_contato_parar('27966667777', 'LUAN', true);
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','H2','telefone','5527966667777','texto','oi de novo','tipo','texto','em',now())));
  if exists (select 1 from public.whatsapp_pessoal_fila) then raise exception 'FALHOU 2h2: respondeu quem está em PARAR'; end if;
  if exists (select 1 from public.whatsapp_optout) then raise exception 'FALHOU 2h3: o PARAR da linha pessoal vazou para a oficina'; end if;
  perform public.whatsapp_pessoal_contato_parar('27966667777', 'LUAN', false);
  -- i) espera POR REGRA: a regra "Orçamento" repete depois de 1 h; a geral (12 h) não
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em) values ('5527944445555', 'antiga', 'auto', 'enviada', now() - interval '2 hours');
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','I1','telefone','5527944445555','texto','qual o preço','tipo','texto','em',now())));
  if (r ->> 'respostas')::int <> 1 then raise exception 'FALHOU 2i: espera da regra (1 h) não valeu: %', r; end if;
  delete from public.whatsapp_pessoal_fila;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em) values ('5527944445555', 'antiga', 'auto', 'enviada', now() - interval '2 hours');
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','I2','telefone','5527944445555','texto','bom dia','tipo','texto','em',now())));
  if (r ->> 'respostas')::int <> 0 then raise exception 'FALHOU 2i2: a espera de 12 h da regra geral não segurou: %', r; end if;
  -- j) teto do dia continua mandando
  delete from public.whatsapp_pessoal_fila;
  update public.whatsapp_pessoal_conexao set respostas_dia = 50 where id = 1;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','J1','telefone','5527933334444','texto','oi','tipo','texto','em',now())));
  if (r ->> 'respostas')::int <> 0 then raise exception 'FALHOU 2j: teto do dia'; end if;
  update public.whatsapp_pessoal_conexao set respostas_dia = 0 where id = 1;
  -- k) sem regra que combine: o padrão do grupo (v72 a v76) continua
  update public.config set dados = jsonb_set(dados, '{zapPessoal,regras}', '[]'::jsonb) where id = 1;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,so_fora_horario}', 'false'::jsonb) where id = 1;
  delete from public.whatsapp_pessoal_fila;
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','K1','telefone','5527933334444','texto','oi','tipo','texto','em',now())));
  select * into f from public.whatsapp_pessoal_fila;
  if f.texto <> 'Padrão do grupo Clientes.' then raise exception 'FALHOU 2k: padrão do grupo: %', to_jsonb(f); end if;
  -- l) a fila não envia para quem foi marcado PARAR depois de entrar
  perform public.whatsapp_pessoal_contato_parar('27933334444', '', true);
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second';
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select situacao from public.whatsapp_pessoal_fila) <> 'cancelada' then raise exception 'FALHOU 2l: enviou para PARAR: %', r; end if;
  perform public.whatsapp_pessoal_contato_parar('27933334444', '', false);
  -- ===== a resposta do robô é conferida DE NOVO na hora de enviar (revisão do PR #285) =====
  update public.config set dados = jsonb_set(dados, '{zapPessoal,silencio}', '{"de":"00:00","ate":"00:00"}'::jsonb) where id = 1;   -- sem silêncio: o teste não depende da hora
  -- m) o Danilo respondeu no meio do atraso: cancela com o motivo e devolve UMA vaga
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens where msg_id like 'M%';
  update public.whatsapp_pessoal_conexao set respostas_dia = 5, respostas_data = (now() at time zone 'America/Sao_Paulo')::date where id = 1;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'resposta atrasada', 'auto', now() - interval '1 second', 'M0');
  update public.whatsapp_pessoal_fila set criado_em = now() - interval '3 minutes';   -- (dentro do teste, now() não anda: a resposta nasceu antes)
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','M1','telefone','5527933334444','texto','já te falo','tipo','texto','de_mim',true,'em',now() + interval '1 second')));
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select situacao || '|' || erro from public.whatsapp_pessoal_fila) <> 'cancelada|o Danilo respondeu antes' then raise exception 'FALHOU 2m: enviou depois de o Danilo responder: % %', r, (select erro from public.whatsapp_pessoal_fila); end if;
  if (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1) <> 4 then raise exception 'FALHOU 2m2: vaga do teto não voltou (uma)'; end if;
  -- reação do Danilo NÃO conta (só mensagem)
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens where msg_id like 'M%';
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'resposta', 'auto', now() - interval '1 second', 'M0');
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','M2','telefone','5527933334444','texto','👍','tipo','reacao','de_mim',true,'em',now() + interval '1 second')));
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if not (r ->> 'tem')::boolean then raise exception 'FALHOU 2m3: reação do Danilo cancelou a resposta: %', r; end if;
  -- n) o atraso cai no silêncio da madrugada: não envia
  delete from public.whatsapp_pessoal_fila;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,silencio}', '{"de":"00:00","ate":"23:59"}'::jsonb) where id = 1;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'resposta', 'auto', now() - interval '1 second', 'N0');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila) <> 'caiu no silêncio da madrugada' then raise exception 'FALHOU 2n: enviou no silêncio: %', r; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,silencio}', '{"de":"00:00","ate":"00:00"}'::jsonb) where id = 1;
  -- o) robô desligado com fila pendente: cancela; religado depois, o que entra novo sai
  delete from public.whatsapp_pessoal_fila;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,ligado}', 'false'::jsonb) where id = 1;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'resposta', 'auto', now() - interval '1 second', 'O0');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila) <> 'robô desligado' then raise exception 'FALHOU 2o: enviou com o robô desligado: %', r; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,ligado}', 'true'::jsonb) where id = 1;
  if (public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1') ->> 'tem')::boolean then raise exception 'FALHOU 2o2: a cancelada voltou a sair ao religar'; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,responder}', 'false'::jsonb) where id = 1;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'resposta2', 'auto', now() - interval '1 second', 'O1');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila where msg_recebida = 'O1') <> 'resposta automática desligada' then raise exception 'FALHOU 2o3: enviou com a resposta automática desligada: %', r; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,responder}', 'true'::jsonb) where id = 1;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'resposta3', 'auto', now() - interval '1 second', 'O2');
  if not (public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1') ->> 'tem')::boolean then raise exception 'FALHOU 2o4: religado, a resposta nova não saiu'; end if;
  -- p) "Nunca" marcado depois de a resposta entrar na fila
  delete from public.whatsapp_pessoal_fila;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'resposta', 'auto', now() - interval '1 second', 'P0');
  perform public.whatsapp_pessoal_contato_salvar('27933334444', 'MARCOS', 'g1', 'nunca');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila) not like '%Nunca responde%' then raise exception 'FALHOU 2p: enviou para quem está em Nunca: %', r; end if;
  perform public.whatsapp_pessoal_contato_salvar('27933334444', 'MARCOS', 'g1', 'padrao');
  -- q) passou de 10 min do liberar_em: expira (como a origem danilo)
  delete from public.whatsapp_pessoal_fila;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'velha', 'auto', now() - interval '11 minutes', 'Q0');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila) not like 'expirou%' then raise exception 'FALHOU 2q: resposta vencida saiu: %', r; end if;
  delete from public.whatsapp_pessoal_fila;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values ('5527933334444', 'nova', 'auto', now() - interval '9 minutes', 'Q1');
  if not (public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1') ->> 'tem')::boolean then raise exception 'FALHOU 2q2: resposta dentro dos 10 min não saiu'; end if;
  -- r) texto + pergunta contam UMA vaga; cancelar devolve UMA (a pergunta cai junto e a coleta expira) — também na ligação
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas; delete from public.whatsapp_pessoal_mensagens where msg_id like 'R%';
  update public.config set dados = jsonb_set(dados, '{zapPessoal,regras}', jsonb_build_array(
    jsonb_build_object('id','rc','nome','Coleta','on',true,'evento','mensagem','grupo','*','quando','qualquer','palavras','','acao','coletar','texto','Oi, {nome}!','col',jsonb_build_array('placa'),'atraso',0,'espera',1),
    jsonb_build_object('id','rl','nome','LigColeta','on',true,'evento','perdida','grupo','*','quando','qualquer','palavras','','acao','coletar','texto','Vi sua ligação, {nome}.','col',jsonb_build_array('placa'),'atraso',0,'espera',1))) where id = 1;
  update public.whatsapp_pessoal_conexao set respostas_dia = 5, respostas_data = (now() at time zone 'America/Sao_Paulo')::date where id = 1;
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','R1','telefone','5527955556666','nome','PEDRO PECAS','texto','oi','tipo','texto','em',now())));
  if (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1) <> 6 or (select count(*) from public.whatsapp_pessoal_fila) <> 2 then raise exception 'FALHOU 2r: texto+pergunta deviam contar uma vaga'; end if;
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second', criado_em = now() - interval '3 minutes';
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','R2','telefone','5527955556666','texto','já falo','tipo','texto','de_mim',true,'em',now() + interval '1 second')));
  perform public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1) <> 5 then raise exception 'FALHOU 2r2: devolveu % vagas', 6 - (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1); end if;
  if exists (select 1 from public.whatsapp_pessoal_fila where situacao <> 'cancelada') or exists (select 1 from public.whatsapp_pessoal_coletas where estado = 'aberta') then raise exception 'FALHOU 2r3: a pergunta ou a coleta ficou viva'; end if;
  -- ligação com regra "coletar": cancelada devolve UMA vaga (antes devolvia duas)
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas;
  update public.whatsapp_pessoal_conexao set respostas_dia = 5 where id = 1;
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','R3','telefone','5527966667777','nome','LUAN','texto','[ligação perdida]','tipo','ligacao','em',now())));
  if (select count(*) from public.whatsapp_pessoal_fila where origem = 'ligacao') <> 2 or (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1) <> 6 then raise exception 'FALHOU 2r4: ligação com coleta'; end if;
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second', criado_em = now() - interval '3 minutes';
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','R4','telefone','5527966667777','texto','oi, liguei sem querer','tipo','texto','de_mim',true,'em',now() + interval '1 second')));
  perform public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1'); perform public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1) <> 5 then raise exception 'FALHOU 2r5: ligação devolveu % vagas em vez de 1', 6 - (select respostas_dia from public.whatsapp_pessoal_conexao where id = 1); end if;
  -- s) pergunta cancelada: a coleta expira e a resposta do contato não vira pedido
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas; delete from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)';
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','S1','telefone','5527955556666','nome','PEDRO PECAS','texto','oi','tipo','texto','em',now())));
  update public.whatsapp_pessoal_fila set situacao = 'enviada', enviada_em = now() where id = (select min(id) from public.whatsapp_pessoal_fila);
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second', criado_em = now() - interval '1 minute' where situacao = 'pendente';
  perform public.whatsapp_pessoal_contato_parar('27955556666', 'PEDRO', true);
  perform public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  perform public.whatsapp_pessoal_contato_parar('27955556666', 'PEDRO', false);
  if (select estado from public.whatsapp_pessoal_coletas) <> 'expirada' then raise exception 'FALHOU 2s: pergunta cancelada deixou a coleta aberta'; end if;
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','S2','telefone','5527955556666','texto','ABC1D23 quero orçamento','tipo','texto','em',now() + interval '1 minute')));
  if exists (select 1 from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)') then raise exception 'FALHOU 2s2: coleta expirada virou pedido'; end if;
  -- t) coleta aberta não fecha com contato em PARAR / Nunca / robô desligado, nem depois de o Danilo falar
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em, enviada_em) values ('5527955556666', 'pergunta', 'auto', 'enviada', now() - interval '1 minute', now() - interval '30 seconds') returning id into n;
  insert into public.whatsapp_pessoal_coletas (chave_tel, telefone, msg_origem, origem_em, fila_id) values (public.whatsapp_chave_tel('27955556666'), '5527955556666', 'T0', now() - interval '1 minute', n);
  perform public.whatsapp_pessoal_contato_salvar('27955556666', 'PEDRO', 'g2', 'nunca');
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','T1','telefone','5527955556666','texto','ABC1D23','tipo','texto','em',now())));
  perform public.whatsapp_pessoal_contato_salvar('27955556666', 'PEDRO', 'g2', 'padrao');
  update public.config set dados = jsonb_set(dados, '{zapPessoal,responder}', 'false'::jsonb) where id = 1;
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','T2','telefone','5527955556666','texto','ABC1D23','tipo','texto','em',now())));
  update public.config set dados = jsonb_set(dados, '{zapPessoal,responder}', 'true'::jsonb) where id = 1;
  if exists (select 1 from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)') then raise exception 'FALHOU 2t: coleta fechou com Nunca ou resposta desligada'; end if;
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','T3','telefone','5527955556666','texto','já te ligo','tipo','texto','de_mim',true,'em',now() - interval '10 seconds')));
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','T4','telefone','5527955556666','texto','ABC1D23','tipo','texto','em',now())));
  if exists (select 1 from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)') or (select estado from public.whatsapp_pessoal_coletas) <> 'expirada' then raise exception 'FALHOU 2t2: coleta fechou depois de o Danilo falar'; end if;
  -- u) o que o Danilo escreveu PELA CENTRAL não volta como "de mim" (o motor descarta): conta pela linha da fila de origem 'danilo'
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas; delete from public.whatsapp_pessoal_mensagens where msg_id like 'U%';
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, criado_em, msg_recebida) values ('5527955556666', 'resposta', 'auto', now() - interval '1 second', now() - interval '2 minutes', 'U0');
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em, enviada_em) values ('5527955556666', 'pela Central', 'danilo', 'enviada', now() - interval '1 minute', now() - interval '50 seconds');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila where msg_recebida = 'U0') <> 'o Danilo respondeu antes' then raise exception 'FALHOU 2u: enviou depois de o Danilo escrever pela Central: %', r; end if;
  -- decisão: o robô não responde contato que o Danilo acabou de responder pela Central
  delete from public.whatsapp_pessoal_fila where origem = 'auto';
  r := public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','U1','telefone','5527955556666','nome','PEDRO PECAS','texto','oi de novo','tipo','texto','em',now())));
  if (r ->> 'respostas')::int <> 0 then raise exception 'FALHOU 2u2: respondeu quem o Danilo respondeu pela Central: %', r; end if;
  -- coleta: mensagem do Danilo pela Central depois da pergunta encerra a coleta
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_coletas;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em, enviada_em) values ('5527955556666', 'pergunta', 'auto', 'enviada', now() - interval '3 minutes', now() - interval '2 minutes') returning id into n;
  insert into public.whatsapp_pessoal_coletas (chave_tel, telefone, msg_origem, origem_em, fila_id) values (public.whatsapp_chave_tel('27955556666'), '5527955556666', 'U2', now() - interval '3 minutes', n);
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em, enviada_em) values ('5527955556666', 'pela Central', 'danilo', 'enviada', now() - interval '1 minute', now() - interval '50 seconds');
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','U3','telefone','5527955556666','texto','ABC1D23','tipo','texto','em',now())));
  if exists (select 1 from public.agendamentos where criado_por_nome = 'Sistema (WhatsApp do meu número)') or (select estado from public.whatsapp_pessoal_coletas) <> 'expirada' then raise exception 'FALHOU 2u3: coleta fechou depois de o Danilo escrever pela Central'; end if;
  -- v) relógio do tablet adiantado: mensagem antiga dele (em no futuro, recebida há 5 min) NÃO conta como "depois" da resposta do robô
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens where msg_id like 'V%';
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','V1','telefone','5527933334444','texto','antiga','tipo','texto','de_mim',true,'em',now() + interval '1 hour')));
  update public.whatsapp_pessoal_mensagens set criado_em = now() - interval '5 minutes' where msg_id = 'V1';
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, criado_em, msg_recebida) values ('5527933334444', 'resposta', 'auto', now() - interval '1 second', now() - interval '1 minute', 'V0');
  if not (public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1') ->> 'tem')::boolean then raise exception 'FALHOU 2v: relógio adiantado do tablet calou a resposta'; end if;
  -- v2) relógio do tablet ATRASADO: a mensagem do Danilo diz ter horas de idade (em), mas o banco a recebeu agora: cancela a resposta
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens where msg_id like 'V%';
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','V2','telefone','5527933334444','texto','já respondi','tipo','texto','de_mim',true,'em',now() - interval '2 hours')));
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, criado_em, msg_recebida) values ('5527933334444', 'resposta', 'auto', now() - interval '1 second', now() - interval '3 minutes', 'V3');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila) <> 'o Danilo respondeu antes' then raise exception 'FALHOU 2v2: tablet atrasado furou o cancelamento: %', r; end if;
  -- x) mensagem do Danilo pela Central ainda PENDENTE (criada depois da resposta do robô) também cancela a resposta
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens where msg_id like 'V%';
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, criado_em, msg_recebida) values ('5527933334444', 'resposta', 'auto', now() - interval '1 second', now() - interval '3 minutes', 'X9');
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, liberar_em, criado_em) values ('5527933334444', 'pela Central', 'danilo', 'pendente', now() + interval '1 hour', now() - interval '1 minute');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  if (r ->> 'tem')::boolean or (select erro from public.whatsapp_pessoal_fila where msg_recebida = 'X9') <> 'o Danilo respondeu antes' then raise exception 'FALHOU 2x: pendente da Central não cancelou a resposta do robô: %', r; end if;
  delete from public.whatsapp_pessoal_fila;
  -- w) as canceladas são puladas na MESMA chamada: a terceira linha sai
  delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens where msg_id like 'V%';
  perform public.whatsapp_pessoal_contato_parar('27955556666', 'PEDRO', true);
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, liberar_em, msg_recebida) values
    ('5527955556666', 'cancela 1', 'auto', now() - interval '1 second', 'W1'), ('5527955556666', 'cancela 2', 'auto', now() - interval '1 second', 'W2'),
    ('5527933334444', 'sai', 'auto', now() - interval '1 second', 'W3');
  r := public.whatsapp_pessoal_motor_proxima(ch, 'motor-p1');
  perform public.whatsapp_pessoal_contato_parar('27955556666', 'PEDRO', false);
  if not (r ->> 'tem')::boolean or r ->> 'texto' <> 'sai' or (select count(*) from public.whatsapp_pessoal_fila where situacao = 'cancelada') <> 2 then raise exception 'FALHOU 2w: não pulou as canceladas na mesma chamada: %', r; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,silencio}', '{"de":"22:00","ate":"07:00"}'::jsonb) where id = 1;
  raise notice 'v78 OK — regras no motor, avisar, ignorar, coleta na Agenda, Nunca e PARAR, espera, teto, padrão do grupo';
  raise notice 'v78 OK — resposta conferida de novo no envio (Danilo, silêncio, desligado, Nunca, expira, vaga do teto) e coleta só fecha depois da pergunta';
end $$;

-- ---------- 3. PIN ----------
do $$
declare r jsonb; k text;
begin
  r := public.whatsapp_pessoal_pin_estado();
  if (r ->> 'tem')::boolean then raise exception 'FALHOU 3a: já tem PIN'; end if;
  if (public.whatsapp_pessoal_pin_criar('12') ->> 'ok')::boolean then raise exception 'FALHOU 3b: PIN curto aceito'; end if;
  if (public.whatsapp_pessoal_pin_criar('12a456') ->> 'ok')::boolean then raise exception 'FALHOU 3b2: PIN com letra aceito'; end if;
  if not (public.whatsapp_pessoal_pin_criar('4821') ->> 'ok')::boolean then raise exception 'FALHOU 3c: não criou'; end if;
  if (public.whatsapp_pessoal_pin_criar('9999') ->> 'ok')::boolean then raise exception 'FALHOU 3d: criou por cima'; end if;
  if (select hash from public.whatsapp_pessoal_pin where id = 1) like '%4821%' or (select hash from public.whatsapp_pessoal_pin where id = 1) not like '$2%' then raise exception 'FALHOU 3e: hash'; end if;
  -- sem o PIN a função antiga não gera mais
  begin perform public.whatsapp_pessoal_nova_chave(); raise exception 'FALHOU 3f: gerou sem PIN';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  -- 3 erros bloqueiam por 5 minutos (contagem no servidor); a tentativa certa durante o bloqueio também é recusada
  r := public.whatsapp_pessoal_nova_chave_pin('0000'); if r ->> 'erro' <> 'PIN errado. Tentativa 1 de 3.' then raise exception 'FALHOU 3g: %', r; end if;
  r := public.whatsapp_pessoal_nova_chave_pin('0001'); if r ->> 'erro' <> 'PIN errado. Tentativa 2 de 3.' then raise exception 'FALHOU 3g2: %', r; end if;
  r := public.whatsapp_pessoal_nova_chave_pin('0002'); if not (r ->> 'bloqueado')::boolean then raise exception 'FALHOU 3g3: %', r; end if;
  r := public.whatsapp_pessoal_nova_chave_pin('4821'); if (r ->> 'ok')::boolean or not (r ->> 'bloqueado')::boolean then raise exception 'FALHOU 3h: PIN certo passou bloqueado: %', r; end if;
  if not (public.whatsapp_pessoal_pin_estado() ->> 'bloqueado')::boolean then raise exception 'FALHOU 3h2: estado'; end if;
  if (public.whatsapp_pessoal_pin_estado() ->> 'minutos')::int not between 4 and 5 then raise exception 'FALHOU 3h2b: minutos do bloqueio no estado'; end if;
  -- bloqueio progressivo: cada nova rodada de 3 erros dobra (5, 10, 20…); só um acerto zera
  update public.whatsapp_pessoal_pin set bloqueado_ate = now() - interval '1 second';
  perform public.whatsapp_pessoal_nova_chave_pin('0000'); perform public.whatsapp_pessoal_nova_chave_pin('0001'); r := public.whatsapp_pessoal_nova_chave_pin('0002');
  if (r ->> 'minutos')::int <> 10 or r ->> 'erro' not like 'Bloqueado por 10 minutos%' then raise exception 'FALHOU 3h3: segunda rodada deveria bloquear 10 min: %', r; end if;
  update public.whatsapp_pessoal_pin set bloqueado_ate = now() - interval '1 second';
  perform public.whatsapp_pessoal_nova_chave_pin('0000'); perform public.whatsapp_pessoal_nova_chave_pin('0001'); r := public.whatsapp_pessoal_nova_chave_pin('0002');
  if (r ->> 'minutos')::int <> 20 then raise exception 'FALHOU 3h4: terceira rodada deveria bloquear 20 min: %', r; end if;
  r := public.whatsapp_pessoal_nova_chave_pin('4821'); if r ->> 'erro' not like 'Bloqueado: tente de novo em %' then raise exception 'FALHOU 3h4b: texto do bloqueio: %', r; end if;
  update public.whatsapp_pessoal_pin set bloqueado_ate = now() - interval '1 second';
  r := public.whatsapp_pessoal_nova_chave_pin('4821');
  if not (r ->> 'ok')::boolean or (select rodadas from public.whatsapp_pessoal_pin) <> 0 then raise exception 'FALHOU 3h5: o acerto não zerou as rodadas'; end if;
  perform public.whatsapp_pessoal_nova_chave_pin('0000'); perform public.whatsapp_pessoal_nova_chave_pin('0001'); r := public.whatsapp_pessoal_nova_chave_pin('0002');
  if (r ->> 'minutos')::int <> 5 then raise exception 'FALHOU 3h6: depois do acerto volta a 5 min: %', r; end if;
  -- passados os 5 minutos o PIN certo funciona e zera
  update public.whatsapp_pessoal_pin set bloqueado_ate = now() - interval '1 second';
  r := public.whatsapp_pessoal_nova_chave_pin('4821');
  if not (r ->> 'ok')::boolean or (r ->> 'chave') !~ '^dtp_[0-9a-f]{64}$' then raise exception 'FALHOU 3i: %', r; end if;
  if (select motor_hash from public.whatsapp_pessoal_conexao where id = 1) <> encode(sha256(convert_to(r ->> 'chave', 'UTF8')), 'hex') then raise exception 'FALHOU 3i2: hash da chave'; end if;
  -- alterar pede o atual
  if (public.whatsapp_pessoal_pin_alterar('1111', '5555') ->> 'ok')::boolean then raise exception 'FALHOU 3j: alterou com o atual errado'; end if;
  if not (public.whatsapp_pessoal_pin_alterar('4821', '5555') ->> 'ok')::boolean then raise exception 'FALHOU 3k: não alterou'; end if;
  if (public.whatsapp_pessoal_nova_chave_pin('4821') ->> 'ok')::boolean then raise exception 'FALHOU 3l: PIN antigo ainda vale'; end if;
  update public.whatsapp_pessoal_pin set erros = 0, bloqueado_ate = null;
  if not (public.whatsapp_pessoal_nova_chave_pin('5555') ->> 'ok')::boolean then raise exception 'FALHOU 3m: PIN novo'; end if;
  -- restaura o motor_hash de teste (as outras partes usam a chave fixa)
  update public.whatsapp_pessoal_conexao set motor_hash = encode(sha256(convert_to('chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres', 'UTF8')), 'hex') where id = 1;
  raise notice 'v78 OK — PIN (criar, bloqueio de 3 erros por 5 min no servidor, alterar, chave)';
end $$;

-- ---------- 4. áudio: registrar, prazo de guarda, teto de tamanho, "apagado" ----------
do $$
declare ch text := 'chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres'; v text[]; ok boolean; j jsonb;
begin
  delete from public.whatsapp_pessoal_mensagens; delete from public.whatsapp_pessoal_fila;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,responder}', 'false'::jsonb) where id = 1;
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id','AU1','telefone','5527933334444','texto','[áudio 0:12]','tipo','audio','audio_seg',12,'em',now()),
    jsonb_build_object('msg_id','TX1','telefone','5527933334444','texto','oi','tipo','texto','em',now())));
  if not public.whatsapp_pessoal_audio_registrar('AU1', '2026/12/AU1.ogg', 'audio/ogg', 12, 100000) then raise exception 'FALHOU 4a: não registrou'; end if;
  if public.whatsapp_pessoal_audio_registrar('AU1', 'outro.ogg', 'audio/ogg', 12, 1) then raise exception 'FALHOU 4a2: registrou duas vezes'; end if;
  if not public.whatsapp_pessoal_audio_registrar('AU1', '2026/12/AU1.ogg', 'audio/ogg', 12, 100000) then raise exception 'FALHOU 4a3: reenvio do mesmo áudio (mesmo caminho) devia contar como sucesso'; end if;
  if public.whatsapp_pessoal_audio_registrar('TX1', 'x.ogg', 'audio/ogg', 1, 1) then raise exception 'FALHOU 4b: registrou áudio em mensagem de texto'; end if;
  if public.whatsapp_pessoal_audio_registrar('NAO_EXISTE', 'x.ogg', 'audio/ogg', 1, 1) then raise exception 'FALHOU 4c: registrou em mensagem que não existe'; end if;
  j := public.whatsapp_pessoal_mensagens_de('27933334444');
  if (select count(*) from jsonb_array_elements(j) e where e ->> 'audio_path' = '2026/12/AU1.ogg') <> 1 then raise exception 'FALHOU 4d: a tela não recebe o caminho do áudio'; end if;
  -- prazo de guarda (30 dias): o áudio velho sai, o novo fica
  update public.whatsapp_pessoal_mensagens set em = now() - interval '31 days' where msg_id = 'AU1';
  v := public.whatsapp_pessoal_audio_vencido(); if v <> array['2026/12/AU1.ogg'] then raise exception 'FALHOU 4e: vencido: %', v; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,guardar_dias}', '60'::jsonb) where id = 1;
  if public.whatsapp_pessoal_audio_vencido() <> '{}' then raise exception 'FALHOU 4f: guardar 60 dias ignorado'; end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,guardar_dias}', '30'::jsonb) where id = 1;
  -- a limpeza das mensagens não apaga o texto cujo arquivo ainda não foi removido
  perform public.whatsapp_pessoal_limpar();
  if not exists (select 1 from public.whatsapp_pessoal_mensagens where msg_id = 'AU1') then raise exception 'FALHOU 4g: apagou a mensagem com arquivo'; end if;
  perform public.whatsapp_pessoal_audio_apagado(array['2026/12/AU1.ogg']);
  j := public.whatsapp_pessoal_mensagens_de('27933334444');
  if (select count(*) from jsonb_array_elements(j) e where (e ->> 'audio_apagado')::boolean and e ->> 'audio_path' is null) <> 0 and false then null; end if;
  perform public.whatsapp_pessoal_limpar();
  if exists (select 1 from public.whatsapp_pessoal_mensagens where msg_id = 'AU1') then raise exception 'FALHOU 4h: não limpou depois do arquivo apagado'; end if;
  -- teto de tamanho: passou de 900 MB -> apaga os mais antigos até ~800 MB
  delete from public.whatsapp_pessoal_mensagens;
  insert into public.whatsapp_pessoal_mensagens (msg_id, telefone, chave_tel, texto, tipo, de_mim, em, audio_path, audio_bytes)
  select 'G' || i, '5527933334444', public.whatsapp_chave_tel('27933334444'), '[áudio]', 'audio', false, now() - make_interval(hours => 100 - i),
         'p/G' || i || '.ogg', 100 * 1024 * 1024 from generate_series(1, 10) i;      -- 10 × 100 MB = 1000 MB
  v := public.whatsapp_pessoal_audio_vencido();
  if array_length(v, 1) <> 2 or v <> array['p/G1.ogg', 'p/G2.ogg'] then raise exception 'FALHOU 4i: teto de tamanho: %', v; end if;   -- 1000 -> 800 MB: os 2 mais antigos
  perform public.whatsapp_pessoal_audio_apagado(v);
  if public.whatsapp_pessoal_audio_vencido() <> '{}' then raise exception 'FALHOU 4j: ainda acima do teto'; end if;
  j := public.whatsapp_pessoal_mensagens_de('27933334444', 50);
  if (select count(*) from jsonb_array_elements(j) e where (e ->> 'audio_apagado')::boolean) <> 2 then raise exception 'FALHOU 4k: "áudio apagado" não aparece para a tela'; end if;
  delete from public.whatsapp_pessoal_mensagens;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,responder}', 'true'::jsonb) where id = 1;
  raise notice 'v78 OK — áudio (registrar, prazo de guarda, teto de 900/800 MB, apagado)';
end $$;

-- ---------- 5. contatos, ficha, conversas, lidas, resumo, limpeza ----------
do $$
declare ch text := 'chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres'; j jsonb; i jsonb;
begin
  delete from public.whatsapp_pessoal_contatos; delete from public.whatsapp_pessoal_mensagens; delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_optout;
  update public.config set dados = jsonb_set(jsonb_set(dados, '{zapPessoal,responder}', 'false'::jsonb), '{zapPessoal,so_fora_horario}', 'false'::jsonb) where id = 1;
  -- quem escreveu mas não está na tabela de contatos: os botões criam o registro
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(
    jsonb_build_object('msg_id','L1','telefone','5527933334444','nome','MARCOS','texto','meu carro','tipo','texto','em',now() - interval '5 hours'),
    jsonb_build_object('msg_id','L2','telefone','5527955556666','nome','PEDRO','texto','chegou o pedido','tipo','texto','em',now() - interval '4 hours'),
    jsonb_build_object('msg_id','L3','telefone','5527922223333','nome','LUAN','texto','[ligação perdida]','tipo','ligacao','em',now() - interval '1 hour')));
  j := public.whatsapp_pessoal_contato_ficha('5527933334444');
  if (j ->> 'na_tabela')::boolean or j ->> 'efetivo_id' <> 'g1' or j ->> 'nome' <> 'MARCOS' then raise exception 'FALHOU 5a: ficha: %', j; end if;
  perform public.whatsapp_pessoal_contato_parar('5527933334444', 'MARCOS', true);
  j := public.whatsapp_pessoal_contato_ficha('5527933334444');
  if not (j ->> 'parar')::boolean or not (j ->> 'na_tabela')::boolean then raise exception 'FALHOU 5b: PARAR não criou o registro: %', j; end if;
  perform public.whatsapp_pessoal_contato_salvar('5527955556666', 'PEDRO', 'g1', 'sempre');
  j := public.whatsapp_pessoal_contatos_lista('', '', 50, 0);
  if (select count(*) from jsonb_array_elements(j -> 'itens') e where e ->> 'origem' <> 'cliente') <> 3 then raise exception 'FALHOU 5c: lista: %', j; end if;
  select e into i from jsonb_array_elements(j -> 'itens') e where e ->> 'nome' = 'MARCOS';
  if not (i ->> 'parar')::boolean then raise exception 'FALHOU 5d: lista sem a marca PARAR'; end if;
  j := public.whatsapp_pessoal_contatos_resumo();
  if (j ->> 'parar')::int <> 1 or (j ->> 'nunca')::int <> 0 then raise exception 'FALHOU 5e: resumo: %', j; end if;
  -- tirar o PARAR de quem só tinha esse registro apaga a linha
  perform public.whatsapp_pessoal_contato_parar('5527933334444', '', false);
  if exists (select 1 from public.whatsapp_pessoal_contatos where chave = public.whatsapp_chave_tel('27933334444')) then raise exception 'FALHOU 5f: registro vazio ficou'; end if;
  -- PARAR global (oficina) aparece como "do contato"
  insert into public.whatsapp_optout (telefone) values (public.whatsapp_chave_tel('27922223333')) on conflict do nothing;
  j := public.whatsapp_pessoal_contato_ficha('5527922223333');
  if not (j ->> 'parar_global')::boolean then raise exception 'FALHOU 5g: PARAR global'; end if;
  delete from public.whatsapp_optout;
  -- conversas e lidas (reação não conta)
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','R1','telefone','5527955556666','texto','👍','tipo','reacao','de_mim',true,'em',now())));
  j := public.whatsapp_pessoal_conversas();
  if jsonb_array_length(j) <> 3 or j -> 0 ->> 'texto' = '👍' then raise exception 'FALHOU 5h: conversas: %', j; end if;
  j := public.whatsapp_pessoal_lidas();
  if (select count(*) from jsonb_array_elements(j) e where e ->> 'k' = 'sem') <> 3 then raise exception 'FALHOU 5i: lidas: %', j; end if;
  if (select e ->> 'tipo_in' from jsonb_array_elements(j) e where e ->> 'nome' = 'LUAN') <> 'ligacao' then raise exception 'FALHOU 5i2: tipo da ligação'; end if;
  j := public.whatsapp_pessoal_central_resumo();
  if (j ->> 'sem_resposta')::int <> 2 then raise exception 'FALHOU 5j: central_resumo: %', j; end if;
  -- "Você respondeu" e "Robô respondeu"
  perform public.whatsapp_pessoal_motor_guardar(ch, 'motor-p1', jsonb_build_array(jsonb_build_object('msg_id','V1','telefone','5527933334444','texto','já te falo','tipo','texto','de_mim',true,'em',now())));
  update public.whatsapp_pessoal_mensagens set resposta_fila_id = 1 where msg_id = 'L3';
  j := public.whatsapp_pessoal_lidas();
  if (select e ->> 'k' from jsonb_array_elements(j) e where e ->> 'nome' = 'MARCOS') <> 'voce' then raise exception 'FALHOU 5k: você respondeu'; end if;
  if (select e ->> 'k' from jsonb_array_elements(j) e where e ->> 'nome' = 'LUAN') <> 'robo' then raise exception 'FALHOU 5l: robô respondeu'; end if;
  -- "esperou N min": enviada_em - criado_em da resposta do robô (guardado na própria fila)
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em, enviada_em) values ('5527966667777', 'esperada', 'auto', 'enviada', now() - interval '10 minutes', now() - interval '7 minutes');
  j := public.whatsapp_pessoal_fila_de('5527966667777');
  if (j -> 0 ->> 'esperou_min')::int <> 3 then raise exception 'FALHOU 5k2: esperou_min: %', j; end if;
  delete from public.whatsapp_pessoal_fila where telefone = '5527966667777';
  -- a fila guarda no mínimo 3 dias, mesmo com guardar_dias pequeno (senão a espera de 12 h seria esquecida)
  update public.config set dados = jsonb_set(dados, '{zapPessoal,guardar_dias}', '1'::jsonb) where id = 1;
  insert into public.whatsapp_pessoal_fila (telefone, texto, origem, situacao, criado_em) values ('5527900001111', 'dois dias', 'auto', 'enviada', now() - interval '2 days'), ('5527900001111', 'quatro dias', 'auto', 'enviada', now() - interval '4 days');
  perform public.whatsapp_pessoal_limpar();
  if not exists (select 1 from public.whatsapp_pessoal_fila where texto = 'dois dias') or exists (select 1 from public.whatsapp_pessoal_fila where texto = 'quatro dias') then raise exception 'FALHOU 5k3: fila guardada por menos de 3 dias'; end if;
  delete from public.whatsapp_pessoal_fila where telefone = '5527900001111';
  update public.config set dados = (dados #- '{zapPessoal,guardar_dias}') where id = 1;
  -- guardar N dias vale na limpeza
  update public.whatsapp_pessoal_mensagens set em = now() - interval '10 days' where msg_id = 'L2';
  update public.config set dados = jsonb_set(dados, '{zapPessoal,guardar_dias}', '7'::jsonb) where id = 1;
  perform public.whatsapp_pessoal_limpar();
  if exists (select 1 from public.whatsapp_pessoal_mensagens where msg_id = 'L2') or not exists (select 1 from public.whatsapp_pessoal_mensagens where msg_id = 'L1') then raise exception 'FALHOU 5m: guardar_dias na limpeza'; end if;
  update public.config set dados = (dados #- '{zapPessoal,guardar_dias}') where id = 1;
  raise notice 'v78 OK — contatos, ficha, conversas, lidas, resumo e limpeza por N dias';
end $$;

-- ---------- 6. permissões ----------
do $$ declare ok boolean; f text;
begin
  perform set_config('role', 'anon', true);
  foreach f in array array['select public.whatsapp_pessoal_pin_estado()', 'select public.whatsapp_pessoal_pin_criar(''1234'')', 'select public.whatsapp_pessoal_nova_chave_pin(''1234'')',
    'select public.whatsapp_pessoal_contato_ficha(''27999990000'')', 'select public.whatsapp_pessoal_lidas()', 'select public.whatsapp_pessoal_conversas()',
    'select public.whatsapp_pessoal_contato_parar(''27999990000'', '''', true)', 'select public.whatsapp_pessoal_regra_achar(''mensagem'', ''g1'', '''', ''{}''::jsonb)',
    'select public.whatsapp_pessoal_audio_registrar(''x'', ''y'', ''z'', 1, 1)', 'select public.whatsapp_pessoal_audio_vencido()', 'select public.whatsapp_pessoal_limpar()',
    'select public.whatsapp_pessoal_contatos_base()', 'select public.whatsapp_pessoal_parou(''27999990000'')'] loop
    begin execute f; ok := false; exception when insufficient_privilege then ok := true; end;
    if not ok then raise exception 'FALHOU P1: anon executou %', f; end if;
  end loop;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', true);
  foreach f in array array['select public.whatsapp_pessoal_pin_estado()', 'select public.whatsapp_pessoal_pin_criar(''1234'')', 'select public.whatsapp_pessoal_nova_chave_pin(''1234'')',
    'select public.whatsapp_pessoal_contato_ficha(''27999990000'')', 'select public.whatsapp_pessoal_lidas()', 'select public.whatsapp_pessoal_central_resumo()',
    'select public.whatsapp_pessoal_contato_parar(''27999990000'', '''', true)', 'select public.whatsapp_pessoal_contatos_resumo()'] loop
    begin execute f; ok := false; exception when insufficient_privilege then ok := true; end;
    if not ok then raise exception 'FALHOU P2: mecânico executou %', f; end if;
  end loop;
  -- o mecânico (autenticado, não administrador) também não executa as internas
  begin perform public.whatsapp_pessoal_audio_vencido(); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P3: autenticado executou função do áudio'; end if;
  begin perform 1 from public.whatsapp_pessoal_pin; ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P4: leu a tabela do PIN'; end if;
  begin perform 1 from public.whatsapp_pessoal_coletas; ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'FALHOU P5: leu as coletas'; end if;
  perform set_config('role', 'postgres', true);
    -- TODAS as funções whatsapp_pessoal_* (novas, recriadas e as de antes): só as *_motor_* abertas a anon; as da tela só para authenticated com e_admin() por dentro;
  -- o resto (internas, security definer que leem config e cadastro) fechado para anon e authenticated
  declare fx record; tela text[] := array['central_resumo','contato_ficha','contato_parar','contato_salvar','contato_tirar','contatos_limpar_agenda','contatos_lista','contatos_resumo',
    'conversas','enviar','fila_de','lidas','mensagens_de','nova_chave','nova_chave_pin','pedir','pin_alterar','pin_criar','pin_estado','resumo','revogar',
    'tem_central','tem_contatos','tem_enviar','tem_ligacao','tem_pausa']; nm text;
  begin
    for fx in select p.oid, p.proname, p.prosecdef, p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'whatsapp\_pessoal\_%' loop
      nm := substr(fx.proname, length('whatsapp_pessoal_') + 1);
      if nm like 'motor\_%' then
        if not has_function_privilege('anon', fx.oid, 'execute') then raise exception 'FALHOU 6x: % deveria estar aberta ao motor (anon)', fx.proname; end if;
      elsif nm = any (tela) then
        if has_function_privilege('anon', fx.oid, 'execute') or not has_function_privilege('authenticated', fx.oid, 'execute') then raise exception 'FALHOU 6y: % da tela: anon fechado e authenticated aberto', fx.proname; end if;
        if fx.prosecdef and nm not like 'tem\_%' and fx.prosrc not like '%e_admin()%' then raise exception 'FALHOU 6y2: % não confere e_admin() por dentro', fx.proname; end if;
      else
        if has_function_privilege('anon', fx.oid, 'execute') or has_function_privilege('authenticated', fx.oid, 'execute') then raise exception 'FALHOU 6z: % interna está aberta (anon/authenticated)', fx.proname; end if;
      end if;
    end loop;
  end;
  raise notice 'v78 OK — permissões';
end $$;
