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
    (value.segmentIndex === undefined || (typeof value.segmentIndex === 'number' && Number.isInteger(value.segmentIndex) && value.segmentIndex >= 0)) &&
    (value.position === undefined || (typeof value.position === 'number' && Number.isFinite(value.position))) &&
    typeof value.offset === 'number' && Number.isFinite(value.offset) &&
    typeof value.width === 'number' && Number.isFinite(value.width) &&
    (value.orientation === 'left' || value.orientation === 'right');
}

function isMapRoom(value: unknown): value is MapRoom {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isStringArray(value.wallIds);
}

function isMapWall(value: unknown): value is MapWall {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    Array.isArray(value.points) && value.points.every(isMapPoint) &&
    isStringArray(value.roomIds) &&
    Array.isArray(value.doors) && value.doors.every(isDoor);
}

export function parseMapGeometry(value: unknown, mapId: string): MapGeometry {
  if (
    !isRecord(value) ||
    !Array.isArray(value.rooms) ||
    !value.rooms.every(isMapRoom) ||
    !Array.isArray(value.walls) ||
    !value.walls.every(isMapWall)
  ) {
    throw new Error(`Map ${mapId} contains invalid map geometry.`);
  }

  return { rooms: value.rooms, walls: value.walls };
}
