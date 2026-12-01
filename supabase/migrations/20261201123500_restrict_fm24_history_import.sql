REVOKE ALL ON FUNCTION public.apply_fm24_history_import(uuid, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_fm24_history_import(uuid, jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.apply_fm24_history_import(uuid, jsonb, text) TO authenticated;
