-- 20. Quản lý tự đăng ký ngày Off của mình (có thể chọn ngày đi làm thay), cấp trên duyệt.
-- Duyệt xong: ngày Off ghi vào lịch là Nghỉ (OFF); ngày làm thay ghi giờ 08:00–17:30 tại điểm chính.

create table if not exists dang_ky_off (
  id bigserial primary key,
  employee_id uuid not null references employees(id) on delete cascade,
  ngay_off date not null,
  lam_thay date,
  note text,
  status trang_thai_duyet not null default 'cho_duyet',
  approved_by uuid references employees(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  bao_luc timestamptz,
  check (lam_thay is null or lam_thay <> ngay_off)
);
create index if not exists dang_ky_off_emp on dang_ky_off (employee_id, ngay_off);
alter table dang_ky_off enable row level security;

drop policy if exists r_off on dang_ky_off;
create policy r_off on dang_ky_off for select to authenticated using (employee_id = (me()).id or can_approve(employee_id));
drop policy if exists i_off on dang_ky_off;
create policy i_off on dang_ky_off for insert to authenticated
  with check (employee_id = (me()).id and status = 'cho_duyet' and approved_by is null);
drop policy if exists d_off on dang_ky_off;
create policy d_off on dang_ky_off for delete to authenticated using (employee_id = (me()).id and status = 'cho_duyet');
grant select, insert, delete on dang_ky_off to authenticated;
grant all on dang_ky_off to service_role;
grant usage, select on sequence dang_ky_off_id_seq to authenticated, service_role;

create or replace function trg_off_kiem_tra() returns trigger language plpgsql as $$
begin
  if exists (select 1 from dang_ky_off o where o.employee_id = new.employee_id and o.id <> new.id and o.status <> 'tu_choi'
             and (o.ngay_off = new.ngay_off or o.lam_thay = new.ngay_off or o.ngay_off = new.lam_thay)) then
    raise exception 'Ngày này đã có trong một đăng ký Off khác.';
  end if;
  if thang_da_chot(new.ngay_off) or (new.lam_thay is not null and thang_da_chot(new.lam_thay)) then
    raise exception 'Tháng đã chốt công, không đăng ký được.';
  end if;
  return new;
end $$;
drop trigger if exists off_kiem_tra on dang_ky_off;
create trigger off_kiem_tra before insert on dang_ky_off for each row execute function trg_off_kiem_tra();

create or replace function duyet_off(oid bigint, dong_y boolean) returns void language plpgsql security definer as $$
declare o dang_ky_off; m employees := me(); em employees;
begin
  select * into o from dang_ky_off where id = oid;
  if not found then raise exception 'Không tìm thấy đăng ký'; end if;
  if not can_approve(o.employee_id) or (o.employee_id = m.id and m.role <> 'giam_doc') then
    raise exception 'Bạn không có quyền duyệt đăng ký này';
  end if;
  if o.status <> 'cho_duyet' then raise exception 'Đăng ký này đã xử lý rồi'; end if;
  update dang_ky_off set status = case when dong_y then 'da_duyet' else 'tu_choi' end::trang_thai_duyet,
    approved_by = m.id, approved_at = now() where id = oid;
  if not dong_y then return; end if;
  select * into em from employees where id = o.employee_id;
  insert into schedules (employee_id, work_date, site, start_at, end_at, is_off, created_by)
  values (em.id, o.ngay_off, em.main_site, null, null, true, m.id)
  on conflict (employee_id, work_date) do update set is_off = true, start_at = null, end_at = null, created_by = m.id;
  if o.lam_thay is not null then
    insert into schedules (employee_id, work_date, site, start_at, end_at, is_off, created_by)
    values (em.id, o.lam_thay, em.main_site, vn_ts(o.lam_thay, '08:00'), vn_ts(o.lam_thay, '17:30'), false, m.id)
    on conflict (employee_id, work_date) do update set is_off = false, start_at = excluded.start_at, end_at = excluded.end_at,
      site = coalesce(schedules.site, excluded.site), created_by = m.id;
  end if;
end $$;
grant execute on function duyet_off(bigint, boolean) to authenticated;

-- Xoá dữ liệu chạy thử: xoá cả đăng ký Off
create or replace function xoa_du_lieu_chay_thu() returns json language plpgsql security definer as $$
declare r json;
begin
  select json_build_object(
    'cham_cong', (select count(*) from punches), 'cong_ngay', (select count(*) from attendance_days),
    'don_nghi', (select count(*) from leaves), 'don_ca', (select count(*) from shift_requests),
    'lich', (select count(*) from schedules), 'chot', (select count(*) from month_locks),
    'cong_tac', (select count(*) from cong_tac), 'dang_ky_off', (select count(*) from dang_ky_off)) into r;
  delete from month_locks;
  delete from holiday_duty; delete from leaves; delete from shift_requests; delete from attendance_days;
  delete from punches; delete from schedules; delete from cong_tac; delete from dang_ky_off;
  delete from bao_ql_log; delete from reminder_log;
  return r;
end $$;
revoke execute on function xoa_du_lieu_chay_thu() from public, anon, authenticated;
grant execute on function xoa_du_lieu_chay_thu() to service_role;

-- Báo người duyệt khi có đăng ký Off mới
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
  -- Đơn công tác mới
  insert into _bao select nd, 'don', e.full_name || ' (công tác)'
    from (select distinct employee_id from cong_tac where status = 'cho_duyet' and bao_luc is null) c
    join employees e on e.id = c.employee_id, lateral nguoi_duyet(c.employee_id) nd;
  update cong_tac set bao_luc = now() where status = 'cho_duyet' and bao_luc is null;
  -- Đăng ký ngày Off mới của quản lý
  insert into _bao select nd, 'don', e.full_name || ' (ngày Off)'
    from (select distinct employee_id from dang_ky_off where status = 'cho_duyet' and bao_luc is null) o
    join employees e on e.id = o.employee_id, lateral nguoi_duyet(o.employee_id) nd;
  update dang_ky_off set bao_luc = now() where status = 'cho_duyet' and bao_luc is null;
  -- Ngày công tác đã duyệt: giữ đủ công dù lịch ca thay đổi sau khi duyệt
  perform ap_lai_cong_tac();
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
  -- Đề nghị trực lễ mới gửi Giám đốc
  insert into _bao select gd.id, 'truc', e.full_name || ' (' || to_char(t.day, 'DD/MM') || ')'
    from de_nghi_truc_le t join employees e on e.id = t.created_by, employees gd
    where t.status = 'cho_gd' and t.bao_luc is null and gd.role = 'giam_doc' and gd.active;
  update de_nghi_truc_le set bao_luc = now() where status = 'cho_gd' and bao_luc is null;
  -- Nhắc gửi lịch tuần sau: chiều Thứ Bảy (từ 17:00) và sáng Chủ nhật (trước 12:00), mỗi buổi một lần
  if (extract(dow from d) = 6 and vn(now())::time >= time '17:00') or (extract(dow from d) = 0 and vn(now())::time between time '07:00' and time '12:00') then
    insert into _bao select q.id, 'lich', 'tuần ' || to_char(date_trunc('week', d + 7), 'DD/MM')
      from employees q
      where q.active and q.role::text in ('quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan')
        and not exists (select 1 from lich_tuan_gui g where g.week = date_trunc('week', d + 7)::date and g.created_by = q.id)
        and not exists (select 1 from bao_lich_log b where b.week = date_trunc('week', d + 7)::date and b.ql = q.id and b.ngay = d);
    insert into bao_lich_log select date_trunc('week', d + 7)::date, b.ql, d from _bao b where b.loai = 'lich' on conflict do nothing;
  end if;
  -- Kỳ lễ vừa hết: lập đề xuất chi tiền lễ, báo Giám đốc và kế toán
  if tao_de_xuat_chi_le() > 0 then
    insert into _bao select x.id, 'chi', 'Đã lập đề xuất chi tiền lễ 500.000 đ/ngày' from employees x where x.active and x.role in ('giam_doc', 'ke_toan');
  end if;
  return query
    select g.ql, m.phone, g.loai, g.ds
    from (select b.ql, b.loai, string_agg(distinct b.ten, ', ') ds from _bao b group by b.ql, b.loai) g
    join employees m on m.id = g.ql;
end $$;
revoke execute on function can_bao_quan_ly() from public, anon, authenticated;
grant execute on function can_bao_quan_ly() to service_role;
