-- v95 — Caixa pessoal do Danilo (danilo.pj1@hotmail.com) como SEGUNDA conta de e-mail, só leitura (pedido de 21/12/2026).
-- A conta 1 continua sendo a da oficina (tudo igual). A conta 2 usa as mesmas tabelas com id = 2, entra só com a permissão de LER
-- (Mail.Read) e a função "email" só deixa conectar, desconectar, buscar e ler nela. Seguro rodar mais de uma vez.
alter table public.email_conexao drop constraint if exists email_conexao_id_check;
alter table public.email_conexao add constraint email_conexao_id_check check (id in (1, 2));
alter table public.email_token drop constraint if exists email_token_id_check;
alter table public.email_token add constraint email_token_id_check check (id in (1, 2));
insert into public.email_conexao (id, ligado) values (2, true) on conflict (id) do nothing;
