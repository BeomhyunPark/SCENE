-- #1411: an item of an event abroad can be in Korea time (공항 집합, 인천 출발·도착). Its start and
-- end are then wall times in Asia/Seoul instead of the event zone. Old rows and every event in
-- Korea stay false; older server code ignores the column.
ALTER TABLE schedule_items ADD COLUMN korea_time boolean NOT NULL DEFAULT false;
