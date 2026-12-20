-- 17. Chị Ngân chốt 2026-12-20: nhân viên tự chọn nơi làm trong 7 điểm của công ty khi vào ca và xuống ca
-- (vẫn phải đứng trong bán kính điểm đã chọn, ngoài bán kính thì ghi lý do và quản lý duyệt tay).
create or replace function trg_punch_check() returns trigger language plpgsql security definer as $$
declare em employees; st sites; dist double precision;
begin
  select * into em from employees where id = new.employee_id;
  select * into st from sites where code = new.site;
  if not found then raise exception 'Điểm làm việc không hợp lệ'; end if;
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
