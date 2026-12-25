-- The partner's key when Supabase runs it. It is made here and stays in the project's vault, so nobody handles the secret.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'partner_seed', 'The secret half of the partner''s key');
select vault.create_secret('1', 'partner_key_id', 'Raised with every new key');

-- What the function `partner` reads when it starts. Only the project's own secret key may call it.
create function public.partner_settings() returns json
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select json_object_agg(name, decrypted_secret)
  from vault.decrypted_secrets
  where name in ('partner_seed', 'partner_key_id', 'partner_token_sha256')
$$;

revoke execute on function public.partner_settings() from public, anon, authenticated;
grant execute on function public.partner_settings() to service_role;
