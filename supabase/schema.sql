-- Chấm công HNT Logistics và Khải San Food
-- Cơ sở dữ liệu Supabase (Postgres). Dán toàn bộ file vào Supabase > SQL Editor > Run.
-- Quy tắc theo tài liệu yêu cầu: https://claude.ai/artifact/6HXzfuw6QfCxjRogkbgpH2

create extension if not exists pgcrypto;

-- ---------- Danh mục ----------
create type kieu_cong as enum ('hanh_chinh','ca_7','ca_8','tai_xe','truc_24_48','truc_48_48','co_dinh');  -- co_dinh: lương cố định tháng, không chấm công
create type vai_tro as enum ('nhan_vien','quan_ly_cua_hang','quan_ly_chuoi','ke_toan','giam_doc');
create type trang_thai_duyet as enum ('cho_duyet','da_duyet','tu_choi');
create type loai_nghi as enum ('phep_co_luong','khong_luong','nua_ngay_co_luong','nua_ngay_khong_luong');

create table sites (
  code text primary key,                -- PN, TP, Q2, RVS, RC, HO, DP
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  radius_m integer not null default 150,
  open_time time,
  close_time time,
  approver_id uuid                      -- người duyệt công tại điểm (FK thêm bên dưới)
);

create table departments (
  code text primary key,                -- KT, CT, OPS, DEPOT, KSF_CH, KSF_MKT, KSF_GH, BGD
  name text not null,
  mang text not null                    -- 'Logistics' | 'Khải San Food' | 'Chung'
);

create table employees (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,            -- Mã NV
  full_name text not null,
  phone text unique not null,           -- đăng nhập bằng số điện thoại
  auth_user_id uuid unique,             -- liên kết tài khoản Supabase Auth
  department text references departments(code),
  title text,
  role vai_tro not null default 'nhan_vien',
  main_site text references sites(code),
  extra_sites text[] not null default '{}',   -- điểm được chấm thêm
  any_store boolean not null default false,    -- quản lý chuỗi: chấm ở bất kỳ cửa hàng
  kieu kieu_cong not null,
  hours_per_day numeric(4,2),           -- ca_7=7, ca_8=8, tai_xe=7.5; null với hành chính/trực
  off_rule text not null default 'CN',  -- 'CN' | 'CN_CHIEU_T7' | '1_NGAY_THANG' | 'LICH_TRUC'
  deduct_late boolean not null default false,  -- true: NV cửa hàng, tài xế
  approver_id uuid references employees(id),
  start_date date,
  contract_date date,
  in_tax_payroll boolean not null default true,
  active boolean not null default true,
  note text
);
alter table sites add constraint sites_approver_fk foreign key (approver_id) references employees(id);

-- Mức lương: bảng riêng, chỉ kế toán và giám đốc đọc được
create table salaries (
  employee_id uuid references employees(id) on delete cascade,
  effective_month date not null,        -- ngày 01 của tháng áp dụng
  base numeric(14,0) not null default 0,
  trach_nhiem numeric(14,0) not null default 0,
  an_trua numeric(14,0) not null default 0,
  dien_thoai numeric(14,0) not null default 0,
  xang_xe numeric(14,0) not null default 0,
  nha_o numeric(14,0) not null default 0,
  ho_tro_them numeric(14,0) not null default 0,
  luong_bh numeric(14,0) not null default 0,
  nguoi_phu_thuoc integer not null default 0,
  primary key (employee_id, effective_month)
);

-- ---------- Lịch ----------
create table shift_templates (
  code text primary key,                -- PN-S, PN-C ...
  site text references sites(code),
  name text not null,
  start_time time not null,
  end_time time not null
);

-- Một dòng = một ca của một người trong một ngày (ngày nghỉ = không có dòng, hoặc is_off)
create table schedules (
  id bigserial primary key,
  employee_id uuid references employees(id) on delete cascade,
  work_date date not null,
  site text references sites(code),
  start_at timestamptz,                 -- trực 24h/48h: kết thúc sang ngày sau
  end_at timestamptz,
  is_off boolean not null default false,
  created_by uuid references employees(id),
  unique (employee_id, work_date)
);

-- Chu kỳ trực OPS/depot: app tự sinh lịch từ ngày bắt đầu
create table duty_cycles (
  employee_id uuid primary key references employees(id) on delete cascade,
  kieu kieu_cong not null check (kieu in ('truc_24_48','truc_48_48')),
  first_start timestamptz not null,
  site text references sites(code)
);

-- ---------- Chấm công ----------
create table punches (
  id bigserial primary key,
  employee_id uuid references employees(id) on delete cascade,
  kind text not null check (kind in ('vao','ra')),
  at timestamptz not null default now(),
  site text references sites(code),
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  distance_m double precision,
  photo_path text not null,             -- Supabase Storage: bucket 'punch-photos'
  device_info text
);

-- Kết quả công từng ngày, người duyệt chốt
create table attendance_days (
  employee_id uuid references employees(id) on delete cascade,
  work_date date not null,
  in_at timestamptz,
  out_at timestamptz,
  late_min integer not null default 0,
  early_min integer not null default 0,
  worked_min integer not null default 0,
  cong numeric(5,3) not null default 0,
  absent boolean not null default false,
  status trang_thai_duyet not null default 'cho_duyet',
  approved_by uuid references employees(id),
  approved_at timestamptz,
  edited_by uuid references employees(id),
  edited_at timestamptz,
  edit_reason text,
  primary key (employee_id, work_date)
);

create table holidays (
  day date primary key,
  name text not null,
  paid boolean not null default true
);

create table holiday_duty (               -- trực lễ, +500.000 đ/ngày
  employee_id uuid references employees(id) on delete cascade,
  day date references holidays(day),
  bonus numeric(14,0) not null default 500000,
  primary key (employee_id, day)
);

create table leaves (
  id bigserial primary key,
  employee_id uuid references employees(id) on delete cascade,
  day date not null,
  loai loai_nghi not null,
  status trang_thai_duyet not null default 'cho_duyet',
  approved_by uuid references employees(id),
  note text
);

create table leave_balance (
  employee_id uuid references employees(id) on delete cascade,
  year integer not null,
  entitled numeric(5,1) not null,
  carried numeric(5,1) not null default 0,
  primary key (employee_id, year)
);

create table month_locks (
  month date primary key,               -- ngày 01 của tháng
  locked_by uuid references employees(id),
  locked_at timestamptz not null default now()
);

-- ---------- Hàm trợ giúp ----------
create or replace function me() returns employees language sql stable security definer as $$
  select * from employees where auth_user_id = auth.uid() limit 1
$$;

create or replace function is_office() returns boolean language sql stable security definer as $$
  select coalesce((select role in ('ke_toan','giam_doc') from employees where auth_user_id = auth.uid()), false)
$$;

-- Người hiện tại có được duyệt nhân viên này không
create or replace function can_approve(emp uuid) returns boolean language sql stable security definer as $$
  select is_office() or exists (
    select 1 from employees e, employees m
    where e.id = emp and m.auth_user_id = auth.uid()
      and (e.approver_id = m.id
           or (m.role = 'quan_ly_chuoi' and e.department like 'KSF%')
           or (m.role = 'quan_ly_cua_hang' and e.main_site = m.main_site and e.role = 'nhan_vien'))
  )
$$;

-- Công chuẩn của một người trong tháng (lễ hưởng lương vẫn tính vào chuẩn)
create or replace function cong_chuan(emp uuid, m date) returns numeric language plpgsql stable as $$
declare e employees; d date; n numeric := 0; last date := (date_trunc('month', m) + interval '1 month - 1 day')::date;
begin
  select * into e from employees where id = emp;
  for d in select generate_series(date_trunc('month', m)::date, last, '1 day')::date loop
    if e.off_rule = 'CN' and extract(dow from d) = 0 then continue; end if;
    if e.off_rule = 'CN_CHIEU_T7' then
      if extract(dow from d) = 0 then continue; end if;
      if extract(dow from d) = 6 then n := n + 0.5; continue; end if;
    end if;
    n := n + 1;
  end loop;
  if e.off_rule = '1_NGAY_THANG' then n := n - 1; end if;
  return n;
end $$;

-- ---------- Bảo mật theo dòng (RLS) ----------
alter table sites enable row level security;
alter table departments enable row level security;
alter table employees enable row level security;
alter table salaries enable row level security;
alter table shift_templates enable row level security;
alter table schedules enable row level security;
alter table duty_cycles enable row level security;
alter table punches enable row level security;
alter table attendance_days enable row level security;
alter table holidays enable row level security;
alter table holiday_duty enable row level security;
alter table leaves enable row level security;
alter table leave_balance enable row level security;
alter table month_locks enable row level security;

-- Danh mục: ai đăng nhập cũng đọc được; chỉ kế toán, giám đốc sửa
create policy r_sites on sites for select to authenticated using (true);
create policy w_sites on sites for all to authenticated using (is_office()) with check (is_office());
create policy r_dept on departments for select to authenticated using (true);
create policy w_dept on departments for all to authenticated using (is_office()) with check (is_office());
create policy r_tpl on shift_templates for select to authenticated using (true);
create policy w_tpl on shift_templates for all to authenticated
  using (is_office() or (me()).role in ('quan_ly_cua_hang','quan_ly_chuoi'))
  with check (is_office() or (me()).role in ('quan_ly_cua_hang','quan_ly_chuoi'));
create policy r_hol on holidays for select to authenticated using (true);
create policy w_hol on holidays for all to authenticated using (is_office()) with check (is_office());

-- Nhân viên: thấy chính mình và người mình duyệt; kế toán thấy tất cả
create policy r_emp on employees for select to authenticated
  using (auth_user_id = auth.uid() or can_approve(id));
create policy w_emp on employees for all to authenticated using (is_office()) with check (is_office());

-- Lương: chỉ kế toán, giám đốc
create policy rw_sal on salaries for all to authenticated using (is_office()) with check (is_office());

-- Lịch: nhân viên xem của mình; người duyệt xếp và sửa
create policy r_sch on schedules for select to authenticated
  using (employee_id = (me()).id or can_approve(employee_id));
create policy w_sch on schedules for all to authenticated
  using (can_approve(employee_id)) with check (can_approve(employee_id));
create policy r_duty on duty_cycles for select to authenticated
  using (employee_id = (me()).id or can_approve(employee_id));
create policy w_duty on duty_cycles for all to authenticated using (is_office()) with check (is_office());

-- Chấm công: nhân viên chỉ thêm lượt của chính mình, không sửa, không xoá
create policy r_punch on punches for select to authenticated
  using (employee_id = (me()).id or can_approve(employee_id));
create policy i_punch on punches for insert to authenticated
  with check (employee_id = (me()).id);

-- Công ngày: người duyệt sửa khi tháng chưa khoá
create policy r_att on attendance_days for select to authenticated
  using (employee_id = (me()).id or can_approve(employee_id));
create policy w_att on attendance_days for all to authenticated
  using (can_approve(employee_id) and not exists (select 1 from month_locks l where l.month = date_trunc('month', work_date)::date))
  with check (can_approve(employee_id) and not exists (select 1 from month_locks l where l.month = date_trunc('month', work_date)::date));

create policy r_hd on holiday_duty for select to authenticated using (employee_id = (me()).id or can_approve(employee_id));
create policy w_hd on holiday_duty for all to authenticated using (can_approve(employee_id)) with check (can_approve(employee_id));

create policy r_leave on leaves for select to authenticated using (employee_id = (me()).id or can_approve(employee_id));
create policy i_leave on leaves for insert to authenticated with check (employee_id = (me()).id or can_approve(employee_id));
create policy u_leave on leaves for update to authenticated using (can_approve(employee_id)) with check (can_approve(employee_id));
create policy r_lb on leave_balance for select to authenticated using (employee_id = (me()).id or is_office());
create policy w_lb on leave_balance for all to authenticated using (is_office()) with check (is_office());

create policy r_lock on month_locks for select to authenticated using (true);
create policy w_lock on month_locks for all to authenticated using (is_office()) with check (is_office());

-- ---------- Ảnh chấm công ----------
insert into storage.buckets (id, name, public) values ('punch-photos','punch-photos', false)
  on conflict (id) do nothing;
-- Ảnh lưu theo đường dẫn <employee_id>/<yyyy-mm-dd>/<giờ>-vao.jpg
create policy up_photo on storage.objects for insert to authenticated
  with check (bucket_id = 'punch-photos' and (storage.foldername(name))[1] = (me()).id::text);
create policy read_photo on storage.objects for select to authenticated
  using (bucket_id = 'punch-photos' and (
    (storage.foldername(name))[1] = (me()).id::text or can_approve(((storage.foldername(name))[1])::uuid)));

-- ---------- Dữ liệu danh mục ban đầu ----------
insert into departments values
 ('BGD','Ban giám đốc','Chung'),('KT','Phòng kế toán','Chung'),
 ('CT','Phòng chứng từ','Logistics'),('OPS','Phòng OPS','Logistics'),('DEPOT','Depot','Logistics'),
 ('KSF_CH','Khải San Food - Cửa hàng','Khải San Food'),('KSF_MKT','Khải San Food - Marketing','Khải San Food'),
 ('KSF_GH','Khải San Food - Giao hàng','Khải San Food');

insert into sites (code,name,address,radius_m,open_time,close_time) values
 ('PN','CN Garden Gate (Phú Nhuận)','1.28A Hoàng Minh Giám, Đức Nhuận',200,'07:00','21:30'),
 ('TP','CN Rich Star II (Tân Phú)','239-241 Hòa Bình, Phú Thạnh',150,'08:00','21:30'),
 ('Q2','CN Diamond Island (Kho 3 Quận 2)','Tháp Brilliant, số 1 đường 104-BTT, Bình Trưng',150,'07:00','21:30'),
 ('RVS','CN Saigon Riverside Complex (Quận 7)','S1.04 Block Mercury, 04 Đào Trí, Phú Thuận',150,'08:00','21:30'),
 ('RC','CN Ricca (văn phòng cửa hàng và điểm bán)','TMDV 1.06 Tòa Ricca, 33/2 Gò Cát, Long Trường',150,'08:00','18:30'),
 ('HO','Trụ sở chính HNT','153/1B Nguyễn Thượng Hiền, Bình Lợi Trung',150,'08:00','17:30'),
 ('DP','Depot HNT Logistics','QRR5+HR2, Đường 5/6, Long Trường',150,'00:00','23:59');
