-- Phần 2: quy tắc tính công. Chạy sau schema.sql.
-- Mọi giờ tính theo giờ Việt Nam.

create or replace function vn(t timestamptz) returns timestamp language sql immutable as $$
  select t at time zone 'Asia/Ho_Chi_Minh'
$$;
create or replace function vn_ts(d date, t time) returns timestamptz language sql immutable as $$
  select (d + t) at time zone 'Asia/Ho_Chi_Minh'
$$;

-- Ca của một người trong một ngày: lịch đã xếp, hoặc mặc định theo kiểu công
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
    if extract(dow from d) = 0 then off := true; return; end if;
    s := vn_ts(d, '08:00');
    e := vn_ts(d, case when extract(dow from d) = 6 and em.off_rule = 'CN_CHIEU_T7' then time '11:30' else time '17:30' end);
    return;
  end if;
  off := true;  -- nhân viên ca chưa có lịch, hoặc lương cố định: coi như chưa xếp ca
end $$;

-- Tính số liệu một ngày từ giờ vào, giờ ra
create or replace function day_numbers(emp uuid, d date, i timestamptz, o timestamptz,
  out late int, out early int, out mins int, out c numeric)
language plpgsql stable as $$
declare em employees; sh record; a timestamptz; b timestamptz; lunch int; dur int;
begin
  late := 0; early := 0; mins := 0; c := 0;
  select * into em from employees where id = emp;
  select * into sh from shift_of(emp, d);
  if i is null or sh.s is null then return; end if;
  late := greatest(0, floor(extract(epoch from (i - sh.s))/60))::int;
  if o is null then return; end if;
  early := greatest(0, floor(extract(epoch from (sh.e - o))/60))::int;
  a := greatest(i, sh.s); b := least(o, sh.e);
  mins := greatest(0, floor(extract(epoch from (b - a))/60))::int;
  dur := floor(extract(epoch from (sh.e - sh.s))/60)::int;
  if em.kieu = 'hanh_chinh' then
    lunch := greatest(0, floor(extract(epoch from (least(b, vn_ts(d,'13:30')) - greatest(a, vn_ts(d,'11:30'))))/60))::int;
    mins := mins - lunch;
    c := case when vn(sh.e)::time <= time '13:30' or dur <= 300 then 0.5 else 1 end;
  elsif em.kieu in ('ca_7','ca_8','tai_xe') then
    c := round((case when em.deduct_late then mins else dur end)::numeric / 60 / em.hours_per_day, 3);
  end if;
end $$;

-- Tính lại công một ngày từ các lượt chấm
create or replace function recompute_day(emp uuid, d date) returns void language plpgsql security definer as $$
declare sh record; i timestamptz; o timestamptz; r record;
begin
  if exists (select 1 from month_locks where month = date_trunc('month', d)::date) then return; end if;
  select * into sh from shift_of(emp, d);
  select min(at) filter (where kind='vao'), max(at) filter (where kind='ra') into i, o
    from punches where employee_id = emp
      and at >= coalesce(sh.s, vn_ts(d,'00:00')) - interval '3 hours'
      and at <= coalesce(sh.e, vn_ts(d,'23:59')) + interval '6 hours';
  if i is null then return; end if;
  select * into r from day_numbers(emp, d, i, o);
  insert into attendance_days as t (employee_id, work_date, in_at, out_at, late_min, early_min, worked_min, cong, absent)
  values (emp, d, i, o, r.late, r.early, r.mins, r.c, false)
  on conflict (employee_id, work_date) do update
    set in_at = excluded.in_at, out_at = excluded.out_at, late_min = excluded.late_min,
        early_min = excluded.early_min, worked_min = excluded.worked_min, cong = excluded.cong, absent = false
    where t.edited_by is null;          -- giờ đã được quản lý sửa tay thì giữ nguyên
end $$;

-- Quản lý sửa giờ (có lý do), ghi tên người sửa và duyệt luôn
create or replace function edit_day(emp uuid, d date, i timestamptz, o timestamptz, reason text) returns void
language plpgsql security definer as $$
declare r record; m employees;
begin
  if not can_approve(emp) then raise exception 'Bạn không có quyền sửa công người này'; end if;
  if exists (select 1 from month_locks where month = date_trunc('month', d)::date) then raise exception 'Tháng đã khoá sổ'; end if;
  if coalesce(trim(reason),'') = '' then raise exception 'Cần ghi lý do sửa'; end if;
  m := me();
  select * into r from day_numbers(emp, d, i, o);
  insert into attendance_days as t (employee_id, work_date, in_at, out_at, late_min, early_min, worked_min, cong, absent,
      status, approved_by, approved_at, edited_by, edited_at, edit_reason)
  values (emp, d, i, o, r.late, r.early, r.mins, r.c, i is null, 'da_duyet', m.id, now(), m.id, now(), reason)
  on conflict (employee_id, work_date) do update set in_at = excluded.in_at, out_at = excluded.out_at,
      late_min = excluded.late_min, early_min = excluded.early_min, worked_min = excluded.worked_min, cong = excluded.cong,
      absent = excluded.absent, status = 'da_duyet', approved_by = m.id, approved_at = now(),
      edited_by = m.id, edited_at = now(), edit_reason = reason;
end $$;

-- Ngày làm việc của một lượt chấm: ca đang mở gần nhất
create or replace function punch_work_date(emp uuid, t timestamptz) returns date language plpgsql stable as $$
declare d date := vn(t)::date; sh record; k int;
begin
  for k in 0..2 loop
    select * into sh from shift_of(emp, d - k);
    if not sh.off and sh.s is not null and t between sh.s - interval '3 hours' and sh.e + interval '6 hours' then
      return d - k;
    end if;
  end loop;
  return d;
end $$;

create or replace function trg_punch() returns trigger language plpgsql security definer as $$
begin
  perform recompute_day(new.employee_id, punch_work_date(new.employee_id, new.at));
  return new;
end $$;
create trigger punch_after after insert on punches for each row execute function trg_punch();

-- Kiểm tra vị trí trước khi lưu lượt chấm: ngoài bán kính thì từ chối
create or replace function trg_punch_check() returns trigger language plpgsql security definer as $$
declare em employees; st sites; dist double precision;
begin
  select * into em from employees where id = new.employee_id;
  select * into st from sites where code = new.site;
  if not found then raise exception 'Điểm làm việc không hợp lệ'; end if;
  if not (new.site = em.main_site or new.site = any(em.extra_sites)
          or (em.any_store and new.site in ('PN','TP','Q2','RVS','RC'))) then
    raise exception 'Bạn không được chấm công tại %', st.name;
  end if;
  if st.lat is not null and new.lat is not null then
    dist := 6371000 * 2 * asin(sqrt(power(sin(radians(new.lat - st.lat)/2),2)
            + cos(radians(st.lat)) * cos(radians(new.lat)) * power(sin(radians(new.lng - st.lng)/2),2)));
    new.distance_m := round(dist::numeric, 0);
    if dist > st.radius_m + least(coalesce(new.accuracy_m, 0), 100) then
      raise exception 'Bạn đang cách % khoảng % m, ngoài bán kính % m', st.name, round(dist::numeric), st.radius_m;
    end if;
  elsif new.lat is null then
    raise exception 'Không lấy được vị trí. Hãy bật định vị và thử lại.';
  end if;
  new.at := now();                      -- giờ chấm lấy theo máy chủ, không theo điện thoại
  return new;
end $$;
create trigger punch_before before insert on punches for each row execute function trg_punch_check();

-- Đánh dấu vắng: chạy cuối ngày (hoặc khi mở bảng công) cho các ca đã qua mà không có lượt chấm
create or replace function mark_absent(d date) returns int language plpgsql security definer as $$
declare em employees; sh record; n int := 0; bd date;
begin
  select min(vn(at))::date into bd from punches;
  if bd is null or d < bd then return 0; end if;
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

-- Bảng công tháng
create or replace view v_month with (security_invoker = true) as
select e.id as employee_id, e.code, e.full_name, e.department, e.kieu, date_trunc('month', a.work_date)::date as month,
       sum(a.cong) as cong_thuc_te,
       sum(a.worked_min) as phut_lam,
       sum(a.late_min + a.early_min) as phut_tre_som,
       count(*) filter (where a.absent) as so_ca_vang,
       count(*) filter (where a.status = 'cho_duyet' and not a.absent) as cho_duyet
from employees e join attendance_days a on a.employee_id = e.id
group by e.id, e.code, e.full_name, e.department, e.kieu, date_trunc('month', a.work_date);

-- Công chốt tháng của một người (có ngày lễ, phép, trực)
create or replace function cong_thang(emp uuid, m date) returns numeric language plpgsql stable security definer as $$
declare em employees; base numeric; phep numeric; le numeric; vang int; len int;
begin
  select * into em from employees where id = emp;
  m := date_trunc('month', m)::date;
  select coalesce(sum(case when loai = 'phep_co_luong' then 1 when loai = 'nua_ngay_co_luong' then 0.5 else 0 end),0)
    into phep from leaves where employee_id = emp and status = 'da_duyet' and date_trunc('month', day) = m;
  select count(*) into le from holidays where paid and date_trunc('month', day) = m
    and not (em.off_rule in ('CN','CN_CHIEU_T7') and extract(dow from day) = 0);
  if em.kieu = 'co_dinh' then return cong_chuan(emp, m); end if;   -- lương cố định: luôn đủ công
  if em.kieu in ('truc_24_48','truc_48_48') then
    len := case em.kieu when 'truc_24_48' then 1 else 2 end;
    select count(*) into vang from attendance_days where employee_id = emp and absent and date_trunc('month', work_date) = m;
    return greatest(0, cong_chuan(emp, m) - vang * len);
  end if;
  select coalesce(sum(cong),0) into base from attendance_days where employee_id = emp and date_trunc('month', work_date) = m;
  return base + phep + le;
end $$;

-- Lương tạm tính: chỉ kế toán, giám đốc gọi được
create or replace function luong_thang(m date)
returns table(employee_id uuid, code text, full_name text, cong numeric, chuan numeric, tong_thu_nhap numeric, truc_le numeric, luong numeric)
language plpgsql stable security definer as $$
begin
  if not is_office() then raise exception 'Không có quyền xem lương'; end if;
  m := date_trunc('month', m)::date;
  return query
  select e.id, e.code, e.full_name, cong_thang(e.id, m), cong_chuan(e.id, m),
         s.base + s.trach_nhiem + s.an_trua + s.dien_thoai + s.xang_xe + s.nha_o + s.ho_tro_them,
         coalesce((select sum(bonus) from holiday_duty h where h.employee_id = e.id and date_trunc('month', h.day) = m), 0),
         round((s.base + s.trach_nhiem + s.an_trua + s.dien_thoai + s.xang_xe + s.nha_o + s.ho_tro_them)
               * cong_thang(e.id, m) / nullif(cong_chuan(e.id, m), 0)
               + coalesce((select sum(bonus) from holiday_duty h where h.employee_id = e.id and date_trunc('month', h.day) = m), 0), 0)
  from employees e
  join lateral (select * from salaries x where x.employee_id = e.id and x.effective_month <= m
                order by x.effective_month desc limit 1) s on true
  where e.active
  order by e.department, e.full_name;
end $$;

create or replace function mark_absent_range(d1 date, d2 date) returns int language plpgsql security definer as $$
declare d date; n int := 0;
begin
  if not is_office() and not exists (select 1 from employees where auth_user_id = auth.uid() and role in ('quan_ly_cua_hang','quan_ly_chuoi')) then
    raise exception 'Không có quyền';
  end if;
  for d in select generate_series(d1, least(d2, (now() at time zone 'Asia/Ho_Chi_Minh')::date), '1 day')::date loop
    n := n + mark_absent(d);
  end loop;
  return n;
end $$;
