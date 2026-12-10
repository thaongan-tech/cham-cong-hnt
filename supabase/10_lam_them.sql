-- Làm thêm giờ (10/12/2026). Chỉ tính ngày có đơn tăng ca đã duyệt. Chạy được nhiều lần.
-- Hệ số (%) chỉnh trong app: ngày thường, ngày nghỉ hằng tuần, ngày lễ. Chị Ngân chọn 100% (10/12/2026).
insert into cai_dat values ('lt_thuong', '100'), ('lt_nghi', '100'), ('lt_le', '100') on conflict (k) do update set v = excluded.v;

-- ---------- Ngày lễ (chị Ngân 10/12/2026): đi làm ngày lễ được hưởng lương ngày lễ + 500.000 đ ----------
-- Công tháng: ngày lễ có lương đã tính 1 công, nên công đi làm ngày lễ không cộng thêm lần nữa.
create or replace function cong_thang(emp uuid, m date) returns numeric language plpgsql stable security definer as $$
declare em employees; base numeric; phep numeric; le numeric; vang int; len int;
begin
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
  select coalesce(sum(a.cong),0) into base from attendance_days a where a.employee_id = emp and date_trunc('month', a.work_date) = m
    and not exists (select 1 from holidays h where h.day = a.work_date and h.paid);
  return base + phep + le;
end $$;

-- Tiền ngày lễ: 500.000 đ cho mỗi ngày lễ có đi làm (đã chấm công) hoặc được phân trực
create or replace function tien_le(emp uuid, m date) returns numeric language sql stable security definer as $$
  select coalesce(sum(t.bonus), 0) from (
    select h.day, max(coalesce(d.bonus, 500000)) bonus
    from holidays h
    left join holiday_duty d on d.day = h.day and d.employee_id = emp
    left join attendance_days a on a.work_date = h.day and a.employee_id = emp and not a.absent and a.in_at is not null
    where h.paid and date_trunc('month', h.day) = date_trunc('month', m) and (d.day is not null or a.work_date is not null)
    group by h.day) t
$$;
revoke execute on function tien_le(uuid, date) from public, anon, authenticated;

-- Giờ làm thêm trong tháng của một người, và phần công đã lỡ tính vào công thường (để không trả 2 lần)
create or replace function lam_them(emp uuid, m date,
  out gio_thuong numeric, out gio_nghi numeric, out gio_le numeric, out cong_lt numeric)
language plpgsql stable security definer as $$
declare em employees; a attendance_days; chuan int; ot int; nghi_tuan boolean; le boolean; hp numeric;
begin
  gio_thuong := 0; gio_nghi := 0; gio_le := 0; cong_lt := 0;
  select * into em from employees where id = emp;
  if em.kieu not in ('hanh_chinh', 'ca_7', 'ca_8', 'tai_xe') then return; end if;
  hp := coalesce(em.hours_per_day, 7.5);
  m := date_trunc('month', m)::date;
  for a in select * from attendance_days x where x.employee_id = emp and date_trunc('month', x.work_date) = m
             and not x.absent and x.worked_min > 0
             and exists (select 1 from shift_requests r where r.employee_id = emp and r.work_date = x.work_date
                         and r.kind = 'tang_ca' and r.status = 'da_duyet') loop
    le := exists (select 1 from holidays h where h.day = a.work_date and h.paid);
    nghi_tuan := extract(dow from a.work_date) = 0 and em.off_rule in ('CN', 'CN_CHIEU_T7');
    if le or nghi_tuan then
      ot := a.worked_min;
      if not le then cong_lt := cong_lt + a.cong; end if;  -- ngày lễ: công đi làm đã không cộng vào công tháng
    else
      chuan := case when em.kieu = 'hanh_chinh' then
                 case when extract(dow from a.work_date) = 6 and em.off_rule = 'CN_CHIEU_T7' then 210 else 450 end
               else (hp * 60)::int end;
      ot := greatest(0, a.worked_min - chuan);
      if em.kieu <> 'hanh_chinh' then cong_lt := cong_lt + greatest(0, a.cong - 1); end if;  -- ca: công đã tính phần dư
    end if;
    if le then gio_le := gio_le + ot / 60.0;
    elsif nghi_tuan then gio_nghi := gio_nghi + ot / 60.0;
    else gio_thuong := gio_thuong + ot / 60.0; end if;
  end loop;
  gio_thuong := round(gio_thuong, 2); gio_nghi := round(gio_nghi, 2); gio_le := round(gio_le, 2);
end $$;
revoke execute on function lam_them(uuid, date) from public, anon, authenticated;

-- Tiền làm thêm = giờ × (tổng thu nhập ÷ công chuẩn ÷ số giờ một ngày) × hệ số
create or replace function tien_lam_them(emp uuid, m date, tong numeric, chuan numeric) returns numeric
language plpgsql stable security definer as $$
declare l record; hp numeric; dg numeric; k1 numeric; k2 numeric; k3 numeric;
begin
  select * into l from lam_them(emp, m);
  select coalesce(hours_per_day, 7.5) into hp from employees where id = emp;
  dg := tong / nullif(chuan, 0) / hp;
  select coalesce(max(v) filter (where k = 'lt_thuong'), '100')::numeric, coalesce(max(v) filter (where k = 'lt_nghi'), '100')::numeric,
         coalesce(max(v) filter (where k = 'lt_le'), '100')::numeric into k1, k2, k3 from cai_dat;
  return round(coalesce(dg, 0) * (l.gio_thuong * k1 + l.gio_nghi * k2 + l.gio_le * k3) / 100, 0);
end $$;
revoke execute on function tien_lam_them(uuid, date, numeric, numeric) from public, anon, authenticated;

drop function if exists luong_thang(date);
create or replace function luong_thang(m date)
returns table(employee_id uuid, code text, full_name text, cong numeric, chuan numeric, tong_thu_nhap numeric, truc_le numeric,
              gio_lt numeric, cong_lt numeric, tien_lt numeric, phep_con numeric, luong numeric)
language plpgsql stable security definer as $$
declare e employees; s salaries; l record; tl numeric; p record;
begin
  if not is_office() then raise exception 'Không có quyền xem lương'; end if;
  m := date_trunc('month', m)::date;
  for e in select * from employees x where x.active order by x.department, x.full_name loop
    select * into s from salaries x where x.employee_id = e.id and x.effective_month <= m order by x.effective_month desc limit 1;
    continue when not found;
    employee_id := e.id; code := e.code; full_name := e.full_name;
    cong := cong_thang(e.id, m); chuan := cong_chuan(e.id, m);
    tong_thu_nhap := s.base + s.trach_nhiem + s.an_trua + s.dien_thoai + s.xang_xe + s.nha_o + s.ho_tro_them;
    truc_le := tien_le(e.id, m);
    select * into l from lam_them(e.id, m);
    gio_lt := l.gio_thuong + l.gio_nghi + l.gio_le; cong_lt := l.cong_lt;
    tien_lt := tien_lam_them(e.id, m, tong_thu_nhap, chuan);
    select * into p from phep_nam(e.id, extract(year from m)::int);
    phep_con := p.con_lai;
    luong := round(tong_thu_nhap * (cong - cong_lt) / nullif(chuan, 0) + truc_le + tien_lt, 0);
    return next;
  end loop;
end $$;
grant execute on function luong_thang(date) to authenticated;

drop function if exists the_luong_cua_toi(date);
create or replace function the_luong_cua_toi(m date)
returns table(cong numeric, chuan numeric, base numeric, trach_nhiem numeric, an_trua numeric, dien_thoai numeric,
              xang_xe numeric, nha_o numeric, ho_tro_them numeric, tong_thu_nhap numeric, truc_le numeric,
              gio_lt numeric, tien_lt numeric, cong_lt numeric,
              luong numeric, gio_lam numeric, phut_tre int, co_muc_luong boolean)
language plpgsql stable security definer as $$
declare em employees := me(); sl salaries; l record;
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
  truc_le := tien_le(em.id, m);
  select * into l from lam_them(em.id, m);
  gio_lt := l.gio_thuong + l.gio_nghi + l.gio_le; cong_lt := l.cong_lt;
  tien_lt := tien_lam_them(em.id, m, tong_thu_nhap, chuan);
  luong := round(tong_thu_nhap * (cong - cong_lt) / nullif(chuan, 0) + truc_le + tien_lt, 0);
  select round(coalesce(sum(a.worked_min), 0) / 60.0, 1), coalesce(sum(a.late_min + a.early_min), 0)::int
    into gio_lam, phut_tre from attendance_days a where a.employee_id = em.id and date_trunc('month', a.work_date) = m;
  return next;
end $$;
revoke execute on function the_luong_cua_toi(date) from public, anon;
grant execute on function the_luong_cua_toi(date) to authenticated;
