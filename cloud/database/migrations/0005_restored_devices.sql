-- A counter that got a backup back goes on as a new device (SYN-21). The old one is "replaced": it cannot send
-- by itself any more, but the new one may still send the unsent sales that were in the backup.
ALTER TABLE devices DROP CONSTRAINT devices_status_check;
ALTER TABLE devices ADD CONSTRAINT devices_status_check CHECK (status IN ('active', 'blocked', 'replaced'));
ALTER TABLE devices ADD COLUMN replaced_by uuid;
ALTER TABLE devices ADD CONSTRAINT devices_replaced_by FOREIGN KEY (restaurant_id, replaced_by)
  REFERENCES devices (restaurant_id, device_id);
ALTER TABLE devices ADD CHECK (status <> 'replaced' OR replaced_by IS NOT NULL);
CREATE INDEX devices_by_successor ON devices (restaurant_id, replaced_by) WHERE replaced_by IS NOT NULL;
GRANT UPDATE (replaced_by) ON devices TO ruby_api;

DROP TRIGGER devices_stay_blocked ON devices;
CREATE TRIGGER devices_stay_blocked BEFORE UPDATE OF status ON devices
FOR EACH ROW WHEN ((OLD.status = 'blocked' AND NEW.status <> 'blocked') OR (OLD.status = 'replaced' AND NEW.status = 'active'))
EXECUTE FUNCTION refuse_unblock();
