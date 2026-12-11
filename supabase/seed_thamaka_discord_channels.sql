-- Metadata-only repair for the schema-only Thamaka installation.
-- Existing Webhooks, enabled flags, secrets, schedules and application data stay untouched.
begin;

do $$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations
                 where name = 'thamaka_structure_only_bootstrap') then
    raise exception 'Expected the existing Thamaka bootstrap; refusing another database';
  end if;
end;
$$;

insert into private.discord_audit_channels (
  channel_key, channel_name, display_name, description, display_order,
  group_key, group_label, enabled, webhook_secret_id
)
select channel_key, channel_name, display_name, description, display_order,
       group_key, group_label, false, null
from (values
('all', 'log-all', 'รวมทุกเหตุการณ์', 'ช่องสำรองสุดท้ายสำหรับทุกเหตุการณ์', 1, 'overview', 'ภาพรวม'),

  ('car_out', 'log-car-out', 'นำรถออก', 'รถถูกนำออกไปใช้งาน', 10, 'trip', 'การใช้งานรถ'),
  ('car_return', 'log-car-return', 'คืนรถ', 'รถถูกคืนและปิดรายการใช้งาน', 20, 'trip', 'การใช้งานรถ'),
  ('trip_data', 'log-trip-data', 'ข้อมูลรายการเดินรถ', 'การเปลี่ยนแปลงข้อมูลรายการเดินรถแบบละเอียด', 30, 'trip', 'การใช้งานรถ'),
  ('fuel', 'log-fuel', 'น้ำมันและค่าใช้จ่าย', 'การเติมน้ำมัน ปริมาณ และค่าใช้จ่าย', 40, 'trip', 'การใช้งานรถ'),

  ('ev', 'log-ev-charge', 'รวมการชาร์จ EV', 'ช่องรวมสำรองของเหตุการณ์รถ EV', 50, 'ev', 'รถ EV'),
  ('ev_start', 'log-ev-start', 'เริ่มชาร์จ EV', 'เริ่มชาร์จ สถานี และแบตเตอรี่ก่อนชาร์จ', 60, 'ev', 'รถ EV'),
  ('ev_complete', 'log-ev-complete', 'ชาร์จ EV เสร็จ', 'ผลหลังชาร์จและแบตเตอรี่หลังชาร์จ', 70, 'ev', 'รถ EV'),

  ('mileage', 'log-mileage-review', 'รวมเลขไมล์และตรวจสอบ', 'ช่องรวมสำรองของเลขไมล์และข้อมูลผิดปกติ', 80, 'review', 'ตรวจสอบข้อมูล'),
  ('mileage_corrections', 'log-mileage-corrections', 'แก้ไขเลขไมล์', 'ค่าเดิม ค่าใหม่ เหตุผล และผู้แก้ไข', 90, 'review', 'ตรวจสอบข้อมูล'),
  ('anomaly_reviews', 'log-anomaly-reviews', 'ตรวจรายการผิดปกติ', 'การยืนยันหรือยกเลิกความผิดปกติ', 100, 'review', 'ตรวจสอบข้อมูล'),

  ('maintenance', 'log-maintenance', 'รวมงานซ่อม', 'ช่องรวมสำรองของกระบวนการซ่อมทั้งหมด', 110, 'maintenance', 'งานซ่อมและบำรุงรักษา'),
  ('maintenance_report', 'log-maintenance-report', 'แจ้งชำรุดและส่งซ่อม', 'เปิดรายการรถชำรุดหรือส่งซ่อม', 120, 'maintenance', 'งานซ่อมและบำรุงรักษา'),
  ('maintenance_complete', 'log-maintenance-complete', 'ซ่อมเสร็จและเปิดใช้รถ', 'ยืนยันผลซ่อมและเปิดใช้งานรถอีกครั้ง', 130, 'maintenance', 'งานซ่อมและบำรุงรักษา'),
  ('maintenance_billing', 'log-maintenance-billing', 'บิลและค่าใช้จ่ายซ่อม', 'สถานะวางบิล รายการซ่อม และจำนวนเงิน', 140, 'maintenance', 'งานซ่อมและบำรุงรักษา'),
  ('maintenance_records', 'log-maintenance-records', 'ข้อมูลใบงานซ่อม', 'ข้อมูลก่อนและหลังของใบงานซ่อม', 150, 'maintenance', 'งานซ่อมและบำรุงรักษา'),
  ('maintenance_items', 'log-maintenance-items', 'รายการอะไหล่และงานซ่อม', 'เพิ่ม แก้ไข หรือลบรายการซ่อมจริง', 160, 'maintenance', 'งานซ่อมและบำรุงรักษา'),
  ('maintenance_handoff', 'log-maintenance-handoff', 'ส่งต่อหลังซ่อม', 'ข้อมูลส่งต่อเพื่อเปิดใช้งานและนำรถออก', 170, 'maintenance', 'งานซ่อมและบำรุงรักษา'),
  ('maintenance_catalog', 'log-maintenance-catalog', 'หมวดอาการและรายการซ่อม', 'แก้ไขตัวเลือกหมวดอาการและรายการซ่อมมาตรฐาน', 180, 'maintenance', 'งานซ่อมและบำรุงรักษา'),

  ('car_status', 'log-car-status', 'สถานะรถ', 'พร้อมใช้งาน กำลังใช้งาน หรือกำลังซ่อม', 190, 'master', 'ข้อมูลหลัก'),
  ('car_master', 'log-car-master', 'ข้อมูลรถ', 'เพิ่ม แก้ไข หรือลบข้อมูลรถ', 200, 'master', 'ข้อมูลหลัก'),
  ('car_images', 'log-car-images', 'รูปรถ', 'อัปโหลด เปลี่ยน หรือลบรูปประจำรถ', 210, 'master', 'ข้อมูลหลัก'),
  ('staff', 'log-staff', 'ข้อมูลพนักงาน', 'เพิ่ม แก้ไข หรือลบข้อมูลพนักงาน', 220, 'master', 'ข้อมูลหลัก'),
  ('departments', 'log-departments', 'แผนกและสังกัด', 'แก้ไขข้อมูลแผนกและสังกัด', 230, 'master', 'ข้อมูลหลัก'),
  ('tasks', 'log-tasks', 'งานและภารกิจ', 'แก้ไขรายการงานหรือภารกิจ', 240, 'master', 'ข้อมูลหลัก'),
  ('operation_areas', 'log-operation-areas', 'พื้นที่ปฏิบัติงาน', 'แก้ไขพื้นที่และพื้นที่ของรายการเดินรถ', 250, 'master', 'ข้อมูลหลัก'),

  ('documents', 'log-documents', 'รวมเอกสาร', 'ช่องรวมสำรองของเอกสารและรายงาน', 260, 'document', 'เอกสารและรายงาน'),
  ('signatures', 'log-signatures', 'ลายเซ็นรายงาน', 'สร้างหรือแก้ไขลายเซ็นโดยไม่ส่งภาพลายเซ็น', 270, 'document', 'เอกสารและรายงาน'),

  ('admin', 'log-admin-actions', 'การทำรายการของ Admin', 'การเปลี่ยนแปลงที่ไม่เข้าห้องเฉพาะ', 280, 'security', 'Admin และความปลอดภัย'),
  ('admin_sessions', 'log-admin-sessions', 'Admin เข้าและออกระบบ', 'การ Login และ Logout ของผู้ดูแลระบบ', 290, 'security', 'Admin และความปลอดภัย'),
  ('security', 'log-security', 'ความปลอดภัย', 'เหตุการณ์ด้านสิทธิ์และความปลอดภัย', 300, 'security', 'Admin และความปลอดภัย'),
  ('discord_admin', 'log-discord-admin', 'ตั้งค่าระบบ Discord', 'ตั้งค่า เปิด ปิด และทดสอบ Webhook', 310, 'security', 'Admin และความปลอดภัย'),

  ('database', 'log-database-changes', 'ฐานข้อมูลที่ไม่เข้าหมวด', 'การเปลี่ยนฐานข้อมูลที่ไม่มีห้องเฉพาะ', 320, 'system', 'ระบบและฐานข้อมูล'),
  ('system', 'log-system', 'ระบบและคิว Log', 'เหตุการณ์ระบบ การติดตั้ง และคิวส่ง', 330, 'system', 'ระบบและฐานข้อมูล'),
  ('daily_summary', 'log-daily-summary', 'สรุปการใช้งานรถรายวัน', 'สรุปรถออก คืนรถ รถค้างคืน รถเกิน 12 ชั่วโมง และความผิดปกติ', 25, 'trip', 'การใช้งานรถ')
) as catalog(channel_key, channel_name, display_name, description, display_order, group_key, group_label)
on conflict (channel_key) do nothing;

commit;
