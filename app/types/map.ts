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
  style?: WallStyle;
  createsRoomBoundary?: boolean;
}

export type WallStyle = 'solid' | 'temporary' | 'invisible';

export interface MapNodes extends MapPoint {
  id: string;
}

export interface MapWalls {
  id: string;
  from: string;
  to: string;
  style: WallStyle;
  createsRoomBoundary: boolean;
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

export interface StoredMapGeometry {
  rooms: MapRoom[];
  nodes: MapNodes[];
  edges: MapWalls[];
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

function isWallStyle(value: unknown): value is WallStyle {
  return value === 'solid' || value === 'temporary' || value === 'invisible';
}

function isMapRoom(value: unknown): value is MapRoom {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isStringArray(value.wallIds);
}

function isLegacyWall(value: unknown): value is MapWall {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    Array.isArray(value.points) && value.points.every(isMapPoint) &&
    Array.isArray(value.doors) && value.doors.every(isDoor) &&
    (value.style === undefined || isWallStyle(value.style)) &&
    (value.createsRoomBoundary === undefined || typeof value.createsRoomBoundary === 'boolean');
}

function isMapNodeRecord(value: unknown): value is MapNodes {
  return isRecord(value) && typeof value.id === 'string' && isMapPoint(value);
}

function isMapWallRecord(value: unknown): value is MapWalls {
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

function parseLegacyGeometry(value: Record<string, unknown>, mapId: string): MapGeometry {
  if (!Array.isArray(value.rooms)) throw new Error(`Map ${mapId} contains invalid map geometry. rooms must be an array.`);
  const roomIssue = getRoomIssue(value.rooms);
  if (roomIssue) throw new Error(`Map ${mapId} contains invalid map geometry. ${roomIssue}`);
  if (!Array.isArray(value.walls)) throw new Error(`Map ${mapId} contains invalid map geometry. walls must be an array.`);

  for (const [index, wall] of value.walls.entries()) {
    if (!isLegacyWall(wall)) throw new Error(`Map ${mapId} contains invalid map geometry. walls[${index}] has invalid legacy wall fields.`);
  }

  return { rooms: value.rooms, walls: value.walls } as MapGeometry;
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

  const walls: MapWall[] = [];
  const edgeIds = new Set<string>();
  for (const [index, edge] of value.edges.entries()) {
    if (!isMapWallRecord(edge)) throw new Error(`Map ${mapId} contains invalid map geometry. edges[${index}] has invalid fields.`);
    if (edgeIds.has(edge.id)) throw new Error(`Map ${mapId} contains invalid map geometry. Duplicate edge id "${edge.id}".`);
    edgeIds.add(edge.id);
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (!from || !to) throw new Error(`Map ${mapId} contains invalid map geometry. Edge "${edge.id}" references a missing node.`);
    walls.push({
      id: edge.id,
      points: [{ x: from.x, y: from.y }, { x: to.x, y: to.y }],
      doors: edge.doors.map((door) => ({ ...door, segmentIndex: 0 })),
      style: edge.style,
      createsRoomBoundary: edge.createsRoomBoundary,
    });
  }

  return { rooms: value.rooms as MapRoom[], walls };
}

function coordinateKey(point: MapPoint) {
  const x = point.x === 0 ? 0 : point.x;
  const y = point.y === 0 ? 0 : point.y;
  return JSON.stringify([x, y]);
}

export function serializeMapGeometry(geometry: MapGeometry): StoredMapGeometry {
  const nodesByKey = new Map<string, MapNodes>();
  const edges: MapWalls[] = [];
  const edgeIdsByWallId = new Map<string, string[]>();
  const getNodeId = (point: MapPoint) => {
    const key = coordinateKey(point);
    let node = nodesByKey.get(key);
    if (!node) {
      node = { id: `point:${key}`, x: point.x, y: point.y };
      nodesByKey.set(key, node);
    }
    return node.id;
  };

  for (const wall of geometry.walls) {
    for (let segmentIndex = 0; segmentIndex < wall.points.length - 1; segmentIndex += 1) {
      const fromPoint = wall.points[segmentIndex];
      const toPoint = wall.points[segmentIndex + 1];
      if (!fromPoint || !toPoint || coordinateKey(fromPoint) === coordinateKey(toPoint)) continue;
      const edgeId = wall.points.length === 2 && segmentIndex === 0
          ? wall.id
          : `${wall.id}:segment:${segmentIndex}`;
      edges.push({
        id: edgeId,
        from: getNodeId(fromPoint),
        to: getNodeId(toPoint),
        style: wall.style ?? 'solid',
        createsRoomBoundary: wall.createsRoomBoundary ?? true,
        doors: wall.doors
          .filter((door) => (door.segmentIndex ?? 0) === segmentIndex)
          .map(({ segmentIndex: _segmentIndex, ...door }) => door),
      });
      const wallEdgeIds = edgeIdsByWallId.get(wall.id) ?? [];
      wallEdgeIds.push(edgeId);
      edgeIdsByWallId.set(wall.id, wallEdgeIds);
    }
  }

  const rooms = geometry.rooms.map((room) => ({
    ...room,
    wallIds: room.wallIds.flatMap((wallId) => edgeIdsByWallId.get(wallId) ?? [wallId]),
  }));
  return { rooms, nodes: [...nodesByKey.values()], edges };
}

export function parseMapGeometry(value: unknown, mapId: string): MapGeometry {
  if (!isRecord(value)) throw new Error(`Map ${mapId} contains invalid map geometry. map_data must be an object.`);
  try {
    return Array.isArray(value.nodes) || Array.isArray(value.edges)
      ? parseStoredGeometry(value, mapId)
      : parseLegacyGeometry(value, mapId);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown geometry validation error.';
    console.error(`[Map geometry] ${message}`);
    throw error;
  }
}
