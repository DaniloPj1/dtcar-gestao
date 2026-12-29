-- DTCar Gestão — v107 (29/12/2026, pedido do Danilo): COMISSÃO IGUAL NO NAVEGADOR E NO PROGRAMA DO PC.
-- Pode rodar mais de uma vez (a segunda rodada não muda nada). Não altera nem apaga nenhum dado que já existe.
--
-- O problema: percentual, valor digitado e serviço desmarcado na tela de Comissão ficavam guardados só no aparelho
-- (localStorage), e a O.S. puxada de outra quinzena nem isso. O que ele mexia no navegador não aparecia no programa do PC.
--
-- Tabela comissao_ajustes: uma linha por quinzena + mecânico + serviço, com o que foi mexido ANTES de lançar:
--   pct    = percentual digitado (null = vale o da matriz);   fora = serviço desmarcado;   puxado = trazido de outra quinzena.
-- É rascunho: quem grava a comissão de verdade continua sendo a comissao_lancar (v61/v86), com todas as travas dela.
-- Só o administrador lê e grava, como as comissões. Sem chave estrangeira: sobra de serviço apagado não atrapalha nada.
create table if not exists public.comissao_ajustes (
  id uuid primary key default gen_random_uuid(),
  inicio date not null,                -- primeiro dia da quinzena
  funcionario_id uuid not null,
  item_id uuid not null,               -- serviço da O.S. (os_itens)
  pct numeric check (pct is null or (pct >= 0 and pct <= 100)),
  fora boolean not null default false,
  puxado boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (inicio, funcionario_id, item_id)
);
create index if not exists comissao_ajustes_atualizado on public.comissao_ajustes (atualizado_em);
drop trigger if exists comissao_ajustes_toca on public.comissao_ajustes;
create trigger comissao_ajustes_toca before update on public.comissao_ajustes for each row execute function public.toca_atualizado();
drop trigger if exists comissao_ajustes_exclusao on public.comissao_ajustes;
create trigger comissao_ajustes_exclusao after delete on public.comissao_ajustes for each row execute function public.registra_exclusao();

alter table public.comissao_ajustes enable row level security;
revoke all on public.comissao_ajustes from anon;
grant select, insert, update, delete on public.comissao_ajustes to authenticated;
drop policy if exists comissao_ajustes_admin on public.comissao_ajustes;
create policy comissao_ajustes_admin on public.comissao_ajustes for all to authenticated using (public.e_admin()) with check (public.e_admin());

-- backup: a restauração passa a aceitar comissao_ajustes (resto igual ao v91)
do $$
declare fonte text; novo text;
begin
  select pg_get_functiondef(p.oid) into fonte from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'restaurar_tabela';
  if fonte is null then raise exception 'restaurar_tabela não existe: rode os SQL anteriores antes do v107.'; end if;
  if position('''comissao_ajustes''' in fonte) > 0 then return; end if;
  novo := replace(fonte, '''veiculo_figuras'')', '''veiculo_figuras'', ''comissao_ajustes'')');
  if novo = fonte then raise exception 'não achei a lista de tabelas de restaurar_tabela: confira o v107 à mão.'; end if;
  execute novo;
end $$;
revoke all on function public.restaurar_tabela(text, jsonb) from public, anon;
grant execute on function public.restaurar_tabela(text, jsonb) to authenticated;
notify pgrst, 'reload schema';
