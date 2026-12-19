-- DTCar Gestão — v91 (19/12/2026, revisão de 19/12 item 2.8): FOTOS DOS CARROS FORA DA CONFIG.
-- Pode rodar mais de uma vez (a segunda rodada não muda nada).
--
-- O problema: a foto que o Danilo põe à mão no cartão da O.S. (aba Ordens de serviço no PC, "Adicionar foto") ficava em
-- config.dados.figurasVeiculo — { placa: foto JPEG em base64 }. Com 19 carros já eram 456 KB numa linha que o sistema baixa a
-- CADA abertura (52 mil leituras), que entra no backup, no banco do PC e no agente_ajustes. A segunda maior chave da config tem 2,6 KB.
--
-- O que muda:
--  1) Tabela nova public.veiculo_figuras (placa única → foto). Só a aba de O.S. do PC lê, e guarda uma cópia no aparelho.
--     Mesma regra da config: a equipe toda lê; só o administrador grava (a tela já só mostra "Adicionar foto" para ele).
--     Tem atualizado_em (gatilho toca_atualizado) e registro de exclusão (registra_exclusao): entra no banco do PC (js/replica.js),
--     no backup e na restauração (restaurar_tabela). Fica FORA da cópia de leitura por e-mail (foto não serve lá).
--     Período de transição: PRESERVADA, não entra em espelho_legado_zerar() (não existe no sistema antigo, sem chave estrangeira).
--  2) Copia as fotos que estão na config para a tabela (sem passar por cima de foto que já esteja na tabela).
--  3) ETAPA FINAL: tira a chave figurasVeiculo da config — é o que faz cada abertura baixar 450 KB a menos.
--     Só roda DEPOIS de o site novo estar no ar (PR "Figuras dos carros fora da config (v91)" mesclado): o site novo lê da tabela
--     e, se a tabela estiver vazia ou o v91 não tiver rodado, cai para a config. Antes de apagar, confere que TODA placa da config
--     está na tabela; se faltar alguma, para com erro e não apaga nada.
--     Se algum computador com o site antigo (sem atualizar) gravar a foto na config de novo, rodar o v91 outra vez resolve.
-- Antes e depois da virada do período de transição o comportamento é o mesmo.

-- 1) tabela
create table if not exists public.veiculo_figuras (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique,          -- placa normalizada (normPlaca: maiúsculas, sem traço)
  foto text not null,                  -- data:image/jpeg;base64,… (reduzida na tela para no máximo 420×280)
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists veiculo_figuras_atualizado on public.veiculo_figuras (atualizado_em);
drop trigger if exists veiculo_figuras_toca on public.veiculo_figuras;
create trigger veiculo_figuras_toca before update on public.veiculo_figuras for each row execute function public.toca_atualizado();
drop trigger if exists veiculo_figuras_exclusao on public.veiculo_figuras;
create trigger veiculo_figuras_exclusao after delete on public.veiculo_figuras for each row execute function public.registra_exclusao();

alter table public.veiculo_figuras enable row level security;
revoke all on public.veiculo_figuras from anon;
grant select, insert, update, delete on public.veiculo_figuras to authenticated;
drop policy if exists veiculo_figuras_ler on public.veiculo_figuras;
create policy veiculo_figuras_ler on public.veiculo_figuras for select to authenticated using (public.e_membro());
drop policy if exists veiculo_figuras_gravar on public.veiculo_figuras;
create policy veiculo_figuras_gravar on public.veiculo_figuras for all to authenticated using (public.e_admin()) with check (public.e_admin());

-- backup: a restauração passa a aceitar veiculo_figuras (resto igual ao v62)
do $$
declare fonte text; novo text;
begin
  select pg_get_functiondef(p.oid) into fonte from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'restaurar_tabela';
  if fonte is null then raise exception 'restaurar_tabela não existe: rode os SQL anteriores antes do v91.'; end if;
  if position('''veiculo_figuras''' in fonte) > 0 then return; end if;   -- já aceita: nada a fazer
  novo := replace(fonte, '''obd_leituras'')', '''obd_leituras'', ''veiculo_figuras'')');
  if novo = fonte then raise exception 'não achei a lista de tabelas de restaurar_tabela: confira o v91 à mão.'; end if;
  execute novo;
end $$;
revoke all on function public.restaurar_tabela(text, jsonb) from public, anon;
grant execute on function public.restaurar_tabela(text, jsonb) to authenticated;

-- 2) copia as fotos da config para a tabela (foto que já está na tabela fica como está)
insert into public.veiculo_figuras (placa, foto)
  select f.key, f.value #>> '{}'
    from public.config c, jsonb_each(case when jsonb_typeof(c.dados -> 'figurasVeiculo') = 'object' then c.dados -> 'figurasVeiculo' else '{}'::jsonb end) f
   where c.id = 1 and jsonb_typeof(f.value) = 'string' and coalesce(f.value #>> '{}', '') <> '' and btrim(f.key) <> ''
  on conflict (placa) do nothing;

-- 3) ETAPA FINAL (só com o site novo no ar): tira figurasVeiculo da config, depois de conferir que todas as placas estão na tabela
do $$
declare faltam int;
begin
  select count(*) into faltam
    from public.config c, jsonb_each(case when jsonb_typeof(c.dados -> 'figurasVeiculo') = 'object' then c.dados -> 'figurasVeiculo' else '{}'::jsonb end) f
   where c.id = 1 and jsonb_typeof(f.value) = 'string' and coalesce(f.value #>> '{}', '') <> '' and btrim(f.key) <> ''
     and not exists (select 1 from public.veiculo_figuras v where v.placa = f.key);
  if faltam > 0 then raise exception 'v91: % foto(s) da config não chegaram à tabela veiculo_figuras; nada foi apagado da config.', faltam; end if;
  update public.config set dados = dados - 'figurasVeiculo', atualizado_em = now() where id = 1 and dados ? 'figurasVeiculo';
end $$;
