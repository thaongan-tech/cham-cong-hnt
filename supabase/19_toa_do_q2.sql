-- 19. Cập nhật vị trí cửa hàng Diamond Island (Q2) theo mã QPHW+7C Bình Trưng (chị Ngân gửi 2026-12-22)
update sites set lat = 10.7781875, lng = 106.7460625, radius_m = 100 where code = 'Q2';
select code, name, lat, lng, radius_m from sites where code = 'Q2';
