-- v75 (07/12/2026): corrige "Gerar chave do robô" da linha pessoal (Sistema › WhatsApp › Meu número).
-- O erro era "function gen_random_bytes(integer) does not exist": no Supabase o pgcrypto fica no esquema "extensions",
-- fora do search_path (public) da função. A chave agora sai de dois UUID aleatórios, como a do motor da oficina (v24):
-- 64 caracteres hexadecimais depois de "dtp_", o mesmo formato que o motor e o configurar_pessoal.sh conferem.
-- Só recria a função (idempotente). Não mexe em dado nenhum e não muda a chave que já existir.
create or replace function public.whatsapp_pessoal_nova_chave() returns text
language plpgsql security definer set search_path = public as $$
declare v_chave text;
begin
  if not public.e_admin() then raise exception 'Só o administrador gera a chave do motor.' using errcode = '42501'; end if;
  v_chave := 'dtp_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.whatsapp_pessoal_conexao
     set motor_hash = encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'), motor_chave_em = now(), atualizado_em = now()
   where id = 1;
  return v_chave;
end $$;
revoke all on function public.whatsapp_pessoal_nova_chave() from public, anon;
grant execute on function public.whatsapp_pessoal_nova_chave() to authenticated;
