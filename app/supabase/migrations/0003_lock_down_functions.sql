-- Aileen: tighten function permissions (Supabase security advisor)
alter function public.touch_updated_at() set search_path = public;

-- Trigger functions: never callable over the API
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.link_customer_profile() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;

-- Payment-lock check: server only (called with the service role in src/lib/access.ts)
revoke execute on function public.gallery_is_unlocked(uuid) from public, anon, authenticated;
grant execute on function public.gallery_is_unlocked(uuid) to service_role;

-- RLS helpers: signed-in users need these for policies; anon does not
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.my_customer_id() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.my_customer_id() to authenticated, service_role;
