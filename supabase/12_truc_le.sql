-- Trực ngày lễ cần Giám đốc xác nhận (11/12/2026). Chạy được nhiều lần.
-- Trưởng bộ phận / quản lý chọn người trực (nháp) -> trả lời câu hỏi kiểm tra -> gửi đề nghị -> Giám đốc duyệt hoặc trả lại.
alter table holiday_duty add column if not exists trang_thai text not null default 'da_duyet';
alter table holiday_duty drop constraint if exists holiday_duty_trang_thai_check;
alter table holiday_duty add constraint holiday_duty_trang_thai_check check (trang_thai in ('nhap', 'cho_gd', 'da_duyet'));
alter table holiday_duty add column if not exists de_nghi_id bigint;

create table if not exists de_nghi_truc_le (
  id bigserial primary key,
  day date not null references holidays(day) on delete cascade,
  created_by uuid not null references employees(id) on delete cascade,
  hang text check (hang in ('it', 'vua', 'nhieu')),
  ghi_chu text,
  so_nguoi int not null default 0,
  status text not null default 'cho_gd' check (status in ('cho_gd', 'da_duyet', 'tra_lai')),
  gd_note text, gd_by uuid references employees(id), gd_at timestamptz,
  bao_luc timestamptz,
  created_at timestamptz not null default now(),
  unique (day, created_by)
);
alter table de_nghi_truc_le enable row level security;
drop policy if exists r_dntl on de_nghi_truc_le;
create policy r_dntl on de_nghi_truc_le for select to authenticated using (created_by = (me()).id or is_office());
grant select on de_nghi_truc_le to authenticated;
grant all on de_nghi_truc_le to service_role;
grant usage on sequence de_nghi_truc_le_id_seq to service_role;

-- Người không phải Giám đốc: thêm người trực chỉ ở dạng nháp; không tự đổi sang đã duyệt; không xoá người đã gửi / đã duyệt
create or replace function trg_truc_le_quyen() returns trigger language plpgsql as $$
begin
  if coalesce((me()).role::text, '') = 'giam_doc' or current_user in ('postgres', 'service_role') or current_setting('cc.noi_bo', true) = 'co' then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then new.trang_thai := 'nhap'; new.de_nghi_id := null; return new; end if;
  if tg_op = 'DELETE' then
    if old.trang_thai <> 'nhap' then raise exception 'Người này đã gửi Giám đốc hoặc đã được duyệt, chỉ Giám đốc bỏ được.'; end if;
    return old;
  end if;
  if new.trang_thai is distinct from old.trang_thai then raise exception 'Chỉ Giám đốc xác nhận trực lễ.'; end if;
  return new;
end $$;
drop trigger if exists truc_le_quyen on holiday_duty;
create trigger truc_le_quyen before insert or update or delete on holiday_duty for each row execute function trg_truc_le_quyen();

-- Gửi đề nghị: các người trực nháp (trong phạm vi mình quản lý) của ngày đó chuyển sang chờ Giám đốc
create or replace function gui_de_nghi_truc(d date, hang text, ghi_chu text) returns int
language plpgsql security definer as $$
#variable_conflict use_variable
declare m employees := me(); did bigint; n int;
begin
  if m.id is null or m.role = 'nhan_vien' then raise exception 'Không có quyền'; end if;
  if hang not in ('it', 'vua', 'nhieu') then raise exception 'Chọn lượng hàng, khách dự kiến'; end if;
  select count(*) into n from holiday_duty h where h.day = d and h.trang_thai = 'nhap' and can_approve(h.employee_id);
  if n = 0 then raise exception 'Chưa chọn người trực mới nào để gửi.'; end if;
  insert into de_nghi_truc_le as t (day, created_by, hang, ghi_chu, so_nguoi, status)
    values (d, m.id, hang, nullif(trim(ghi_chu), ''), n, 'cho_gd')
    on conflict (day, created_by) do update set hang = excluded.hang, ghi_chu = excluded.ghi_chu, status = 'cho_gd',
      so_nguoi = (select count(*) from holiday_duty h2 where h2.de_nghi_id = t.id and h2.trang_thai <> 'nhap') + excluded.so_nguoi,
      gd_note = null, gd_by = null, gd_at = null, bao_luc = null, created_at = now()
    returning id into did;
  perform set_config('cc.noi_bo', 'co', true);
  update holiday_duty h set trang_thai = 'cho_gd', de_nghi_id = did where h.day = d and h.trang_thai = 'nhap' and can_approve(h.employee_id);
  perform set_config('cc.noi_bo', '', true);
  return n;
end $$;
revoke execute on function gui_de_nghi_truc(date, text, text) from public, anon;
grant execute on function gui_de_nghi_truc(date, text, text) to authenticated;

-- Giám đốc duyệt hoặc trả lại (trả lại thì người trực về dạng nháp để quản lý sửa)
create or replace function gd_duyet_truc(dn bigint, dong_y boolean, ghi_chu text) returns void
language plpgsql security definer as $$
#variable_conflict use_variable
declare m employees := me();
begin
  if m.role::text <> 'giam_doc' then raise exception 'Chỉ Giám đốc xác nhận trực lễ.'; end if;
  perform set_config('cc.noi_bo', 'co', true);
  if dong_y then
    update holiday_duty set trang_thai = 'da_duyet' where de_nghi_id = dn and trang_thai = 'cho_gd';
    update de_nghi_truc_le set status = 'da_duyet', gd_note = nullif(trim(ghi_chu), ''), gd_by = m.id, gd_at = now() where id = dn;
  else
    if coalesce(trim(ghi_chu), '') = '' then raise exception 'Ghi lý do trả lại để quản lý điều chỉnh.'; end if;
    update holiday_duty set trang_thai = 'nhap' where de_nghi_id = dn and trang_thai = 'cho_gd';
    update de_nghi_truc_le set status = 'tra_lai', gd_note = trim(ghi_chu), gd_by = m.id, gd_at = now() where id = dn;
  end if;
  perform set_config('cc.noi_bo', '', true);
end $$;
revoke execute on function gd_duyet_truc(bigint, boolean, text) from public, anon;
grant execute on function gd_duyet_truc(bigint, boolean, text) to authenticated;

-- Tiền ngày lễ: chỉ tính lịch trực đã được Giám đốc duyệt, hoặc người thực tế đã chấm công ngày lễ
create or replace function tien_le(emp uuid, m date) returns numeric language sql stable security definer as $$
  select coalesce(sum(t.bonus), 0) from (
    select h.day, max(coalesce(d.bonus, 500000)) bonus
    from holidays h
    left join holiday_duty d on d.day = h.day and d.employee_id = emp and d.trang_thai = 'da_duyet'
    left join attendance_days a on a.work_date = h.day and a.employee_id = emp and not a.absent and a.in_at is not null
    where h.paid and date_trunc('month', h.day) = date_trunc('month', m) and (d.day is not null or a.work_date is not null)
    group by h.day) t
$$;


-- ---------- Đề xuất chi tiền lễ ngay khi hết kỳ lễ (11/12/2026) ----------
-- Kỳ lễ = các ngày lễ có lương liền nhau. Hết kỳ, app tự lập danh sách: mỗi người số ngày đi làm/trực × 500.000 đ.
-- Giám đốc duyệt, kế toán bấm "Đã chi". Khoản đã chi riêng không cộng lại vào lương cuối tháng.
create table if not exists chi_tien_le (
  ky_tu date not null, ky_den date not null,
  employee_id uuid not null references employees(id) on delete cascade,
  so_ngay int not null, so_tien numeric(14,0) not null,
  status text not null default 'de_xuat' check (status in ('de_xuat', 'da_duyet', 'da_chi')),
  duyet_by uuid references employees(id), duyet_at timestamptz, chi_by uuid references employees(id), chi_at timestamptz,
  primary key (ky_tu, employee_id)
);
alter table chi_tien_le enable row level security;
drop policy if exists r_ctl on chi_tien_le;
create policy r_ctl on chi_tien_le for select to authenticated using (employee_id = (me()).id or is_office());
grant select on chi_tien_le to authenticated;
grant all on chi_tien_le to service_role;

-- Ngày lễ của một người được tính tiền (trực đã duyệt hoặc có chấm công), trong khoảng ngày
create or replace function ngay_le_duoc_tien(emp uuid, d1 date, d2 date) returns table(day date, bonus numeric)
language sql stable security definer as $$
  select h.day, max(coalesce(d.bonus, 500000))
  from holidays h
  left join holiday_duty d on d.day = h.day and d.employee_id = emp and d.trang_thai = 'da_duyet'
  left join attendance_days a on a.work_date = h.day and a.employee_id = emp and not a.absent and a.in_at is not null
  where h.paid and h.day between d1 and d2 and (d.day is not null or a.work_date is not null)
  group by h.day
$$;
revoke execute on function ngay_le_duoc_tien(uuid, date, date) from public, anon, authenticated;

-- Lập đề xuất cho các kỳ lễ vừa kết thúc (trong 30 ngày qua) mà chưa lập. Trả về số kỳ mới lập.
create or replace function tao_de_xuat_chi_le() returns int language plpgsql security definer as $$
declare k record; n int := 0; today date := vn(now())::date;
begin
  if current_user not in ('postgres', 'service_role') and not is_office() then raise exception 'Không có quyền'; end if;
  for k in
    with h as (select day, day - (row_number() over (order by day))::int as g from holidays where paid)
    select min(day) tu, max(day) den from h group by g
  loop
    continue when k.den >= today or k.den < today - 30;
    continue when exists (select 1 from chi_tien_le c where c.ky_tu = k.tu);
    insert into chi_tien_le (ky_tu, ky_den, employee_id, so_ngay, so_tien)
      select k.tu, k.den, e.id, count(*), sum(x.bonus)
      from employees e, lateral ngay_le_duoc_tien(e.id, k.tu, k.den) x
      group by e.id;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke execute on function tao_de_xuat_chi_le() from public, anon;
grant execute on function tao_de_xuat_chi_le() to authenticated;

-- Giám đốc duyệt chi; kế toán (hoặc Giám đốc) đánh dấu đã chi
create or replace function xu_ly_chi_le(ky date, buoc text) returns void language plpgsql security definer as $$
declare m employees := me();
begin
  if buoc = 'duyet' then
    if m.role::text <> 'giam_doc' then raise exception 'Chỉ Giám đốc duyệt chi.'; end if;
    update chi_tien_le set status = 'da_duyet', duyet_by = m.id, duyet_at = now() where ky_tu = ky and status = 'de_xuat';
  elsif buoc = 'da_chi' then
    if not is_office() then raise exception 'Không có quyền'; end if;
    update chi_tien_le set status = 'da_chi', chi_by = m.id, chi_at = now() where ky_tu = ky and status = 'da_duyet';
  else raise exception 'Bước không đúng'; end if;
end $$;
revoke execute on function xu_ly_chi_le(date, text) from public, anon;
grant execute on function xu_ly_chi_le(date, text) to authenticated;

-- Tiền lễ đã chi riêng trong tháng (để trừ ra khỏi lương cuối tháng, tránh trả 2 lần)
create or replace function da_chi_le(emp uuid, m date) returns numeric language sql stable security definer as $$
  select coalesce(sum(x.bonus), 0)
  from ngay_le_duoc_tien(emp, date_trunc('month', m)::date, (date_trunc('month', m) + interval '1 month - 1 day')::date) x
  where exists (select 1 from chi_tien_le c where c.employee_id = emp and c.status = 'da_chi' and x.day between c.ky_tu and c.ky_den)
$$;
revoke execute on function da_chi_le(uuid, date) from public, anon, authenticated;


-- ---------- Gửi lịch ca tuần (11/12/2026): trưởng bộ phận/quản lý gửi lịch tuần sau chậm nhất 12:00 Chủ nhật ----------
create table if not exists lich_tuan_gui (
  week date not null,                       -- thứ Hai của tuần
  created_by uuid not null references employees(id) on delete cascade,
  gui_luc timestamptz not null default now(),
  dung_han boolean not null default true,
  ghi_chu text,
  primary key (week, created_by)
);
alter table lich_tuan_gui enable row level security;
drop policy if exists r_ltg on lich_tuan_gui;
create policy r_ltg on lich_tuan_gui for select to authenticated using (created_by = (me()).id or is_office());
grant select on lich_tuan_gui to authenticated;
grant all on lich_tuan_gui to service_role;
create table if not exists bao_lich_log (week date, ql uuid, ngay date, primary key (week, ql, ngay));
alter table bao_lich_log enable row level security;
grant all on bao_lich_log to service_role;

create or replace function gui_lich_tuan(w date, ghi_chu text) returns void language plpgsql security definer as $$
#variable_conflict use_variable
declare m employees := me(); han timestamptz;
begin
  if m.id is null or m.role = 'nhan_vien' then raise exception 'Không có quyền'; end if;
  w := date_trunc('week', w)::date;
  han := vn_ts(w - 1, '12:00');
  insert into lich_tuan_gui as t (week, created_by, gui_luc, dung_han, ghi_chu) values (w, m.id, now(), now() <= han, nullif(trim(ghi_chu), ''))
    on conflict (week, created_by) do update set gui_luc = now(), ghi_chu = excluded.ghi_chu, dung_han = t.dung_han;
end $$;
revoke execute on function gui_lich_tuan(date, text) from public, anon;
grant execute on function gui_lich_tuan(date, text) to authenticated;

-- Báo: thêm loại 'truc' (đề nghị trực lễ gửi Giám đốc)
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
revoke execute on function can_bao_quan_ly(), nguoi_duyet(uuid) from public, anon, authenticated;
grant execute on function can_bao_quan_ly() to service_role;

-- Lương: trừ tiền lễ đã chi riêng
drop function if exists luong_thang(date);
create or replace function luong_thang(m date)
returns table(employee_id uuid, code text, full_name text, cong numeric, chuan numeric, tong_thu_nhap numeric, truc_le numeric,
              gio_lt numeric, cong_lt numeric, tien_lt numeric, phep_con numeric, da_chi_le numeric, luong numeric)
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
    da_chi_le := da_chi_le(e.id, m);
    luong := round(tong_thu_nhap * (cong - cong_lt) / nullif(chuan, 0) + truc_le - da_chi_le + tien_lt, 0);
    return next;
  end loop;
end $$;
grant execute on function luong_thang(date) to authenticated;

drop function if exists the_luong_cua_toi(date);
create or replace function the_luong_cua_toi(m date)
returns table(cong numeric, chuan numeric, base numeric, trach_nhiem numeric, an_trua numeric, dien_thoai numeric,
              xang_xe numeric, nha_o numeric, ho_tro_them numeric, tong_thu_nhap numeric, truc_le numeric,
              gio_lt numeric, tien_lt numeric, cong_lt numeric, da_chi_le numeric,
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
  da_chi_le := da_chi_le(em.id, m);
  luong := round(tong_thu_nhap * (cong - cong_lt) / nullif(chuan, 0) + truc_le - da_chi_le + tien_lt, 0);
  select round(coalesce(sum(a.worked_min), 0) / 60.0, 1), coalesce(sum(a.late_min + a.early_min), 0)::int
    into gio_lam, phut_tre from attendance_days a where a.employee_id = em.id and date_trunc('month', a.work_date) = m;
  return next;
end $$;
revoke execute on function the_luong_cua_toi(date) from public, anon;
grant execute on function the_luong_cua_toi(date) to authenticated;
