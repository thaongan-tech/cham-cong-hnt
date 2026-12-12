-- Chấm công ngoài bán kính: không chặn nữa, bắt nhập lý do; lượt đó quản lý phải duyệt tay (app không tự duyệt)
alter table punches add column if not exists ly_do_vi_tri text;
alter table punches add column if not exists ngoai_vung boolean not null default false;
alter table attendance_days add column if not exists ngoai_vung boolean not null default false;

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
  new.ngoai_vung := false;
  if st.lat is not null and new.lat is not null then
    dist := 6371000 * 2 * asin(sqrt(power(sin(radians(new.lat - st.lat)/2),2)
            + cos(radians(st.lat)) * cos(radians(new.lat)) * power(sin(radians(new.lng - st.lng)/2),2)));
    new.distance_m := round(dist::numeric, 0);
    if dist > st.radius_m + least(coalesce(new.accuracy_m, 0), 100) then
      if coalesce(trim(new.ly_do_vi_tri), '') = '' then
        raise exception 'NGOAI_VUNG|Bạn đang cách % khoảng % m, ngoài bán kính % m', st.name, round(dist::numeric), st.radius_m;
      end if;
      new.ngoai_vung := true;
    else
      new.ly_do_vi_tri := null;
    end if;
  elsif new.lat is null then
    raise exception 'Không lấy được vị trí. Hãy bật định vị và thử lại.';
  end if;
  new.at := now();
  return new;
end $$;

-- Đánh dấu ngày công có lượt chấm ngoài vùng (chạy sau trigger tính công punch_after)
create or replace function trg_punch_ngoai_vung() returns trigger language plpgsql security definer as $$
begin
  if new.ngoai_vung then
    update attendance_days set ngoai_vung = true
      where employee_id = new.employee_id and work_date = punch_work_date(new.employee_id, new.at);
  end if;
  return new;
end $$;
drop trigger if exists punch_z_ngoai_vung on punches;
create trigger punch_z_ngoai_vung after insert on punches for each row execute function trg_punch_ngoai_vung();

-- App không tự duyệt ngày có lượt chấm ngoài vùng: giữ chờ quản lý duyệt tay
create or replace function trg_khong_tu_duyet_ngoai_vung() returns trigger language plpgsql as $$
begin
  if new.ngoai_vung and new.tu_duyet and not coalesce(old.tu_duyet, false) then
    new.tu_duyet := false; new.status := old.status;
    new.duyet_vao_at := old.duyet_vao_at; new.approved_at := old.approved_at;
  end if;
  return new;
end $$;
drop trigger if exists att_khong_tu_duyet_ngoai_vung on attendance_days;
create trigger att_khong_tu_duyet_ngoai_vung before update on attendance_days for each row execute function trg_khong_tu_duyet_ngoai_vung();
