ALTER TABLE maps
ADD COLUMN map_name TEXT;

UPDATE maps
SET map_name = map_id
WHERE map_name IS NULL;

ALTER TABLE maps
ALTER COLUMN map_name SET DEFAULT 'Untitled',
ALTER COLUMN map_name SET NOT NULL;
