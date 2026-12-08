ALTER TABLE maps
ADD COLUMN map_data JSONB NOT NULL DEFAULT '{"rooms": [], "walls": []}'::jsonb;

ALTER TABLE maps
ADD CONSTRAINT maps_map_data_geometry_check CHECK (
  jsonb_typeof(map_data) = 'object'
  AND jsonb_typeof(map_data -> 'rooms') = 'array'
  AND jsonb_typeof(map_data -> 'walls') = 'array'
);
