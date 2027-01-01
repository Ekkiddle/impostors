DO $$
DECLARE
  map_row RECORD;
  wall JSONB;
  room JSONB;
  from_point JSONB;
  to_point JSONB;
  node_records JSONB;
  edge_records JSONB;
  rooms_out JSONB;
  edge_ids JSONB;
  room_wall_ids JSONB;
  doors JSONB;
  node_ids JSONB;
  wall_edges JSONB;
  wall_id TEXT;
  old_wall_id TEXT;
  from_key TEXT;
  to_key TEXT;
  from_node_id TEXT;
  to_node_id TEXT;
  edge_id TEXT;
  segment_index INTEGER;
  point_count INTEGER;
BEGIN
  FOR map_row IN
    SELECT map_id, map_data
    FROM maps
    WHERE jsonb_typeof(map_data -> 'walls') = 'array'
      AND (
        jsonb_typeof(map_data -> 'nodes') IS DISTINCT FROM 'array'
        OR jsonb_typeof(map_data -> 'edges') IS DISTINCT FROM 'array'
      )
  LOOP
    IF jsonb_typeof(map_row.map_data -> 'rooms') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Map % has invalid legacy geometry: rooms must be an array.', map_row.map_id;
    END IF;

    node_records := '[]'::jsonb;
    edge_records := '[]'::jsonb;
    node_ids := '{}'::jsonb;
    wall_edges := '{}'::jsonb;

    FOR wall IN
      SELECT item FROM jsonb_array_elements(map_row.map_data -> 'walls') AS entries(item)
    LOOP
      wall_id := wall ->> 'id';
      IF wall_id IS NULL
        OR jsonb_typeof(wall -> 'points') IS DISTINCT FROM 'array'
        OR jsonb_typeof(wall -> 'doors') IS DISTINCT FROM 'array'
      THEN
        RAISE EXCEPTION 'Map % contains a legacy wall with invalid fields.', map_row.map_id;
      END IF;

      point_count := jsonb_array_length(wall -> 'points');
      edge_ids := '[]'::jsonb;
      IF point_count >= 2 THEN
        FOR segment_index IN 0..(point_count - 2)
        LOOP
          from_point := (wall -> 'points') -> segment_index;
          to_point := (wall -> 'points') -> (segment_index + 1);
          IF from_point = to_point THEN
            CONTINUE;
          END IF;
          IF jsonb_typeof(from_point) IS DISTINCT FROM 'object'
            OR jsonb_typeof(to_point) IS DISTINCT FROM 'object'
            OR jsonb_typeof(from_point -> 'x') IS DISTINCT FROM 'number'
            OR jsonb_typeof(from_point -> 'y') IS DISTINCT FROM 'number'
            OR jsonb_typeof(to_point -> 'x') IS DISTINCT FROM 'number'
            OR jsonb_typeof(to_point -> 'y') IS DISTINCT FROM 'number'
          THEN
            RAISE EXCEPTION 'Map % contains a legacy wall with invalid point coordinates.', map_row.map_id;
          END IF;

          from_key := jsonb_build_array(
            trim_scale((from_point ->> 'x')::numeric),
            trim_scale((from_point ->> 'y')::numeric)
          )::text;
          to_key := jsonb_build_array(
            trim_scale((to_point ->> 'x')::numeric),
            trim_scale((to_point ->> 'y')::numeric)
          )::text;
          from_node_id := node_ids ->> from_key;
          IF from_node_id IS NULL THEN
            from_node_id := 'point:' || md5(from_key);
            node_ids := node_ids || jsonb_build_object(from_key, from_node_id);
            node_records := node_records || jsonb_build_array(jsonb_build_object(
              'id', from_node_id,
              'x', from_point -> 'x',
              'y', from_point -> 'y'
            ));
          END IF;
          to_node_id := node_ids ->> to_key;
          IF to_node_id IS NULL THEN
            to_node_id := 'point:' || md5(to_key);
            node_ids := node_ids || jsonb_build_object(to_key, to_node_id);
            node_records := node_records || jsonb_build_array(jsonb_build_object(
              'id', to_node_id,
              'x', to_point -> 'x',
              'y', to_point -> 'y'
            ));
          END IF;

          edge_id := CASE
            WHEN point_count = 2 THEN wall_id
            ELSE wall_id || ':segment:' || segment_index
          END;
          SELECT COALESCE(
            jsonb_agg(door - 'segmentIndex' ORDER BY door_order),
            '[]'::jsonb
          )
          INTO doors
          FROM jsonb_array_elements(wall -> 'doors') WITH ORDINALITY AS door_rows(door, door_order)
          WHERE COALESCE((door ->> 'segmentIndex')::INTEGER, 0) = segment_index;

          edge_records := edge_records || jsonb_build_array(jsonb_build_object(
            'id', edge_id,
            'from', from_node_id,
            'to', to_node_id,
            'style', CASE WHEN wall ? 'style' THEN wall -> 'style' ELSE '"solid"'::jsonb END,
            'createsRoomBoundary', CASE
              WHEN wall ? 'createsRoomBoundary' THEN wall -> 'createsRoomBoundary'
              ELSE 'true'::jsonb
            END,
            'doors', doors
          ));
          edge_ids := edge_ids || jsonb_build_array(edge_id);
        END LOOP;
      END IF;
      wall_edges := wall_edges || jsonb_build_object(wall_id, edge_ids);
    END LOOP;

    rooms_out := '[]'::jsonb;
    FOR room IN
      SELECT item FROM jsonb_array_elements(map_row.map_data -> 'rooms') AS entries(item)
    LOOP
      IF jsonb_typeof(room -> 'wallIds') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Map % contains a room with invalid wallIds.', map_row.map_id;
      END IF;
      room_wall_ids := '[]'::jsonb;
      FOR old_wall_id IN
        SELECT jsonb_array_elements_text(room -> 'wallIds')
      LOOP
        IF wall_edges ? old_wall_id THEN
          room_wall_ids := room_wall_ids || (wall_edges -> old_wall_id);
        ELSE
          room_wall_ids := room_wall_ids || jsonb_build_array(old_wall_id);
        END IF;
      END LOOP;
      rooms_out := rooms_out || jsonb_build_array(
        room || jsonb_build_object('wallIds', room_wall_ids)
      );
    END LOOP;

    UPDATE maps
    SET map_data = (map_row.map_data - 'walls') || jsonb_build_object(
      'rooms', rooms_out,
      'nodes', node_records,
      'edges', edge_records
    )
    WHERE map_id = map_row.map_id;
  END LOOP;

  UPDATE maps
  SET map_data = map_data - 'walls'
  WHERE map_data ? 'walls'
    AND jsonb_typeof(map_data -> 'nodes') = 'array'
    AND jsonb_typeof(map_data -> 'edges') = 'array';
END;
$$;

ALTER TABLE maps
ALTER COLUMN map_data SET DEFAULT '{"rooms": [], "nodes": [], "edges": []}'::jsonb;

ALTER TABLE maps
DROP CONSTRAINT IF EXISTS maps_map_data_geometry_check;

ALTER TABLE maps
ADD CONSTRAINT maps_map_data_geometry_check CHECK (
  jsonb_typeof(map_data) = 'object'
  AND jsonb_typeof(map_data -> 'rooms') = 'array'
  AND jsonb_typeof(map_data -> 'nodes') = 'array'
  AND jsonb_typeof(map_data -> 'edges') = 'array'
  AND NOT (map_data ? 'walls')
);
