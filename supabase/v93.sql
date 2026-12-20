-- DTCar Gestão — v93 (20/12/2026, pedido do Danilo): "MEUS SERVIÇOS" DO APP = ESPELHO DA COMISSÃO, SEM VALOR.
-- O mecânico passa a ver, no app, a mesma lista de carros que a aba Comissão do sistema mostra para ele na quinzena
-- (inclusive o que o Danilo colocou no nome dele pelo "Puxar O.S." e o que o técnico da O.S. recebe sozinho, v82),
-- mas SEM preço, percentual, mão de obra nem total: só o que foi feito e se já foi lançado (pago).
--   * meus_servicos_quinzena(p_inicio, p_fim): security definer (o mecânico não lê as tabelas da comissão), acha o funcionário
--     do login atual (funcionarios.perfil_id = auth.uid()) e reaproveita a comissao_quinzena (v86), devolvendo por item
--     { os_numero, ordem_id, placa, descricao, fim, ja, automatico, dividido_com }. Sem ficha de funcionário: lista vazia.
--     "automatico" vem do apontamento (v82): verdadeiro quando o serviço entrou sozinho pelo técnico da O.S.
-- Só enxerga a PRÓPRIA lista (o funcionário é sempre o do login; não há parâmetro de pessoa). Não cria tabela nem coluna
-- (backup, réplica, exclusões e espelho: nada a mudar). Antes e depois da virada: igual; o app funciona sem esta função
-- (api.meusServicos devolve null e a tela mostra a lista antiga de apontamentos). Idempotente.

create or replace function public.meus_servicos_quinzena(p_inicio date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_func uuid;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  select f.id into v_func from public.funcionarios f where f.perfil_id = auth.uid() order by f.criado_em nulls last limit 1;
  if v_func is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'os_numero', (i->>'os_numero')::int, 'ordem_id', i->>'ordem_id', 'placa', i->>'placa', 'descricao', i->>'descricao',
             'fim', i->>'fim', 'ja', coalesce((i->>'ja_lancado')::boolean, false),
             'automatico', coalesce((select a.automatico from public.servico_apontamentos a
                                      where a.perfil_id = auth.uid() and a.situacao = 'finalizado' and a.fim is not null
                                        and (i->>'item_id')::uuid = any (a.itens_executados)
                                      order by a.fim desc limit 1), false),
             'dividido_com', coalesce(i->>'dividido_com', ''))
           order by (i->>'os_numero')::int, i->>'descricao')
      from jsonb_array_elements(public.comissao_quinzena(p_inicio, p_fim, v_func)) f,
           jsonb_array_elements(f->'itens') i
  ), '[]'::jsonb);
end $$;
revoke all on function public.meus_servicos_quinzena(date, date) from public, anon;
grant execute on function public.meus_servicos_quinzena(date, date) to authenticated;
