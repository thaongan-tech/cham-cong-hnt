-- 16. Hai dòng ca trong một ngày (ví dụ: làm cửa hàng + giao hàng).
-- Nhân viên có "việc thứ 2" thì trang Xếp ca hiện thêm một dòng. Giờ làm = tổng giờ 2 dòng, khoảng nghỉ giữa không tính.

alter table employees add column if not exists viec_phu text;                       -- VD 'Giao hàng'
alter table employees add column if not exists site_phu text references sites(code); -- điểm của việc thứ 2
alter table schedules add column if not exists site2 text references sites(code);
alter table schedules add column if not exists start2 timestamptz;
alter table schedules add column if not exists end2 timestamptz;

-- Bạn Nguyễn Anh Tuấn: cửa hàng Riverside + giao hàng Ricca
update employees set viec_phu = 'Giao hàng', site_phu = 'RC' where code = 'NV023';

-- Ca trong ngày: từ giờ vào sớm nhất tới giờ ra muộn nhất của 2 dòng
create or replace function shift_of(emp uuid, d date, out s timestamptz, out e timestamptz, out site text, out off boolean)
language plpgsql stable as $$
declare em employees; sc schedules; dc duty_cycles; cyc int; len int; k int;
begin
  select * into em from employees where id = emp;
  select * into sc from schedules where employee_id = emp and work_date = d;
  if found then
    s := least(sc.start_at, sc.start2); e := greatest(sc.end_at, sc.end2);
    site := case when sc.start_at is null and sc.start2 is not null then coalesce(sc.site2, em.site_phu, em.main_site)
                 else coalesce(sc.site, em.main_site) end;
    off := sc.is_off and sc.start2 is null;
    return;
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

-- Số liệu một ngày: ngày có 2 dòng ca thì giờ làm = phần trùng với dòng 1 + phần trùng với dòng 2
create or replace function day_numbers(emp uuid, d date, i timestamptz, o timestamptz,
  out late int, out early int, out mins int, out c numeric)
language plpgsql stable as $$
declare em employees; sh record; sc schedules; a timestamptz; b timestamptz; lunch int; dur int;
  ov1 numeric := 0; ov2 numeric := 0;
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
  select * into sc from schedules where employee_id = emp and work_date = d;
  if found and sc.start2 is not null and sc.start_at is not null then
    ov1 := greatest(0, extract(epoch from (least(o, sc.end_at) - greatest(i, sc.start_at))) / 60);
    ov2 := greatest(0, extract(epoch from (least(o, sc.end2) - greatest(i, sc.start2))) / 60);
    mins := floor(ov1 + ov2)::int;
    dur := floor((extract(epoch from (sc.end_at - sc.start_at)) + extract(epoch from (sc.end2 - sc.start2))) / 60)::int;
  end if;
  if em.kieu = 'hanh_chinh' then
    lunch := greatest(0, floor(extract(epoch from (least(b, vn_ts(d,'13:30')) - greatest(a, vn_ts(d,'11:30'))))/60))::int;
    mins := mins - lunch;
    c := case when vn(sh.e)::time <= time '13:30' or dur <= 300 then 0.5 else 1 end;
  elsif em.kieu in ('ca_7','ca_8','tai_xe') then
    c := round((case when em.deduct_late then mins else dur end)::numeric / 60 / em.hours_per_day, 3);
  end if;
end $$;

-- Lịch của tôi: kèm dòng ca thứ 2
drop function if exists lich_ca_2(date, date);
create or replace function lich_ca_2(d1 date, d2 date)
returns table(day date, viec text, s timestamptz, e timestamptz, site text, s1 timestamptz, e1 timestamptz)
language sql stable security definer as $$
  select sc.work_date, coalesce(em.viec_phu, 'Việc thứ 2'), sc.start2, sc.end2, coalesce(sc.site2, em.site_phu), sc.start_at, sc.end_at
  from schedules sc join employees em on em.id = sc.employee_id
  where em.id = (me()).id and sc.work_date between d1 and d2 and sc.start2 is not null
$$;
grant execute on function lich_ca_2(date, date) to authenticated;
