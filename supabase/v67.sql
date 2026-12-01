-- v67 (01/12/2026): A TELA SISTEMA › WHATSAPP VOLTA A ABRIR (permissão da coluna "grupos" que faltou no v65).
--
-- Sintoma na oficina: a tela do WhatsApp mostrava "Falta rodar o supabase/v22.sql no Supabase" e não mostrava mais a
-- situação da conexão — mesmo com o v22 rodado desde 03/11/2026 e com todas as tabelas no lugar.
--
-- Causa: desde o v24 a tela não lê a tabela whatsapp_conexao inteira, só as colunas liberadas uma a uma
-- (grant select (coluna)), porque o resumo da chave do motor (motor_hash) nunca pode sair. Cada versão que acrescentou
-- coluna lida pela tela liberou a sua: v25 (regras, proximo_envio), v32 (alertas, alerta_telefone, vigiado_em),
-- v36 (avisos, resumo_em). O v65 criou a coluna "grupos" e a tela passou a pedi-la, mas o grant não foi junto.
-- O banco então recusa a consulta inteira com "permission denied for table whatsapp_conexao" — mensagem que não fala
-- em coluna nem em "grupos", então o js/api.js não caía na consulta reserva e mostrava o aviso errado, do v22.
--
-- Só concede leitura de uma coluna que a própria tela já mostra. A política de linha continua a mesma (whatsapp_conexao_ler,
-- só administrador), motor_hash segue fora, e nada é lido ou alterado em O.S., estoque, financeiro ou cadastro.
-- Antes e depois da virada do período de transição o comportamento é o mesmo. Idempotente.

grant select (grupos) on public.whatsapp_conexao to authenticated;
