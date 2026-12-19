-- 15. Báo lịch công tác: nhân viên báo ngày đi, ngày về, nơi đến. Người duyệt đơn phép duyệt.
-- Đơn đã duyệt: những ngày có ca trong khoảng đó được tính đủ công, không cần chấm, không bị nhắc, không bị đánh vắng.

create table if not exists cong_tac (
  id bigserial primary key,
  employee_id uuid not null references employees(id) on delete cascade,
  tu date not null,
  den date not null,
  noi_den text not null,
  ly_do text,
  note text,
  dinh_kem text,
  status trang_thai_duyet not null default 'cho_duyet',
  approved_by uuid references employees(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  bao_luc timestamptz,
  check (den >= tu and den - tu <= 60)
);
create index if not exists cong_tac_emp on cong_tac (employee_id, tu);
alter table cong_tac enable row level security;

alter table attendance_days add column if not exists cong_tac bigint references cong_tac(id) on delete set null;

drop policy if exists r_ct on cong_tac;
create policy r_ct on cong_tac for select to authenticated using (employee_id = (me()).id or can_approve(employee_id));
drop policy if exists i_ct on cong_tac;
create policy i_ct on cong_tac for insert to authenticated
  with check (employee_id = (me()).id and status = 'cho_duyet' and approved_by is null);
drop policy if exists d_ct on cong_tac;
create policy d_ct on cong_tac for delete to authenticated using (employee_id = (me()).id and status = 'cho_duyet');
grant select, insert, delete on cong_tac to authenticated;
grant all on cong_tac to service_role;
grant usage, select on sequence cong_tac_id_seq to authenticated, service_role;

-- Không cho báo trùng ngày với đơn công tác khác đang chờ hoặc đã duyệt
create or replace function trg_ct_trung() returns trigger language plpgsql as $$
begin
  if exists (select 1 from cong_tac c where c.employee_id = new.employee_id and c.id <> new.id and c.status <> 'tu_choi'
             and c.tu <= new.den and c.den >= new.tu) then
    raise exception 'Đã có lịch công tác trùng ngày này rồi.';
  end if;
  if thang_da_chot(new.tu) then raise exception 'Tháng % đã chốt công, không báo công tác được.', to_char(new.tu, 'MM/YYYY'); end if;
  return new;
end $$;
drop trigger if exists ct_trung on cong_tac;
create trigger ct_trung before insert on cong_tac for each row execute function trg_ct_trung();

-- Ghi đủ công cho các ngày công tác (tháng đã chốt thì bỏ qua)
create or replace function ap_cong_tac(cid bigint) returns int language plpgsql security definer as $$
declare c cong_tac; em employees; d date; sh record; r record; n int := 0; cg numeric; mins int;
begin
  select * into c from cong_tac where id = cid;
  if c.status <> 'da_duyet' then return 0; end if;
  select * into em from employees where id = c.employee_id;
  for d in select generate_series(c.tu, c.den, interval '1 day')::date loop
    continue when thang_da_chot(d);
    select * into sh from shift_of(em.id, d);
    if not sh.off and sh.s is not null then
      select * into r from day_numbers(em.id, d, sh.s, sh.e);
      cg := r.c; mins := r.mins;
      if em.kieu in ('truc_24_48', 'truc_48_48') then cg := 0; end if;  -- trực: không trừ ca vắng là đủ công
    elsif em.kieu in ('ca_7', 'ca_8', 'tai_xe')
          and not exists (select 1 from schedules s where s.employee_id = em.id and s.work_date = d)
          and not (extract(dow from d) = 0 and em.off_rule in ('CN', 'CN_CHIEU_T7'))
          and not exists (select 1 from holidays h where h.day = d and h.paid) then
      cg := 1; mins := round(coalesce(em.hours_per_day, 8) * 60);  -- NV ca chưa có lịch: tính 1 công
    else
      continue;  -- ngày nghỉ của người đó
    end if;
    continue when exists (select 1 from attendance_days x where x.employee_id = em.id and x.work_date = d
                          and x.cong_tac = c.id and x.cong >= cg);  -- đã ghi rồi
    insert into attendance_days as t (employee_id, work_date, worked_min, cong, absent, status, approved_by, approved_at,
        edited_by, edited_at, edit_reason, cong_tac)
    values (em.id, d, mins, cg, false, 'da_duyet', c.approved_by, now(), c.approved_by, now(), 'Công tác: ' || c.noi_den, c.id)
    on conflict (employee_id, work_date) do update set worked_min = greatest(t.worked_min, excluded.worked_min),
        cong = greatest(t.cong, excluded.cong), absent = false, late_min = 0, early_min = 0, status = 'da_duyet',
        approved_by = excluded.approved_by, approved_at = now(), edited_by = excluded.edited_by, edited_at = now(),
        edit_reason = excluded.edit_reason, cong_tac = excluded.cong_tac;
    insert into reminder_log(employee_id, work_date) values (em.id, d) on conflict do nothing;
    insert into bao_ql_log(employee_id, work_date) values (em.id, d) on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function ap_cong_tac(bigint) from public, anon, authenticated;

-- Gỡ công của đơn công tác (khi huỷ): ngày không chấm thì xoá, ngày có chấm thì tính lại theo giờ chấm
create or replace function go_cong_tac(cid bigint) returns void language plpgsql security definer as $$
declare a attendance_days;
begin
  for a in select * from attendance_days where cong_tac = cid loop
    continue when thang_da_chot(a.work_date);
    delete from reminder_log where employee_id = a.employee_id and work_date = a.work_date;
    delete from bao_ql_log where employee_id = a.employee_id and work_date = a.work_date;
    if a.in_at is null then
      delete from attendance_days where employee_id = a.employee_id and work_date = a.work_date;
    else
      update attendance_days set cong_tac = null, edited_by = null, edited_at = null, edit_reason = null, status = 'cho_duyet'
        where employee_id = a.employee_id and work_date = a.work_date;
      perform recompute_day(a.employee_id, a.work_date);
    end if;
  end loop;
end $$;
revoke execute on function go_cong_tac(bigint) from public, anon, authenticated;

-- Duyệt / từ chối / huỷ đơn công tác (người duyệt đơn phép của nhân viên đó)
-- hanh_dong: 'duyet', 'tu_choi', 'huy' (huỷ đơn đã duyệt)
create or replace function duyet_cong_tac(cid bigint, hanh_dong text) returns int language plpgsql security definer as $$
declare c cong_tac; m employees := me();
begin
  select * into c from cong_tac where id = cid;
  if not found then raise exception 'Không tìm thấy đơn'; end if;
  if not can_approve(c.employee_id) or (c.employee_id = m.id and m.role <> 'giam_doc') then
    raise exception 'Bạn không có quyền duyệt đơn này';
  end if;
  if thang_da_chot(c.tu) then raise exception 'Tháng % đã chốt công.', to_char(c.tu, 'MM/YYYY'); end if;
  if hanh_dong = 'duyet' then
    if c.status <> 'cho_duyet' then raise exception 'Đơn này đã xử lý rồi'; end if;
    update cong_tac set status = 'da_duyet', approved_by = m.id, approved_at = now() where id = cid;
    return ap_cong_tac(cid);
  elsif hanh_dong = 'tu_choi' then
    if c.status <> 'cho_duyet' then raise exception 'Đơn này đã xử lý rồi'; end if;
    update cong_tac set status = 'tu_choi', approved_by = m.id, approved_at = now() where id = cid;
  elsif hanh_dong = 'huy' then
    if c.status <> 'da_duyet' then raise exception 'Chỉ huỷ được đơn đã duyệt'; end if;
    perform go_cong_tac(cid);
    update cong_tac set status = 'tu_choi', approved_by = m.id, approved_at = now(),
      note = coalesce(note || ' · ', '') || 'Đã huỷ bởi ' || m.full_name where id = cid;
  else
    raise exception 'Thao tác không hợp lệ';
  end if;
  return 0;
end $$;
grant execute on function duyet_cong_tac(bigint, text) to authenticated;

-- Lịch xếp sau khi duyệt (VD quản lý xếp ca cho ngày công tác) vẫn giữ đủ công: chạy lại cho đơn còn hiệu lực
create or replace function ap_lai_cong_tac() returns int language plpgsql security definer as $$
declare c record; n int := 0;
begin
  for c in select id from cong_tac where status = 'da_duyet' and den >= vn(now())::date - 1 loop
    n := n + ap_cong_tac(c.id);
  end loop;
  return n;
end $$;
revoke execute on function ap_lai_cong_tac() from public, anon, authenticated;

-- Tổng quan: người đang công tác hiện là "cong_tac" ở cột nghỉ
create or replace function tong_quan(d date)
returns table(employee_id uuid, full_name text, department text, site text, s timestamptz, e timestamptz, off boolean,
              in_at timestamptz, out_at timestamptz, late_min int, absent boolean, nghi text, status text)
language plpgsql stable security definer as $$
declare em employees; x record; a attendance_days;
begin
  if (me()).id is null or (me()).role = 'nhan_vien' then raise exception 'Không có quyền'; end if;
  for em in select * from employees where active and kieu <> 'co_dinh' and can_approve(id) order by department, full_name loop
    select * into x from shift_of(em.id, d);
    select * into a from attendance_days where attendance_days.employee_id = em.id and work_date = d;
    employee_id := em.id; full_name := em.full_name; department := em.department; site := x.site;
    s := x.s; e := x.e; off := coalesce(x.off, true);
    in_at := a.in_at; out_at := a.out_at; late_min := coalesce(a.late_min, 0); absent := coalesce(a.absent, false);
    status := a.status::text;
    nghi := (select l.loai::text from leaves l where l.employee_id = em.id and l.day = d and l.status = 'da_duyet' limit 1);
    if nghi is null and exists (select 1 from cong_tac c where c.employee_id = em.id and c.status = 'da_duyet' and d between c.tu and c.den) then
      nghi := 'cong_tac';
    end if;
    return next;
  end loop;
end $$;

-- Xoá dữ liệu chạy thử: xoá cả đơn công tác
create or replace function xoa_du_lieu_chay_thu() returns json language plpgsql security definer as $$
declare r json;
begin
  select json_build_object(
    'cham_cong', (select count(*) from punches), 'cong_ngay', (select count(*) from attendance_days),
    'don_nghi', (select count(*) from leaves), 'don_ca', (select count(*) from shift_requests),
    'lich', (select count(*) from schedules), 'chot', (select count(*) from month_locks),
    'cong_tac', (select count(*) from cong_tac)) into r;
  delete from month_locks;
  delete from holiday_duty; delete from leaves; delete from shift_requests; delete from attendance_days;
  delete from punches; delete from schedules; delete from cong_tac;
  delete from bao_ql_log; delete from reminder_log;
  return r;
end $$;
revoke execute on function xoa_du_lieu_chay_thu() from public, anon, authenticated;
grant execute on function xoa_du_lieu_chay_thu() to service_role;

-- Báo quản lý: thêm đơn công tác mới; giữ đủ công ngày công tác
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
