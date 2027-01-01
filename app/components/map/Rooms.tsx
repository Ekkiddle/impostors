import { useEffect, useRef, useState } from 'react';
import type { MapNodes, MapPoint, MapRoom, MapWall } from '../../types/map';
import type { MapController } from './MapController';
import { addEdge, addNode, createGraph, getGraphFaces } from './Graph';
import { getDoorPaths, layoutDoors } from './DoorWall';
import type { MapDocument } from './MapDocument';
import Room from './Room';

export interface RoomProps {
    mapDocument: MapDocument;
    mapController: MapController;
}

export interface DerivedRoom {
    id: string;
    name: string;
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
            name: '',
            points,
            wallIds,
            fillPath: [boundaryPath, ...doorSectors].join(' '),
            accessibleFromOutside: accessibleRoomIds.has(face.id),
        }];
    });
}

function reconcileRoomState(derivedRooms: DerivedRoom[], currentRooms: MapRoom[], createId: (index: number) => string): MapRoom[] {
    const unmatchedRooms = new Set(currentRooms);
    return derivedRooms.map((derivedRoom, index) => {
        let matchingRoom = currentRooms.find((room) =>
            unmatchedRooms.has(room) &&
            room.wallIds.length === derivedRoom.wallIds.length &&
            room.wallIds.every((wallId) => derivedRoom.wallIds.includes(wallId))
        );

        if (!matchingRoom) {
            let bestOverlap = 0;
            for (const room of unmatchedRooms) {
                const overlap = room.wallIds.filter((wallId) => derivedRoom.wallIds.includes(wallId)).length;
                if (overlap > bestOverlap) {
                    matchingRoom = room;
                    bestOverlap = overlap;
                }
            }
        }

        if (matchingRoom) unmatchedRooms.delete(matchingRoom);
        return {
            id: matchingRoom?.id ?? createId(index),
            name: matchingRoom?.name ?? '',
            wallIds: derivedRoom.wallIds,
            type: matchingRoom?.type ?? 'open'
        };
    });
}

function roomStatesEqual(left: MapRoom[], right: MapRoom[]) {
    return left.length === right.length && left.every((room, index) => {
        const other = right[index];
        return other !== undefined &&
            room.id === other.id &&
            room.name === other.name &&
            room.type === other.type &&
            room.wallIds.length === other.wallIds.length &&
            room.wallIds.every((wallId, wallIndex) => wallId === other.wallIds[wallIndex]);
    });
}

const Rooms = ({ mapDocument, mapController }: RoomProps) => {
    const [wallState, setWallState] = useState(mapDocument.wallState);
    const [roomState, setRoomState] = useState(mapDocument.roomState);
    const [controllerState, setControllerState] = useState(mapController.getSnapshot());
    const pathRef = useRef<SVGPathElement>(null);
    const [box, setBox] = useState<DOMRect | null>(null);

    useEffect(() => mapDocument.onWallStateChange(setWallState), [mapDocument]);
    useEffect(() => mapDocument.onRoomStateChange(setRoomState), [mapDocument]);
    useEffect(() => mapController.onStateChanged(setControllerState), [mapController]);

    const derivedRooms = deriveRooms(wallState.nodes, wallState.edges);
    const persistedRooms = reconcileRoomState(derivedRooms, roomState, (index) => derivedRooms[index]!.id);
    const rooms = derivedRooms.map((room, index) => ({
        ...room,
        ...persistedRooms[index]!,
    }));

    useEffect(() => {
        const synchronizedRooms = reconcileRoomState(
            deriveRooms(wallState.nodes, wallState.edges),
            roomState,
            () => crypto.randomUUID()
        );
        if (!roomStatesEqual(synchronizedRooms, roomState)) {
            mapDocument.syncRoomState(synchronizedRooms);
        }
    }, [mapDocument, roomState, wallState]);

    const selectedRoomId = controllerState.selection?.type === 'room'
        ? controllerState.selection.roomId
        : null;

    return (
        <g>
            {rooms.map((room) => (
                <Room
                    key={room.id}
                    room={room}
                    selectedRoomId={selectedRoomId}
                    scale={controllerState.scale}
                    editMode={controllerState.editMode}
                    onPointerDown={(roomId) => mapController.setSelection({ type: 'room', roomId })}
                />
            ))}
        </g>
    );
};

export default Rooms;
