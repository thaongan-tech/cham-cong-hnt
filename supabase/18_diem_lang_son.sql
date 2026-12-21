-- 18. Điểm chấm công thứ 8: Lạng Sơn (thôn Phú Bình, xã Đồng Đăng, QL1B), cho bạn Vy Thị Duyên (NV040)
insert into sites (code, name, address, lat, lng, radius_m, open_time, close_time)
values ('LS', 'Lạng Sơn (Đồng Đăng)', 'Thôn Phú Bình, xã Đồng Đăng, tỉnh Lạng Sơn (Quốc lộ 1B)', 21.940205, 106.703697, 100, '08:00', '17:30')
on conflict (code) do update set name = excluded.name, address = excluded.address, lat = excluded.lat, lng = excluded.lng, radius_m = 100;
update employees set main_site = 'LS' where code = 'NV040';
select code, full_name, main_site from employees where code = 'NV040';
