-- v92 — Fim do espelho do OS Oficina (19/12/2026)
-- O espelho do sistema antigo existiu de 27/10 a 02/11/2026 (cfg.espelhoLegado = false desde a virada).
-- A tela Sistema › Importar saiu do site; estas duas funções ficaram sem quem as chame. A primeira APAGAVA
-- cadastros, O.S., recibos, vendas e estoque para recarregar o backup do OS Oficina: tirá-la do banco elimina
-- o risco de um apagamento por engano (ou por alguém com o login, chamando a função direto).
-- Conferido em produção antes: nenhuma outra função, gatilho, view ou agendamento (cron) chama as duas.
-- NÃO mexe em dados: cfg.espelhoLegado e cfg.ultimoEspelho ficam na config como registro histórico;
-- o campo "legado" das O.S. herdadas (checkin.legado) continua e segue em uso (filtro "herdadas", recibo, painel).
-- A sincronizar_alteracao_os (v15) continua igual: só confere a carga quando a alteração traz o campo "espelho",
-- que o site deixou de mandar.
-- Pode rodar mais de uma vez.

drop function if exists public.espelho_legado_zerar();
drop function if exists public.importar_legado(text, jsonb, boolean);
