import { useEffect, useState } from 'react';
import type { MapPoint, MapWall } from '../../types/map';
import { addEdge, addNode, createGraph, getGraphFaces } from './Graph';
import { getDoorPaths, layoutDoors } from './DoorWall';
import type { MapDocument } from './MapDocument';

export interface RoomProps {
    mapDocument: MapDocument;
}

export interface DerivedRoom {
    id: string;
    points: MapPoint[];
    wallIds: string[];
    fillPath: string;
    accessibleFromOutside: boolean;
}

interface WallSegmentReference {
    wallId: string;
    segmentIndex: number;
}

function pointKey(point: MapPoint) {
    const x = point.x === 0 ? 0 : point.x;
    const y = point.y === 0 ? 0 : point.y;
    return JSON.stringify([x, y]);
}

export function deriveRooms(walls: MapWall[]): DerivedRoom[] {
    const graph = createGraph();
    const nodeIdByPoint = new Map<string, string>();
    const pointByNodeId = new Map<string, MapPoint>();
    const segmentByEdgeId = new Map<string, WallSegmentReference>();
    const wallById = new Map(walls.map((wall) => [wall.id, wall]));

    const getNodeId = (point: MapPoint) => {
        const key = pointKey(point);
        const existingNodeId = nodeIdByPoint.get(key);
        if (existingNodeId) return existingNodeId;

        const nodeId = `point:${key}`;
        nodeIdByPoint.set(key, nodeId);
        pointByNodeId.set(nodeId, point);
        addNode(graph, { id: nodeId, point });
        return nodeId;
    };

    for (const wall of walls) {
        if (wall.createsRoomBoundary === false) continue;
        const nodeIds = wall.points.map(getNodeId);
        for (let segmentIndex = 0; segmentIndex < nodeIds.length - 1; segmentIndex += 1) {
            const from = nodeIds[segmentIndex];
            const to = nodeIds[segmentIndex + 1];
            if (!from || !to || from === to) continue;

            const edgeId = `${wall.id}:segment:${segmentIndex}`;
            addEdge(graph, { id: edgeId, from, to });
            segmentByEdgeId.set(edgeId, { wallId: wall.id, segmentIndex });
        }
    }

    const faces = getGraphFaces(graph);
    const segmentRoomIds = new Map<string, Set<string>>();
    const segmentKey = (wallId: string, segmentIndex: number) => JSON.stringify([wallId, segmentIndex]);
    for (const face of faces) {
        for (const edgeId of face.edges) {
            const segment = segmentByEdgeId.get(edgeId);
            if (!segment) continue;
            const key = segmentKey(segment.wallId, segment.segmentIndex);
            const roomIds = segmentRoomIds.get(key) ?? new Set<string>();
            roomIds.add(face.id);
            segmentRoomIds.set(key, roomIds);
        }
    }

    const connectedRooms = new Map(faces.map((face) => [face.id, new Set<string>()]));
    const exteriorRooms = new Set<string>();
    for (const wall of walls) {
        for (const placement of layoutDoors(wall.points, wall.doors)) {
            const adjacentRooms = [...(segmentRoomIds.get(segmentKey(wall.id, placement.segmentIndex)) ?? [])];
            if (adjacentRooms.length === 1) {
                exteriorRooms.add(adjacentRooms[0]!);
            } else {
                for (const roomId of adjacentRooms) {
                    for (const otherRoomId of adjacentRooms) {
                        if (roomId !== otherRoomId) connectedRooms.get(roomId)?.add(otherRoomId);
                    }
                }
            }
        }
    }

    const accessibleRoomIds = new Set(exteriorRooms);
    const queue = [...exteriorRooms];
    for (let index = 0; index < queue.length; index += 1) {
        const roomId = queue[index]!;
        for (const connectedRoomId of connectedRooms.get(roomId) ?? []) {
            if (accessibleRoomIds.has(connectedRoomId)) continue;
            accessibleRoomIds.add(connectedRoomId);
            queue.push(connectedRoomId);
        }
    }

    return faces.flatMap((face) => {
        const points = face.nodes
            .map((nodeId) => pointByNodeId.get(nodeId))
            .filter((point): point is MapPoint => point !== undefined);
        if (points.length < 3) return [];

        const wallIds = [...new Set(face.edges
            .map((edgeId) => segmentByEdgeId.get(edgeId)?.wallId)
            .filter((wallId): wallId is string => wallId !== undefined))];
        const doorSectors: string[] = [];
        for (const edgeId of face.edges) {
            const segment = segmentByEdgeId.get(edgeId);
            const wall = segment ? wallById.get(segment.wallId) : undefined;
            if (!wall || !segment) continue;

            for (const placement of layoutDoors(wall.points, wall.doors)) {
                if (placement.segmentIndex !== segment.segmentIndex) continue;
                const paths = getDoorPaths(wall, placement);
                if (paths) doorSectors.push(paths.sector);
            }
        }
        const boundaryPath = `M ${points.map((point) => `${point.x} ${point.y}`).join(' L ')} Z`;

        return [{
            id: face.id,
            points,
            wallIds,
            fillPath: [boundaryPath, ...doorSectors].join(' '),
            accessibleFromOutside: accessibleRoomIds.has(face.id),
        }];
    });
}

const Rooms = ({ mapDocument }: RoomProps) => {
    const [rooms, setRooms] = useState(() => deriveRooms(mapDocument.wallState.walls));

    useEffect(() => mapDocument.onWallStateChange((wallState) => {
        setRooms(deriveRooms(wallState.walls));
    }), [mapDocument]);

    return (
        <g>
            {rooms.map((room) => (
                <path
                    key={room.id}
                    d={room.fillPath}
                    fill={room.accessibleFromOutside ? '#60a5fa' : '#9ca3af'}
                    fillOpacity={0.2}
                    fillRule="evenodd"
                    pointerEvents="none"
                />
            ))}
        </g>
    );
};

export default Rooms;
