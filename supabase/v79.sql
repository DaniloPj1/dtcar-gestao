-- v79 (08/12/2026, pedido do Danilo): TRAVA DE GASTO DO JARVIS nas consultas de placa e de CPF (função "jarvis-consulta").
-- O Jarvis (programa do PC do Danilo) consulta placa e CPF só pela função "jarvis-consulta", com chave própria. Esta tabela
-- conta as consultas PAGAS que ele pediu no dia: a função reserva uma linha antes de chamar a API paga e recusa quando o dia
-- chegou em JARVIS_LIMITE_DIA (padrão 10). Não guarda placa, CPF nem nome: só o dia, a hora e se foi placa ou CPF.
--
-- Quem grava e lê é só a função, com a chave de servidor (nenhuma política: ninguém pela tela). O papel agente_leitura não lê.
-- Log operacional (como placa_consultas): FORA do backup, do banco do PC e da restauração.
-- Período de transição: a tabela é PRESERVADA, não entra em espelho_legado_zerar() (não existe no sistema antigo e não tem
-- chave estrangeira para clientes nem veículos). Apagar as linhas só libera mais consultas no dia. Idempotente.

create table if not exists public.jarvis_consultas (
  id bigserial primary key,
  acao text not null check (acao in ('placa', 'cpf')),
  em timestamptz not null default now()
);
create index if not exists jarvis_consultas_dia on public.jarvis_consultas (em);

alter table public.jarvis_consultas enable row level security;
revoke all on public.jarvis_consultas from public, anon, authenticated;
grant all on public.jarvis_consultas to service_role;
grant usage, select on sequence public.jarvis_consultas_id_seq to service_role;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'agente_leitura') then
    execute 'revoke all on public.jarvis_consultas from agente_leitura';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- GRAVAÇÕES DO JARVIS (08/12/2026): orçamento (só enquanto é orçamento) e agendamento, pela mesma função "jarvis-consulta".
-- A função orcamento_salvar (v52) exige um usuário logado administrador ou consultor (e_gestor) e grava o nome dele no
-- orçamento. O Jarvis não tem login: esta função, só da chave de servidor (service_role), confere que o orçamento ainda é
-- orçamento (elaboracao ou enviado) e chama a orcamento_salvar "como" o primeiro administrador ativo, só dentro da transação.
-- Aprovar (virar O.S.), recusar e excluir não passam por aqui. A situação nunca é mudada: orçamento novo nasce em elaboracao e o
-- existente mantém a que tem. O histórico das gravações do Jarvis vai para agente_acoes (ferramenta "jarvis:…"): nada de tabela nova.
create or replace function public.jarvis_orcamento_salvar(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid; v_sit text;
begin
  if coalesce(auth.role(), current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Só a função jarvis-consulta pode chamar isto.';
  end if;
  if nullif(p->>'id', '') is not null then
    select situacao into v_sit from public.orcamentos where id = (p->>'id')::uuid;
    if v_sit is null then raise exception 'Orçamento não encontrado.'; end if;
    if v_sit not in ('elaboracao', 'enviado') then
      raise exception 'Orçamento % não é mais orçamento (situação: %): o Jarvis só lê.', coalesce(p->>'numero', ''), v_sit;
    end if;
  end if;
  p := jsonb_set(p, '{situacao}', to_jsonb(coalesce(v_sit, 'elaboracao')));
  select id into v_uid from public.perfis where papel = 'admin' and ativo order by criado_em limit 1;
  if v_uid is null then raise exception 'Não há administrador ativo para registrar o orçamento.'; end if;
  perform set_config('request.jwt.claim.sub', v_uid::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  return public.orcamento_salvar(p);
end $$;
revoke all on function public.jarvis_orcamento_salvar(jsonb) from public, anon, authenticated;
grant execute on function public.jarvis_orcamento_salvar(jsonb) to service_role;

-- a função grava o agendamento e o histórico com a chave de servidor (idempotente; no Supabase o service_role já costuma ter)
grant select, insert on public.agente_acoes to service_role;
grant select, insert on public.agendamentos to service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- ENVIOS DO JARVIS (08/12/2026): WhatsApp e e-mail com TRAVA DE APROVAÇÃO, pela função "jarvis-consulta".
-- Cada envio tem uma linha aqui: a prévia (destinatário, texto, anexos, avisos), o resumo (sha256) do conteúdo, o código de
-- uso único que só a tela do Danilo mostra (guardado só como sha256), a hora da aprovação, o que saiu e o resultado.
-- A linha é também a auditoria do envio. Só a função lê e grava (chave de servidor); ninguém pela tela; o papel agente_leitura não lê.
-- Guarda telefone e texto da mensagem: log operacional (como email_envios), FORA do backup, do banco do PC e da restauração.
-- Período de transição: PRESERVADA, não entra em espelho_legado_zerar() (não existe no sistema antigo, sem chave estrangeira).
create table if not exists public.jarvis_envios (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  canal text not null check (canal in ('whatsapp', 'email')),
  pedido text not null default '',
  solicitacao jsonb not null,                       -- os argumentos exatos que serão usados no envio
  previa jsonb not null,                            -- a prévia que o Danilo viu (destinatário, texto, anexos, avisos)
  destino_origem text not null check (destino_origem in ('cadastro', 'digitado')),   -- digitado = número/e-mail que o Danilo ditou
  hash text not null,                               -- sha256 do conteúdo; o envio só sai se continuar igual
  codigo_hash text not null,                        -- sha256 do código de aprovação (o código em si nunca fica guardado)
  tentativas int not null default 0,
  status text not null default 'previa' check (status in ('previa', 'aprovado', 'enviando', 'enviado', 'falhou', 'recusado', 'expirado')),
  aprovado_em timestamptz,
  enviado_em timestamptz,
  resultado jsonb
);
create index if not exists jarvis_envios_dia on public.jarvis_envios (enviado_em);
alter table public.jarvis_envios enable row level security;
revoke all on public.jarvis_envios from public, anon, authenticated;
grant all on public.jarvis_envios to service_role;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'agente_leitura') then
    execute 'revoke all on public.jarvis_envios from agente_leitura';
  end if;
end $$;
