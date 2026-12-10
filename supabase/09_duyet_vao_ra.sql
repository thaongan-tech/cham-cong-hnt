-- Duyệt riêng lượt vào ca và xuống ca (10/12/2026). Chạy được nhiều lần.
alter table attendance_days add column if not exists duyet_vao_by uuid references employees(id);
alter table attendance_days add column if not exists duyet_vao_at timestamptz;
alter table attendance_days add column if not exists nhac_vao_luc timestamptz;
alter table attendance_days add column if not exists nhac_ra_luc timestamptz;
-- Không nhắc lại những lượt cũ trước khi có tính năng này
update attendance_days set nhac_vao_luc = now(), nhac_ra_luc = now() where nhac_vao_luc is null and work_date < vn(now())::date;

alter table attendance_days add column if not exists tu_duyet boolean not null default false;

-- Báo quản lý: thêm loại 'duyet' (quá 1 giờ chưa duyệt vào ca / xuống ca)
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
  -- Quá 1 giờ quản lý chưa duyệt: lượt đủ thông số (ảnh + vị trí hợp lệ, đúng giờ, không sửa tay) thì app tự duyệt
  update attendance_days a set duyet_vao_at = now(), tu_duyet = true
    where a.work_date >= d - 1 and not a.absent and a.status = 'cho_duyet' and a.in_at < now() - interval '1 hour'
      and a.duyet_vao_at is null and a.late_min = 0 and a.edited_by is null;
  update attendance_days a set status = 'da_duyet', approved_at = now(), tu_duyet = true
    where a.work_date >= d - 2 and not a.absent and a.status = 'cho_duyet' and a.out_at < now() - interval '1 hour'
      and a.late_min = 0 and a.early_min = 0 and a.edited_by is null;
  -- Còn lại (đi trễ, về sớm...) thì nhắc quản lý tự xem, mỗi lượt nhắc một lần
  insert into _bao select nd, 'duyet', e.full_name || ' (vào ca ' || to_char(vn(a.in_at), 'HH24:MI') || ')'
    from attendance_days a join employees e on e.id = a.employee_id, lateral nguoi_duyet(a.employee_id) nd
    where a.work_date >= d - 1 and not a.absent and a.status = 'cho_duyet' and a.in_at < now() - interval '1 hour'
      and a.out_at is null and a.duyet_vao_at is null and a.nhac_vao_luc is null;
  update attendance_days a set nhac_vao_luc = now()
    where a.work_date >= d - 1 and not a.absent and a.status = 'cho_duyet' and a.in_at < now() - interval '1 hour'
      and a.out_at is null and a.duyet_vao_at is null and a.nhac_vao_luc is null;
  insert into _bao select nd, 'duyet', e.full_name || ' (xuống ca ' || to_char(vn(a.out_at), 'HH24:MI') || ')'
    from attendance_days a join employees e on e.id = a.employee_id, lateral nguoi_duyet(a.employee_id) nd
    where a.work_date >= d - 2 and not a.absent and a.status = 'cho_duyet' and a.out_at < now() - interval '1 hour'
      and a.nhac_ra_luc is null;
  update attendance_days a set nhac_ra_luc = now()
    where a.work_date >= d - 2 and not a.absent and a.status = 'cho_duyet' and a.out_at < now() - interval '1 hour'
      and a.nhac_ra_luc is null;
  return query
    select g.ql, m.phone, g.loai, g.ds
    from (select b.ql, b.loai, string_agg(distinct b.ten, ', ') ds from _bao b group by b.ql, b.loai) g
    join employees m on m.id = g.ql;
end $$;
revoke execute on function can_bao_quan_ly(), nguoi_duyet(uuid) from public, anon, authenticated;
grant execute on function can_bao_quan_ly() to service_role;
