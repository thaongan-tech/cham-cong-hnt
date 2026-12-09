-- Không tính vắng cho những ngày trước khi công ty bắt đầu dùng app
-- (ngày bắt đầu = ngày có lượt chấm công đầu tiên của bất kỳ ai).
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
revoke execute on function mark_absent(date) from public, anon, authenticated;
delete from attendance_days a where a.absent and a.in_at is null and a.edited_by is null
  and a.work_date < coalesce((select min(vn(at))::date from punches), current_date + 1);
