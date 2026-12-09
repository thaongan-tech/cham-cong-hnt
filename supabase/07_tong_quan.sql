-- Thêm (09/12/2026): chốt công tháng chặt hơn, trang tổng quan hôm nay, tên trong Excel lương cũ,
-- báo cho quản lý khi có đơn mới hoặc nhân viên chưa vào ca. Chạy được nhiều lần.

-- ---------- 1. Chốt công: tháng đã chốt thì không ai sửa được công, đơn, lịch, trực lễ ----------
create or replace function thang_da_chot(d date) returns boolean language sql stable security definer as $$
  select exists (select 1 from month_locks where month = date_trunc('month', d)::date)
$$;

-- leaves, holiday_duty dùng cột "day"; schedules dùng "work_date"
create or replace function trg_chan_thang_chot_sch() returns trigger language plpgsql as $$
declare d date := case when tg_op = 'DELETE' then old.work_date else new.work_date end;
begin
  if thang_da_chot(d) then raise exception 'Tháng % đã chốt công. Muốn sửa, kế toán mở lại tháng trong Bảng công tháng.', to_char(d, 'MM/YYYY'); end if;
  return coalesce(new, old);
end $$;
create or replace function trg_chan_thang_chot_day() returns trigger language plpgsql as $$
declare d date := case when tg_op = 'DELETE' then old.day else new.day end;
begin
  if thang_da_chot(d) then raise exception 'Tháng % đã chốt công. Muốn sửa, kế toán mở lại tháng trong Bảng công tháng.', to_char(d, 'MM/YYYY'); end if;
  return coalesce(new, old);
end $$;
drop trigger if exists chot_leaves on leaves;
create trigger chot_leaves before insert or update or delete on leaves for each row execute function trg_chan_thang_chot_day();
drop trigger if exists chot_hd on holiday_duty;
create trigger chot_hd before insert or update or delete on holiday_duty for each row execute function trg_chan_thang_chot_day();
drop trigger if exists chot_sch on schedules;
create trigger chot_sch before insert or update or delete on schedules for each row execute function trg_chan_thang_chot_sch();

-- Không tự đánh vắng vào tháng đã chốt
create or replace function mark_absent(d date) returns int language plpgsql security definer as $$
declare em employees; sh record; n int := 0; bd date;
begin
  select min(vn(at))::date into bd from punches;
  if bd is null or d < bd or thang_da_chot(d) then return 0; end if;
  for em in select * from employees where active and kieu <> 'co_dinh' loop
    select * into sh from shift_of(em.id, d);
    if not sh.off and sh.e is not null and sh.e < now()
       and not exists (select 1 from attendance_days where employee_id = em.id and work_date = d) then
      insert into attendance_days(employee_id, work_date, absent) values (em.id, d, true);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function mark_absent(date) from public, anon, authenticated;

-- ---------- 2. Tổng quan một ngày: ai đã vào, trễ, chưa vào, nghỉ (chỉ người mình được xem) ----------
create or replace function tong_quan(d date)
returns table(employee_id uuid, full_name text, department text, site text, s timestamptz, e timestamptz, off boolean,
              in_at timestamptz, out_at timestamptz, late_min int, absent boolean, nghi text, status text)
language plpgsql stable security definer as $$
declare em employees; x record; a attendance_days;
begin
  if (me()).id is null or (me()).role = 'nhan_vien' then raise exception 'Không có quyền'; end if;
  for em in select * from employees where active and kieu <> 'co_dinh' and can_approve(id) order by department, full_name loop
    select * into x from shift_of(em.id, d);
    select * into a from attendance_days where attendance_days.employee_id = em.id and work_date = d;
    employee_id := em.id; full_name := em.full_name; department := em.department; site := x.site;
    s := x.s; e := x.e; off := coalesce(x.off, true);
    in_at := a.in_at; out_at := a.out_at; late_min := coalesce(a.late_min, 0); absent := coalesce(a.absent, false);
    status := a.status::text;
    nghi := (select l.loai::text from leaves l where l.employee_id = em.id and l.day = d and l.status = 'da_duyet' limit 1);
    return next;
  end loop;
end $$;
grant execute on function tong_quan(date), thang_da_chot(date) to authenticated;

-- ---------- 3. Tên như trong file lương Excel cũ (để công thức VLOOKUP của kế toán chạy đúng) ----------
alter table employees add column if not exists ten_excel text;
update employees set ten_excel = 'Nguyễn T. Thảo Ngân' where code = 'NV001' and ten_excel is null;
update employees set ten_excel = 'Phạm T. Tuyên Tuyến' where code = 'NV002' and ten_excel is null;

-- ---------- 4. Báo cho quản lý: đơn mới chờ duyệt, nhân viên quá giờ vào ca mà chưa chấm ----------
alter table leaves add column if not exists bao_luc timestamptz;
alter table shift_requests add column if not exists bao_luc timestamptz;
create table if not exists bao_ql_log (
  employee_id uuid references employees(id) on delete cascade,
  work_date date not null,
  primary key (employee_id, work_date)
);
alter table bao_ql_log enable row level security;

-- Người duyệt của một nhân viên (không tính chính họ). Không có quản lý riêng thì báo kế toán.
create or replace function nguoi_duyet(emp uuid) returns setof uuid language sql stable security definer as $$
  with ql as (
    select m.id from employees e, employees m
    where e.id = emp and m.id <> e.id and m.active and m.role not in ('ke_toan','giam_doc')
      and (e.approver_id = m.id
           or (m.role = 'quan_ly_chuoi' and e.department like 'KSF%')
           or (m.role::text = 'truong_bo_phan' and e.department = m.department)
           or (m.role = 'quan_ly_cua_hang' and e.main_site = m.main_site and e.role = 'nhan_vien')))
  select id from ql
  union all
  select id from employees where role = 'ke_toan' and active and id <> emp and not exists (select 1 from ql)
$$;

-- Trả danh sách thông báo cần gửi cho quản lý (chỉ máy chủ gọi). Mỗi quản lý một tin gộp cho mỗi loại.
drop function if exists can_bao_quan_ly();
create or replace function can_bao_quan_ly() returns table(ql uuid, phone text, loai text, danh_sach text)
language plpgsql security definer as $$
declare d date := vn(now())::date; em employees; sh record;
begin
  create temp table if not exists _bao(ql uuid, loai text, ten text) on commit drop;
  truncate _bao;
  -- Đơn nghỉ mới
  insert into _bao select nd, 'don', e.full_name
    from (select distinct employee_id from leaves where status = 'cho_duyet' and bao_luc is null) l
    join employees e on e.id = l.employee_id, lateral nguoi_duyet(l.employee_id) nd;
  update leaves set bao_luc = now() where status = 'cho_duyet' and bao_luc is null;
  -- Đơn đổi ca, tăng ca mới
  insert into _bao select nd, 'don', e.full_name
    from (select distinct employee_id from shift_requests where status = 'cho_duyet' and bao_luc is null) r
    join employees e on e.id = r.employee_id, lateral nguoi_duyet(r.employee_id) nd;
  update shift_requests set bao_luc = now() where status = 'cho_duyet' and bao_luc is null;
  -- Quá giờ vào ca 30 phút mà chưa chấm (không tính người đang nghỉ phép)
  for em in select * from employees where active and kieu <> 'co_dinh' loop
    select * into sh from shift_of(em.id, d);
    continue when sh.off or sh.s is null;
    continue when sh.s > now() - interval '30 minutes' or sh.s < now() - interval '3 hours';
    continue when exists (select 1 from punches p where p.employee_id = em.id and p.kind = 'vao' and p.at > sh.s - interval '3 hours');
    continue when exists (select 1 from leaves l where l.employee_id = em.id and l.day = d and l.status = 'da_duyet');
    continue when exists (select 1 from bao_ql_log g where g.employee_id = em.id and g.work_date = d);
    insert into bao_ql_log values (em.id, d) on conflict do nothing;
    insert into _bao select nd, 'tre', em.full_name || ' (ca ' || to_char(vn(sh.s), 'HH24:MI') || ')' from nguoi_duyet(em.id) nd;
  end loop;
  return query
    select g.ql, m.phone, g.loai, g.ds
    from (select b.ql, b.loai, string_agg(distinct b.ten, ', ') ds from _bao b group by b.ql, b.loai) g
    join employees m on m.id = g.ql;
end $$;
revoke execute on function can_bao_quan_ly(), nguoi_duyet(uuid) from public, anon, authenticated;
grant execute on function can_bao_quan_ly() to service_role;
grant select, insert, update, delete on bao_ql_log to service_role;

-- ---------- 5. Zalo (làm sẵn, mặc định TẮT; chỉ kế toán, giám đốc bật) ----------
create table if not exists cai_dat (
  k text primary key,
  v text
);
alter table cai_dat enable row level security;
drop policy if exists r_cd on cai_dat;
create policy r_cd on cai_dat for select to authenticated using (is_office());
drop policy if exists w_cd on cai_dat;
create policy w_cd on cai_dat for all to authenticated using (is_office()) with check (is_office() and k not like 'zalo_key_%');
insert into cai_dat values ('zalo_bat', 'khong'), ('zalo_mau_don', ''), ('zalo_mau_tre', '') on conflict do nothing;
grant select, insert, update, delete on cai_dat to authenticated, service_role;

-- Khoá Zalo: chỉ ghi vào được, không ai đọc lại được trong app (máy chủ mới đọc)
create or replace function luu_khoa_zalo(app_id text, secret_key text, refresh_token text) returns void
language plpgsql security definer as $$
begin
  if not is_office() then raise exception 'Không có quyền'; end if;
  insert into app_secrets values ('zalo_app_id', app_id), ('zalo_secret_key', secret_key), ('zalo_refresh_token', refresh_token)
    on conflict (k) do update set v = excluded.v;
  delete from app_secrets where k in ('zalo_access_token', 'zalo_access_het');
  insert into cai_dat values ('zalo_da_co_khoa', 'co') on conflict (k) do update set v = 'co';
end $$;
revoke execute on function luu_khoa_zalo(text, text, text) from public, anon;
grant execute on function luu_khoa_zalo(text, text, text) to authenticated;
