import type { MapTask } from './databaseTypes';

export type WallStyle = 'solid' | 'temporary' | 'invisible';
export type RoomType = 'open' | 'closed' | 'impostors';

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

export interface MapNodes extends MapPoint {
  id: string;
}

export interface MapWall {
  id: string;
  from: string;
  to: string;
  style: WallStyle;
  createsRoomBoundary: boolean;
  doors: Door[];
}

export type MapWalls = MapWall;

export interface MapRoom {
  id: string;
  name: string;
  type: RoomType;
  wallIds: string[];
  labelPosition?: MapPoint;
}

export interface MapGeometry {
  rooms: MapRoom[];
  nodes: MapNodes[];
  edges: MapWall[];
}

export type StoredMapGeometry = MapGeometry;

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

function isWallStyle(value: unknown): value is WallStyle {
  return value === 'solid' || value === 'temporary' || value === 'invisible';
}

function isMapRoom(value: unknown): value is MapRoom {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isStringArray(value.wallIds);
}

function isMapNodeRecord(value: unknown): value is MapNodes {
  return isRecord(value) && typeof value.id === 'string' && isMapPoint(value);
}

function isMapWallRecord(value: unknown): value is MapWall {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.from === 'string' &&
    typeof value.to === 'string' &&
    isWallStyle(value.style) &&
    typeof value.createsRoomBoundary === 'boolean' &&
    Array.isArray(value.doors) && value.doors.every(isDoor);
}

function getRoomIssue(rooms: unknown[]): string | null {
  for (const [index, room] of rooms.entries()) {
    if (!isMapRoom(room)) return `rooms[${index}] has invalid room fields.`;
  }
  return null;
}

function parseStoredGeometry(value: Record<string, unknown>, mapId: string): MapGeometry {
  if (!Array.isArray(value.rooms)) throw new Error(`Map ${mapId} contains invalid map geometry. rooms must be an array.`);
  const roomIssue = getRoomIssue(value.rooms);
  if (roomIssue) throw new Error(`Map ${mapId} contains invalid map geometry. ${roomIssue}`);
  if (!Array.isArray(value.nodes)) throw new Error(`Map ${mapId} contains invalid map graph. nodes must be an array.`);
  if (!Array.isArray(value.edges)) throw new Error(`Map ${mapId} contains invalid map graph. edges must be an array.`);

  const nodes = new Map<string, MapNodes>();
  for (const [index, node] of value.nodes.entries()) {
    if (!isMapNodeRecord(node)) throw new Error(`Map ${mapId} contains invalid map geometry. nodes[${index}] has invalid id or coordinates.`);
    if (nodes.has(node.id)) throw new Error(`Map ${mapId} contains invalid map graph. Duplicate node id "${node.id}".`);
    nodes.set(node.id, node);
  }

  const edges: MapWall[] = [];
  const edgeIds = new Set<string>();
  for (const [index, edge] of value.edges.entries()) {
    if (!isMapWallRecord(edge)) throw new Error(`Map ${mapId} contains invalid map geometry. edges[${index}] has invalid fields.`);
    if (edgeIds.has(edge.id)) throw new Error(`Map ${mapId} contains invalid map geometry. Duplicate edge id "${edge.id}".`);
    edgeIds.add(edge.id);
    if (!nodes.has(edge.from) || !nodes.has(edge.to)) {
      throw new Error(`Map ${mapId} contains invalid map geometry. Edge "${edge.id}" references a missing node.`);
    }
    edges.push(edge);
  }

  return { rooms: value.rooms as MapRoom[], nodes: [...nodes.values()], edges };
}

export function serializeMapGeometry(geometry: MapGeometry): StoredMapGeometry {
  return {
    rooms: geometry.rooms,
    nodes: geometry.nodes,
    edges: geometry.edges.map((edge) => ({
      ...edge,
      doors: edge.doors.map(({ segmentIndex: _segmentIndex, ...door }) => door),
    })),
  };
}

export function parseMapGeometry(value: unknown, mapId: string): MapGeometry {
  if (!isRecord(value)) throw new Error(`Map ${mapId} contains invalid map geometry. map_data must be an object.`);
  try {
    if ('walls' in value) throw new Error(`Map ${mapId} contains unsupported map geometry. Use nodes and edges instead of walls.`);
    return parseStoredGeometry(value, mapId);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown geometry validation error.';
    console.error(`[Map geometry] ${message}`);
    throw error;
  }
}
