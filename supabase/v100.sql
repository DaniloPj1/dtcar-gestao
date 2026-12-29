-- DTCar Gestão — v100 (23/12/2026, pedido do Danilo): PRODUTOS E SERVIÇOS SÓ EM CAIXA ALTA.
-- A tela já grava a descrição em maiúsculas (js/maiusculas.js); aqui o BANCO garante o mesmo para o que chega por fora dela:
-- conector do Claude, Jarvis, app do celular, entrada de nota e programa do PC com tela antiga.
-- Vale para a descrição em: produtos (produto, serviço e terceiro), os_itens, orcamento_itens, venda_itens e pre_notas_itens.
--   * mesma regra do MAIUSC(): maiúsculas com acento certo, espaço sobrando sai.
--   * só mexe na linha que for incluída ou que tiver a descrição gravada de novo: o que já está gravado NÃO é alterado por este SQL.
--   * não toca em preço, quantidade, estoque nem total. Fora da regra: reclamação, observações, agenda e mensagens ao cliente.
-- Sem tabela nem coluna nova (backup, réplica do PC, exclusões: nada a mudar). Idempotente. Desfazer: drop trigger descricao_maiuscula
-- nas 5 tabelas. Teste: bash teste/teste_v100.sh

create or replace function public.descricao_maiuscula()
returns trigger language plpgsql set search_path = public as $$
begin
  new.descricao := upper(btrim(regexp_replace(new.descricao, '\s+', ' ', 'g')));
  return new;
end $$;
revoke execute on function public.descricao_maiuscula() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['produtos', 'os_itens', 'orcamento_itens', 'venda_itens', 'pre_notas_itens'] loop
    execute format('drop trigger if exists descricao_maiuscula on public.%I', t);
    execute format('create trigger descricao_maiuscula before insert or update of descricao on public.%I for each row execute function public.descricao_maiuscula()', t);
  end loop;
end $$;
