import type { MapTask } from './databaseTypes';

export interface MapPoint {
  x: number;
  y: number;
}

export interface Door {
  id: string;
  segmentIndex?: number;
  position?: number;
  offset: number;
  width: number;
  orientation: 'left' | 'right';
}

export interface MapWall {
  id: string;
  points: MapPoint[];
  doors: Door[];
}

export interface MapRoom {
  id: string;
  name: string;
  wallIds: string[];
}

export interface MapGeometry {
  rooms: MapRoom[];
  walls: MapWall[];
}

export interface MapData extends MapGeometry {
  mapId: string;
  mapImage: string | null;
  tasks: MapTask[];
  mapName?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function isMapPoint(value: unknown): value is MapPoint {
  return isRecord(value) &&
    typeof value.x === 'number' && Number.isFinite(value.x) &&
    typeof value.y === 'number' && Number.isFinite(value.y);
}

function isDoor(value: unknown): value is Door {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    (value.segmentIndex === undefined || (typeof value.segmentIndex === 'number' && Number.isInteger(value.segmentIndex) && value.segmentIndex >= 0)) &&
    (value.position === undefined || (typeof value.position === 'number' && Number.isFinite(value.position))) &&
    typeof value.offset === 'number' && Number.isFinite(value.offset) &&
    typeof value.width === 'number' && Number.isFinite(value.width) &&
    (value.orientation === 'left' || value.orientation === 'right');
}

function getMapGeometryIssue(value: unknown): string | null {
  if (!isRecord(value)) return 'map_data must be an object.';
  if (!Array.isArray(value.rooms)) return 'rooms must be an array.';
  for (const [index, room] of value.rooms.entries()) {
    if (!isRecord(room)) return `rooms[${index}] must be an object.`;
    if (typeof room.id !== 'string') return `rooms[${index}].id must be a string.`;
    if (typeof room.name !== 'string') return `rooms[${index}].name must be a string.`;
    if (!isStringArray(room.wallIds)) return `rooms[${index}].wallIds must be an array of strings.`;
  }

  if (!Array.isArray(value.walls)) return 'walls must be an array.';
  for (const [index, wall] of value.walls.entries()) {
    if (!isRecord(wall)) return `walls[${index}] must be an object.`;
    if (typeof wall.id !== 'string') return `walls[${index}].id must be a string.`;
    if (!Array.isArray(wall.points)) return `walls[${index}].points must be an array.`;
    const invalidPointIndex = wall.points.findIndex((point) => !isMapPoint(point));
    if (invalidPointIndex !== -1) return `walls[${index}].points[${invalidPointIndex}] must have finite numeric x and y coordinates.`;
    if (!Array.isArray(wall.doors)) return `walls[${index}].doors must be an array.`;
    const invalidDoorIndex = wall.doors.findIndex((door) => !isDoor(door));
    if (invalidDoorIndex !== -1) return `walls[${index}].doors[${invalidDoorIndex}] has invalid door fields.`;
  }

  return null;
}

export function parseMapGeometry(value: unknown, mapId: string): MapGeometry {
  const issue = getMapGeometryIssue(value);
  if (issue) {
    console.error(`[Map geometry] Map ${mapId} is invalid: ${issue}`);
    throw new Error(`Map ${mapId} contains invalid map geometry. ${issue}`);
  }

  const geometry = value as { rooms: unknown[]; walls: unknown[] };
  return {
    rooms: geometry.rooms as MapRoom[],
    walls: geometry.walls as MapWall[],
  };
}
