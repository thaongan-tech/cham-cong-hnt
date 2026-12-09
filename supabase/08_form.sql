-- Form mẫu (09/12/2026): đơn nghỉ có buổi, lý do, file đính kèm; đổi ca có file đính kèm. Chạy được nhiều lần.
alter table leaves add column if not exists buoi text check (buoi in ('sang', 'chieu'));
alter table leaves add column if not exists ly_do text;
alter table leaves add column if not exists dinh_kem text;
alter table shift_requests add column if not exists ly_do text;
alter table shift_requests add column if not exists dinh_kem text;

-- File đính kèm (giấy khám bệnh, ảnh...): lưu theo <employee_id>/<thời điểm>-<tên file>
insert into storage.buckets (id, name, public) values ('don-dinh-kem', 'don-dinh-kem', false)
  on conflict (id) do nothing;
drop policy if exists up_dinh_kem on storage.objects;
create policy up_dinh_kem on storage.objects for insert to authenticated
  with check (bucket_id = 'don-dinh-kem' and (storage.foldername(name))[1] = (me()).id::text);
drop policy if exists read_dinh_kem on storage.objects;
create policy read_dinh_kem on storage.objects for select to authenticated
  using (bucket_id = 'don-dinh-kem' and (
    (storage.foldername(name))[1] = (me()).id::text or can_approve(((storage.foldername(name))[1])::uuid)));

-- ---------- Giờ làm từng người (09/12/2026) ----------
-- Giờ xếp lịch và giờ làm thực tế trong khoảng ngày, cho người quản lý được duyệt nhân sự đó.
-- nhom: nhóm so sánh (cùng bộ phận; cửa hàng thì cùng cửa hàng; người trực tách riêng).
drop function if exists gio_lam(date, date);
create or replace function gio_lam(d1 date, d2 date)
returns table(employee_id uuid, full_name text, department text, site text, nhom text, kieu text, gio_xep numeric, gio_lam numeric)
language plpgsql stable security definer as $$
#variable_conflict use_column
declare em employees; x record; d date; tong numeric;
begin
  if (me()).id is null or (me()).role = 'nhan_vien' then raise exception 'Không có quyền'; end if;
  if d2 < d1 or d2 - d1 > 62 then raise exception 'Chọn tối đa 2 tháng'; end if;
  for em in select * from employees where active and kieu <> 'co_dinh' and can_approve(id) order by department, main_site, full_name loop
    tong := 0;
    for d in select generate_series(d1, d2, interval '1 day')::date loop
      select * into x from shift_of(em.id, d);
      if not coalesce(x.off, true) and x.s is not null and x.e is not null then
        tong := tong + extract(epoch from (x.e - x.s)) / 3600
          - case when em.kieu = 'hanh_chinh' and vn(x.e)::time > time '13:30' then 2 else 0 end;
      end if;
    end loop;
    employee_id := em.id; full_name := em.full_name; department := em.department; site := em.main_site;
    kieu := em.kieu::text;
    nhom := coalesce(em.department, '') || case when em.department = 'KSF_CH' then ' · ' || coalesce(em.main_site, '') else '' end
            || case when em.kieu in ('truc_24_48', 'truc_48_48') then ' · trực' else '' end;
    gio_xep := round(tong, 1);
    gio_lam := round(coalesce((select sum(a.worked_min) from attendance_days a
                 where a.employee_id = em.id and a.work_date between d1 and d2), 0) / 60.0, 1);
    return next;
  end loop;
end $$;
revoke execute on function gio_lam(date, date) from public, anon;
grant execute on function gio_lam(date, date) to authenticated;

-- Ngưỡng chênh lệch giờ làm (%): mặc định 20, chị Ngân / kế toán chỉnh trong app; quản lý được đọc.
insert into cai_dat values ('nguong_lech_gio', '20') on conflict do nothing;
drop policy if exists r_cd_nguong on cai_dat;
create policy r_cd_nguong on cai_dat for select to authenticated using (k = 'nguong_lech_gio');

-- ---------- Xoá dữ liệu chạy thử (chỉ Giám đốc, gọi qua máy chủ) ----------
-- Xoá: chấm công, ảnh, công ngày, đơn nghỉ, đơn đổi ca, lịch xếp ca, trực lễ, chốt tháng, nhật ký nhắc.
-- Giữ: nhân viên, tài khoản, mức lương, điểm làm việc, ca mẫu, lịch trực OPS/depot, ngày lễ, phép năm, cài đặt.
create or replace function xoa_du_lieu_chay_thu() returns json language plpgsql security definer as $$
declare r json;
begin
  select json_build_object(
    'cham_cong', (select count(*) from punches), 'cong_ngay', (select count(*) from attendance_days),
    'don_nghi', (select count(*) from leaves), 'don_ca', (select count(*) from shift_requests),
    'lich', (select count(*) from schedules), 'chot', (select count(*) from month_locks)) into r;
  delete from month_locks;  -- mở khoá tháng trước, nếu không sẽ bị chặn xoá
  delete from holiday_duty; delete from leaves; delete from shift_requests; delete from attendance_days;
  delete from punches; delete from schedules;
  delete from bao_ql_log; delete from reminder_log;
  return r;
end $$;
revoke execute on function xoa_du_lieu_chay_thu() from public, anon, authenticated;
grant execute on function xoa_du_lieu_chay_thu() to service_role;

-- Công tắc thông báo chung (nhắc chấm công + báo quản lý). 'khong' = tắt cho cả công ty.
insert into cai_dat values ('thong_bao_bat', 'co') on conflict do nothing;
