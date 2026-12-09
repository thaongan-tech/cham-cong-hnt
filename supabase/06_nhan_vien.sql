-- Quyền nhân viên (09/12/2026): mỗi người xem được lịch làm và thẻ tiền công CỦA CHÍNH MÌNH.
-- Không ai xem được lương người khác, trừ kế toán và giám đốc. Chạy được nhiều lần.

-- Vai trò mới: Trưởng bộ phận (xem, duyệt công, ca, đơn của cả bộ phận mình; không thấy lương)
begin;
alter type vai_tro add value if not exists 'truong_bo_phan' before 'ke_toan';
commit;

create or replace function can_approve(emp uuid) returns boolean language sql stable security definer as $$
  select is_office() or exists (
    select 1 from employees e, employees m
    where e.id = emp and m.auth_user_id = auth.uid() and e.id <> m.id
      and (e.approver_id = m.id
           or (m.role = 'quan_ly_chuoi' and e.department like 'KSF%')
           or (m.role::text = 'truong_bo_phan' and e.department = m.department)
           or (m.role = 'quan_ly_cua_hang' and e.main_site = m.main_site and e.role = 'nhan_vien'))
  )
$$;

create or replace function mark_absent_range(d1 date, d2 date) returns int language plpgsql security definer as $$
declare d date; n int := 0;
begin
  if not is_office() and not exists (select 1 from employees where auth_user_id = auth.uid()
       and role::text in ('quan_ly_cua_hang','quan_ly_chuoi','truong_bo_phan')) then
    raise exception 'Không có quyền';
  end if;
  for d in select generate_series(d1, least(d2, (now() at time zone 'Asia/Ho_Chi_Minh')::date), '1 day')::date loop
    n := n + mark_absent(d);
  end loop;
  return n;
end $$;

-- Trưởng phòng chứng từ, Quản lý OPS, Quản lý Depot
update employees set role = 'truong_bo_phan' where code in ('NV004','NV006','NV020') and role = 'nhan_vien';
-- Công tháng: chỉ xem của mình hoặc người mình duyệt
create or replace function cong_thang(emp uuid, m date) returns numeric language plpgsql stable security definer as $$
declare em employees; base numeric; phep numeric; le numeric; vang int; len int;
begin
  if not coalesce(emp = (me()).id or can_approve(emp), false) then raise exception 'Không có quyền'; end if;
  select * into em from employees where id = emp;
  m := date_trunc('month', m)::date;
  select coalesce(sum(case when loai = 'phep_co_luong' then 1 when loai = 'nua_ngay_co_luong' then 0.5 else 0 end),0)
    into phep from leaves where employee_id = emp and status = 'da_duyet' and date_trunc('month', day) = m;
  select count(*) into le from holidays where paid and date_trunc('month', day) = m
    and not (em.off_rule in ('CN','CN_CHIEU_T7') and extract(dow from day) = 0);
  if em.kieu = 'co_dinh' then return cong_chuan(emp, m); end if;
  if em.kieu in ('truc_24_48','truc_48_48') then
    len := case em.kieu when 'truc_24_48' then 1 else 2 end;
    select count(*) into vang from attendance_days where employee_id = emp and absent and date_trunc('month', work_date) = m;
    return greatest(0, cong_chuan(emp, m) - vang * len);
  end if;
  select coalesce(sum(cong),0) into base from attendance_days where employee_id = emp and date_trunc('month', work_date) = m;
  return base + phep + le;
end $$;

-- Lịch làm của tôi (tối đa 62 ngày): giờ ca, nơi làm, ngày nghỉ, tên ngày lễ
create or replace function lich_cua_toi(d1 date, d2 date)
returns table(day date, s timestamptz, e timestamptz, site text, off boolean, le text)
language plpgsql stable security definer as $$
declare em employees := me(); d date; x record;
begin
  if em.id is null then raise exception 'Không có quyền'; end if;
  for d in select generate_series(d1, least(d2, d1 + 61), '1 day')::date loop
    select * into x from shift_of(em.id, d);
    day := d; s := x.s; e := x.e; site := x.site; off := coalesce(x.off, true);
    le := (select h.name from holidays h where h.day = d);
    return next;
  end loop;
end $$;

-- Thẻ tiền công của tôi: chỉ trả về dữ liệu của người đang đăng nhập
create or replace function the_luong_cua_toi(m date)
returns table(cong numeric, chuan numeric, base numeric, trach_nhiem numeric, an_trua numeric, dien_thoai numeric,
              xang_xe numeric, nha_o numeric, ho_tro_them numeric, tong_thu_nhap numeric, truc_le numeric,
              luong numeric, gio_lam numeric, phut_tre int, co_muc_luong boolean)
language plpgsql stable security definer as $$
declare em employees := me(); sl salaries;
begin
  if em.id is null then raise exception 'Không có quyền'; end if;
  m := date_trunc('month', m)::date;
  select * into sl from salaries x where x.employee_id = em.id and x.effective_month <= m
    order by x.effective_month desc limit 1;
  co_muc_luong := found;
  cong := cong_thang(em.id, m); chuan := cong_chuan(em.id, m);
  base := coalesce(sl.base, 0); trach_nhiem := coalesce(sl.trach_nhiem, 0); an_trua := coalesce(sl.an_trua, 0);
  dien_thoai := coalesce(sl.dien_thoai, 0); xang_xe := coalesce(sl.xang_xe, 0); nha_o := coalesce(sl.nha_o, 0);
  ho_tro_them := coalesce(sl.ho_tro_them, 0);
  tong_thu_nhap := base + trach_nhiem + an_trua + dien_thoai + xang_xe + nha_o + ho_tro_them;
  truc_le := coalesce((select sum(h.bonus) from holiday_duty h where h.employee_id = em.id and date_trunc('month', h.day) = m), 0);
  luong := round(tong_thu_nhap * cong / nullif(chuan, 0) + truc_le, 0);
  select round(coalesce(sum(a.worked_min), 0) / 60.0, 1), coalesce(sum(a.late_min + a.early_min), 0)::int
    into gio_lam, phut_tre from attendance_days a where a.employee_id = em.id and date_trunc('month', a.work_date) = m;
  return next;
end $$;

revoke execute on function lich_cua_toi(date, date), the_luong_cua_toi(date) from public, anon;
grant execute on function lich_cua_toi(date, date), the_luong_cua_toi(date), cong_thang(uuid, date) to authenticated;
