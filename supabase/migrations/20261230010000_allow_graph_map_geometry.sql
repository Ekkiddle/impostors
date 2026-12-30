ALTER TABLE maps
DROP CONSTRAINT IF EXISTS maps_map_data_geometry_check;

ALTER TABLE maps
ADD CONSTRAINT maps_map_data_geometry_check CHECK (
  jsonb_typeof(map_data) = 'object'
  AND jsonb_typeof(map_data -> 'rooms') = 'array'
  AND (
    jsonb_typeof(map_data -> 'walls') = 'array'
    OR (
      jsonb_typeof(map_data -> 'nodes') = 'array'
      AND jsonb_typeof(map_data -> 'edges') = 'array'
    )
  )
);
