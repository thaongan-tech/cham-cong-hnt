-- Supabase mới không tự cấp quyền cho bảng tạo bằng SQL. Quyền xem/sửa từng dòng vẫn do RLS quyết định.
-- Bảng tổng hợp tháng tuân theo RLS của người xem
alter view v_month set (security_invoker = true);
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
-- Hàm nội bộ: nhân viên không được gọi trực tiếp
revoke execute on function mark_absent(date), recompute_day(uuid, date) from public, anon, authenticated;
