-- Tính năng thêm (09/12/2026): nghỉ phép, đổi ca / tăng ca, ngày lễ, nhắc chấm công.
-- Chạy được nhiều lần.

-- ---------- 1. Nghỉ phép ----------
-- Nhân viên chỉ gửi đơn "chờ duyệt" cho chính mình; người duyệt mới duyệt được
drop policy if exists i_leave on leaves;
create policy i_leave on leaves for insert to authenticated
  with check ((employee_id = (me()).id and status = 'cho_duyet') or can_approve(employee_id));
drop policy if exists d_leave on leaves;
create policy d_leave on leaves for delete to authenticated
  using ((employee_id = (me()).id and status = 'cho_duyet') or can_approve(employee_id));
alter table leaves add column if not exists created_at timestamptz not null default now();
create unique index if not exists leaves_one_per_day on leaves (employee_id, day) where status <> 'tu_choi';

-- Phép năm: 12 ngày/năm, không cộng thâm niên. Năm đầu tính theo số tháng còn lại kể từ tháng vào làm.
-- Kế toán có thể ghi đè từng người trong bảng leave_balance.
create or replace function phep_nam(emp uuid, y int,
  out duoc numeric, out da_nghi numeric, out con_lai numeric)
language plpgsql stable security definer as $$
declare em employees; lb leave_balance; st date;
begin
  if not (emp = (me()).id or can_approve(emp)) then raise exception 'Không có quyền'; end if;
  select * into em from employees where id = emp;
  select * into lb from leave_balance where employee_id = emp and year = y;
  if found then
    duoc := lb.entitled + lb.carried;
  else
    st := coalesce(em.start_date, em.contract_date);
    duoc := case
      when st is null or extract(year from st) < y then 12
      when extract(year from st) > y then 0
      else 13 - extract(month from st) end;
  end if;
  select coalesce(sum(case loai when 'phep_co_luong' then 1 when 'nua_ngay_co_luong' then 0.5 else 0 end), 0)
    into da_nghi from leaves where employee_id = emp and status = 'da_duyet' and extract(year from day) = y;
  con_lai := duoc - da_nghi;
end $$;

-- ---------- 2. Đổi ca, tăng ca ----------
create table if not exists shift_requests (
  id bigserial primary key,
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  kind text not null check (kind in ('doi_ca', 'tang_ca')),
  start_at timestamptz not null,
  end_at timestamptz not null check (end_at > start_at),
  site text references sites(code),
  reason text,
  status trang_thai_duyet not null default 'cho_duyet',
  approved_by uuid references employees(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table shift_requests enable row level security;
drop policy if exists r_sreq on shift_requests;
create policy r_sreq on shift_requests for select to authenticated
  using (employee_id = (me()).id or can_approve(employee_id));
drop policy if exists i_sreq on shift_requests;
create policy i_sreq on shift_requests for insert to authenticated
  with check (employee_id = (me()).id and status = 'cho_duyet');
drop policy if exists d_sreq on shift_requests;
create policy d_sreq on shift_requests for delete to authenticated
  using (employee_id = (me()).id and status = 'cho_duyet');

-- Duyệt: cập nhật lịch ngày đó theo giờ xin, rồi tính lại công
create or replace function duyet_yeu_cau_ca(req bigint, dong_y boolean) returns void
language plpgsql security definer as $$
declare r shift_requests; m employees;
begin
  select * into r from shift_requests where id = req;
  if not found then raise exception 'Không thấy yêu cầu'; end if;
  if not can_approve(r.employee_id) then raise exception 'Bạn không có quyền duyệt yêu cầu này'; end if;
  if r.status <> 'cho_duyet' then raise exception 'Yêu cầu đã được xử lý'; end if;
  if exists (select 1 from month_locks where month = date_trunc('month', r.work_date)::date) then raise exception 'Tháng đã khoá sổ'; end if;
  m := me();
  update shift_requests set status = case when dong_y then 'da_duyet' else 'tu_choi' end::trang_thai_duyet,
    approved_by = m.id, approved_at = now() where id = req;
  if dong_y then
    insert into schedules (employee_id, work_date, site, start_at, end_at, is_off, created_by)
    values (r.employee_id, r.work_date, r.site, r.start_at, r.end_at, false, m.id)
    on conflict (employee_id, work_date) do update set site = coalesce(excluded.site, schedules.site),
      start_at = excluded.start_at, end_at = excluded.end_at, is_off = false, created_by = m.id;
    perform recompute_day(r.employee_id, r.work_date);
  end if;
end $$;

-- ---------- 3. Ngày lễ ----------
-- Nhân viên hành chính: ngày lễ là ngày nghỉ (không bị đánh dấu vắng)
create or replace function shift_of(emp uuid, d date, out s timestamptz, out e timestamptz, out site text, out off boolean)
language plpgsql stable as $$
declare em employees; sc schedules; dc duty_cycles; cyc int; len int; k int;
begin
  select * into em from employees where id = emp;
  select * into sc from schedules where employee_id = emp and work_date = d;
  if found then
    s := sc.start_at; e := sc.end_at; site := coalesce(sc.site, em.main_site); off := sc.is_off; return;
  end if;
  site := em.main_site; off := false;
  if em.kieu in ('truc_24_48','truc_48_48') then
    select * into dc from duty_cycles where employee_id = emp;
    if not found then off := true; return; end if;
    cyc := case em.kieu when 'truc_24_48' then 3 else 4 end;
    len := case em.kieu when 'truc_24_48' then 1 else 2 end;
    k := (d - vn(dc.first_start)::date);
    if k >= 0 and k % cyc = 0 then
      s := vn_ts(d, vn(dc.first_start)::time); e := s + make_interval(days => len);
      site := coalesce(dc.site, em.main_site);
    else off := true; end if;
    return;
  end if;
  if em.kieu = 'hanh_chinh' then
    if extract(dow from d) = 0 or exists (select 1 from holidays h where h.day = d and h.paid) then off := true; return; end if;
    s := vn_ts(d, '08:00');
    e := vn_ts(d, case when extract(dow from d) = 6 and em.off_rule = 'CN_CHIEU_T7' then time '11:30' else time '17:30' end);
    return;
  end if;
  off := true;
end $$;

-- ---------- 4. Nhắc chấm công trên điện thoại ----------
create table if not exists push_subscriptions (
  endpoint text primary key,
  employee_id uuid not null references employees(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
drop policy if exists rw_push on push_subscriptions;
create policy rw_push on push_subscriptions for all to authenticated
  using (employee_id = (me()).id) with check (employee_id = (me()).id);

-- Khoá gửi thông báo, máy chủ tự tạo lần đầu. Không ai đăng nhập đọc được (không có policy).
create table if not exists app_secrets (k text primary key, v text not null);
alter table app_secrets enable row level security;
revoke all on app_secrets from anon, authenticated;

create table if not exists reminder_log (
  employee_id uuid references employees(id) on delete cascade,
  work_date date not null,
  sent_at timestamptz not null default now(),
  primary key (employee_id, work_date)
);
alter table reminder_log enable row level security;

-- Danh sách cần nhắc: ca bắt đầu trong 10 phút tới hoặc đã bắt đầu tới 15 phút mà chưa chấm vào
create or replace function can_nhac() returns table(employee_id uuid, endpoint text, p256dh text, auth text, ten text, gio text)
language plpgsql security definer as $$
declare em employees; sh record; d date := vn(now())::date;
begin
  for em in select * from employees where active and kieu <> 'co_dinh' loop
    select * into sh from shift_of(em.id, d);
    continue when sh.off or sh.s is null;
    continue when sh.s > now() + interval '10 minutes' or sh.s < now() - interval '15 minutes';
    continue when exists (select 1 from punches p where p.employee_id = em.id and p.kind = 'vao' and p.at > sh.s - interval '3 hours');
    continue when exists (select 1 from reminder_log l where l.employee_id = em.id and l.work_date = d);
    continue when not exists (select 1 from push_subscriptions ps where ps.employee_id = em.id);
    insert into reminder_log(employee_id, work_date) values (em.id, d) on conflict do nothing;
    return query select ps.employee_id, ps.endpoint, ps.p256dh, ps.auth, em.full_name, to_char(vn(sh.s), 'HH24:MI')
      from push_subscriptions ps where ps.employee_id = em.id;
  end loop;
end $$;
revoke execute on function can_nhac() from public, anon, authenticated;

-- ---------- Quyền ----------
grant select, insert, update, delete on shift_requests, push_subscriptions to authenticated, service_role;
grant select, insert, update, delete on app_secrets, reminder_log to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function phep_nam(uuid, int), duyet_yeu_cau_ca(bigint, boolean) to authenticated;
grant execute on function can_nhac() to service_role;
