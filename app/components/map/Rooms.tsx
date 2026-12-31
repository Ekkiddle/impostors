import { useEffect, useState } from 'react';
import type { MapNodes, MapPoint, MapWall } from '../../types/map';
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

function getEdgePoints(edge: MapWall, nodes: Map<string, MapNodes>): MapPoint[] | null {
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    return from && to ? [from, to] : null;
}

export function deriveRooms(nodes: MapNodes[], edges: MapWall[]): DerivedRoom[] {
    const graph = createGraph();
    const pointByNodeId = new Map<string, MapPoint>();
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    for (const node of nodes) {
        pointByNodeId.set(node.id, node);
        addNode(graph, { id: node.id, point: node });
    }

    const boundaryEdges = new Map<string, MapWall>();
    for (const edge of edges) {
        if (edge.createsRoomBoundary === false) continue;
        if (!pointByNodeId.has(edge.from) || !pointByNodeId.has(edge.to) || edge.from === edge.to) continue;
        addEdge(graph, { id: edge.id, from: edge.from, to: edge.to });
        boundaryEdges.set(edge.id, edge);
    }

    const faces = getGraphFaces(graph);
    const connectedRooms = new Map(faces.map((face) => [face.id, new Set<string>()]));
    const exteriorRooms = new Set<string>();
    for (const edge of boundaryEdges.values()) {
        const adjacentRooms = faces.filter((face) => face.edges.includes(edge.id)).map((face) => face.id);
        const edgePoints = getEdgePoints(edge, nodeById);
        if (!edgePoints || (layoutDoors(edgePoints, edge.doors).length === 0 && edge.style !== "invisible")) continue;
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

        const wallIds = face.edges.filter((edgeId) => boundaryEdges.has(edgeId));
        const doorSectors: string[] = [];
        for (const edgeId of face.edges) {
            const edge = boundaryEdges.get(edgeId);
            const edgePoints = edge ? getEdgePoints(edge, nodeById) : null;
            if (!edge || !edgePoints) continue;
            for (const placement of layoutDoors(edgePoints, edge.doors)) {
                const paths = getDoorPaths(edgePoints, placement);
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
    const [rooms, setRooms] = useState(() => deriveRooms(mapDocument.wallState.nodes, mapDocument.wallState.edges));

    useEffect(() => mapDocument.onWallStateChange((wallState) => {
        setRooms(deriveRooms(wallState.nodes, wallState.edges));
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
