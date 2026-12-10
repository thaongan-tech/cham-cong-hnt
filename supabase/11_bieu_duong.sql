-- Biểu dương (10/12/2026): người làm đủ công cả tháng và người có tăng ca. Mọi người xem được, chỉ có tên và giờ, không có tiền.
create or replace function bieu_duong(m date)
returns table(employee_id uuid, full_name text, department text, site text, du_cong boolean, dung_gio boolean, gio_tang_ca numeric)
language plpgsql stable security definer as $$
declare e employees; l record; c numeric; ch numeric; vang int; nghi int; tre int;
begin
  if (me()).id is null then raise exception 'Không có quyền'; end if;
  m := date_trunc('month', m)::date;
  for e in select * from employees x where x.active and x.kieu <> 'co_dinh' order by x.department, x.full_name loop
    c := cong_thang(e.id, m); ch := cong_chuan(e.id, m);
    select count(*) filter (where a.absent), coalesce(sum(a.late_min + a.early_min) filter (where not a.absent), 0)
      into vang, tre from attendance_days a where a.employee_id = e.id and date_trunc('month', a.work_date) = m;
    select count(*) into nghi from leaves lv where lv.employee_id = e.id and lv.status = 'da_duyet' and date_trunc('month', lv.day) = m;
    select * into l from lam_them(e.id, m);
    employee_id := e.id; full_name := e.full_name; department := e.department; site := e.main_site;
    du_cong := ch > 0 and c >= ch and vang = 0 and nghi = 0
               and exists (select 1 from attendance_days a where a.employee_id = e.id and date_trunc('month', a.work_date) = m and not a.absent);
    dung_gio := du_cong and tre = 0;
    gio_tang_ca := l.gio_thuong + l.gio_nghi + l.gio_le;
    continue when not du_cong and gio_tang_ca = 0;
    return next;
  end loop;
end $$;
revoke execute on function bieu_duong(date) from public, anon;
grant execute on function bieu_duong(date) to authenticated;
