-- Concurso Inicial: ajustes apontados pela checagem de segurança do Supabase.
alter function concurso_wilson(numeric, numeric) set search_path = public;
revoke execute on function concurso_corrigir_resposta() from public, anon, authenticated;
revoke execute on function concurso_eh_curador() from public, anon;
grant execute on function concurso_eh_curador() to authenticated;
