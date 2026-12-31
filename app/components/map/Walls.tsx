import { useEffect, useRef, useState } from "react";
import type { Door, MapNodes, MapPoint, MapWall } from "../../types/map";
import type { MapController } from "./MapController";
import { SelectionEnum, type MapDocument, type WallState } from "./MapDocument";
import DoorWall, { findDoorPosition } from "./DoorWall";

export interface WallsHandle {
    handleWallTouch: (point: { x: number; y: number }) => void;
}

interface WallProps {
    mapController: MapController;
    mapDocument: MapDocument;
}

interface MovingNode {
    nodeId: string;
    position: MapPoint;
}

function pointsForEdge(edge: MapWall, nodes: MapNodes[]): MapPoint[] | null {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const from = nodeById.get(edge.from);
    const to = nodeById.get(edge.to);
    return from && to ? [from, to] : null;
}

function distanceToEdge(point: MapPoint, start: MapPoint, end: MapPoint) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return { distance: Math.hypot(point.x - start.x, point.y - start.y), position: 0 };
    const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
    const projected = { x: start.x + t * dx, y: start.y + t * dy };
    return {
        distance: Math.hypot(point.x - projected.x, point.y - projected.y),
        position: t * Math.sqrt(lengthSquared),
    };
}

function coordinateNode(nodes: MapNodes[], point: MapPoint) {
    return nodes.find((node) => node.x === point.x && node.y === point.y);
}

function splitEdgeAtPoint(state: WallState, edgeIndex: number, point: MapPoint): WallState {
    const edge = state.edges[edgeIndex];
    if (!edge) return state;
    const endpoints = pointsForEdge(edge, state.nodes);
    if (!endpoints) return state;
    const [start, end] = endpoints;
    const splitLength = Math.hypot(point.x - start!.x, point.y - start!.y);
    const rightLength = Math.hypot(end!.x - point.x, end!.y - point.y);
    const node: MapNodes = { id: crypto.randomUUID(), ...point };
    const newEdgeId = crypto.randomUUID();
    const leftDoors: Door[] = [];
    const rightDoors: Door[] = [];

    for (const door of edge.doors) {
        const position = door.position ?? 0;
        if (position + door.width <= splitLength) {
            leftDoors.push({ ...door, position });
        } else if (position >= splitLength) {
            rightDoors.push({ ...door, position: position - splitLength });
        } else if (rightLength >= door.width && (splitLength < door.width || position + door.width / 2 > splitLength)) {
            rightDoors.push({ ...door, position: 0 });
        } else if (splitLength >= door.width) {
            leftDoors.push({ ...door, position: Math.max(0, splitLength - door.width) });
        }
    }

    const leftEdge = { ...edge, to: node.id, doors: leftDoors };
    const rightEdge = { ...edge, id: newEdgeId, from: node.id, doors: rightDoors };
    const edges = [...state.edges];
    edges.splice(edgeIndex, 1, leftEdge, rightEdge);
    const rooms = state.rooms.map((room) => ({
        ...room,
        wallIds: room.wallIds.flatMap((wallId) => wallId === edge.id ? [edge.id, newEdgeId] : [wallId]),
    }));
    return { ...state, nodes: [...state.nodes, node], edges, rooms };
}

export const Walls: React.FC<WallProps> = ({ mapController, mapDocument }) => {
    const [wallState, setWallState] = useState<WallState>(mapDocument.wallState);
    const wallStateRef = useRef(wallState);
    const [controllerState, setControllerState] = useState(mapController.getSnapshot());
    const { scale, editMode, selection } = controllerState;
    const [movingNode, setMovingNode] = useState<MovingNode | null>(null);
    const movingNodeRef = useRef<MovingNode | null>(null);
    const movingPointerIdRef = useRef<number | null>(null);
    const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lineSelectPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
    const lineSelectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => mapController.onStateChanged(setControllerState), [mapController]);
    useEffect(() => mapDocument.onWallStateChange((nextState) => {
        wallStateRef.current = nextState;
        setWallState(nextState);
    }), [mapDocument]);

    useEffect(() => mapController.onWallMove((point, pointerId) => {
        if (movingPointerIdRef.current !== pointerId) return;
        const current = movingNodeRef.current;
        if (!current) return;
        const next = { ...current, position: point };
        movingNodeRef.current = next;
        setMovingNode(next);
    }), [mapController]);

    useEffect(() => () => {
        if (longPressTimerRef.current !== null) clearTimeout(longPressTimerRef.current);
        if (lineSelectTimerRef.current !== null) clearTimeout(lineSelectTimerRef.current);
        if (movingPointerIdRef.current !== null) mapController.setHandlingMove(false);
    }, [mapController]);

    useEffect(() => mapController.onWallTouch((point, rawPoint) => {
        const current = wallStateRef.current;
        if (editMode === "doors") {
            const touch = rawPoint ?? point;
            const maxDistance = 6 / scale;
            let closest: { edgeIndex: number; position: number; distance: number } | null = null;
            for (const [edgeIndex, edge] of current.edges.entries()) {
                const points = pointsForEdge(edge, current.nodes);
                if (!points) continue;
                const [start, end] = points;
                const projected = distanceToEdge(touch, start!, end!);
                if (!closest || projected.distance < closest.distance) {
                    closest = { edgeIndex, ...projected };
                }
            }
            if (!closest || closest.distance > maxDistance) return;
            const edge = current.edges[closest.edgeIndex];
            const points = edge && pointsForEdge(edge, current.nodes);
            if (!edge || !points) return;
            const length = Math.hypot(points[1]!.x - points[0]!.x, points[1]!.y - points[0]!.y);
            const width = Math.min(1, length);
            const position = findDoorPosition(points, edge.doors, 0, width, closest.position);
            if (position === null) return;
            const door: Door = {
                id: crypto.randomUUID(),
                position,
                offset: position,
                width,
                orientation: "left",
            };
            const edges = [...current.edges];
            edges[closest.edgeIndex] = { ...edge, doors: [...edge.doors, door] };
            mapDocument.updateWallState({ ...current, edges });
            mapController.setSelection({ type: "door", wallId: edge.id, doorId: door.id });
            return;
        }

        let nextState = current;
        let node = coordinateNode(nextState.nodes, point);
        if (!node) {
            const touch = rawPoint ?? point;
            let closest: { edgeIndex: number; distance: number } | null = null;
            for (const [edgeIndex, edge] of nextState.edges.entries()) {
                const points = pointsForEdge(edge, nextState.nodes);
                if (!points) continue;
                const distance = distanceToEdge(touch, points[0]!, points[1]!).distance;
                if (!closest || distance < closest.distance) closest = { edgeIndex, distance };
            }
            if (closest && closest.distance <= (rawPoint ? 5.5 / scale : 1e-6)) {
                nextState = splitEdgeAtPoint(nextState, closest.edgeIndex, point);
                node = coordinateNode(nextState.nodes, point);
            }
        }
        if (!node) {
            node = { id: crypto.randomUUID(), ...point };
            nextState = { ...nextState, nodes: [...nextState.nodes, node] };
        }

        if (nextState.lastNodeId === null) {
            mapDocument.updateWallState({ ...nextState, lastNodeId: node.id });
            return;
        }
        if (nextState.lastNodeId === node.id) {
            mapDocument.updateWallState({ ...nextState, lastNodeId: null });
            return;
        }
        const newEdge: MapWall = {
            id: crypto.randomUUID(),
            from: nextState.lastNodeId,
            to: node.id,
            style: mapController.wallMode,
            createsRoomBoundary: true,
            doors: [],
        };
        mapDocument.updateWallState({
            ...nextState,
            edges: [...nextState.edges, newEdge],
            lastNodeId: node.id,
        });
    }), [editMode, mapController, mapDocument, scale]);

    useEffect(() => mapDocument.onSelectionEvent((event) => {
        const current = wallStateRef.current;
        if (event === SelectionEnum.Accept) {
            mapDocument.updateWallState({ ...current, lastNodeId: null });
            return;
        }

        const selected = mapController.getSnapshot().selection;
        if (selected?.type === "wall") {
            const edges = current.edges.filter((edge) => edge.id !== selected.wallId);
            const rooms = current.rooms.map((room) => ({
                ...room,
                wallIds: room.wallIds.filter((wallId) => wallId !== selected.wallId),
            }));
            mapDocument.updateWallState({ ...current, edges, rooms, lastNodeId: null });
            return;
        }
        if (current.lastNodeId) {
            const edges = current.edges.filter((edge) => edge.from !== current.lastNodeId && edge.to !== current.lastNodeId);
            const connectedIds = new Set(current.edges.filter((edge) => edge.from === current.lastNodeId || edge.to === current.lastNodeId).map((edge) => edge.id));
            const rooms = current.rooms.map((room) => ({
                ...room,
                wallIds: room.wallIds.filter((wallId) => !connectedIds.has(wallId)),
            }));
            const nodes = current.nodes.filter((node) => node.id !== current.lastNodeId);
            mapDocument.updateWallState({ ...current, nodes, edges, rooms, lastNodeId: null });
        }
    }), [mapController, mapDocument]);

    const finishNodeMove = (pointerId: number, commit: boolean) => {
        if (movingPointerIdRef.current !== pointerId) return;
        const moving = movingNodeRef.current;
        if (commit && moving) {
            const current = wallStateRef.current;
            const nodes = current.nodes.map((node) => node.id === moving.nodeId
                ? { ...node, ...moving.position }
                : node);
            mapDocument.updateWallState({ ...current, nodes });
        }
        movingNodeRef.current = null;
        movingPointerIdRef.current = null;
        setMovingNode(null);
        mapController.setHandlingMove(false);
    };

    const displayedNodes = wallState.nodes.map((node) => movingNode?.nodeId === node.id
        ? { ...node, ...movingNode.position }
        : node);
    const displayedNodeById = new Map(displayedNodes.map((node) => [node.id, node]));
    const visibleNodeIds = new Set(wallState.edges
        .filter((edge) => edge.style !== "invisible")
        .flatMap((edge) => [edge.from, edge.to]));

    const handleDoorMove = (edgeId: string, doorId: string, requestedPosition: number) => {
        const current = wallStateRef.current;
        const edgeIndex = current.edges.findIndex((edge) => edge.id === edgeId);
        const edge = current.edges[edgeIndex];
        const points = edge && pointsForEdge(edge, current.nodes);
        if (!edge || !points) return;
        const door = edge.doors.find((candidate) => candidate.id === doorId);
        if (!door) return;
        const position = findDoorPosition(points, edge.doors, 0, door.width, requestedPosition, doorId);
        if (position === null) return;
        const edges = [...current.edges];
        edges[edgeIndex] = {
            ...edge,
            doors: edge.doors.map((candidate) => candidate.id === doorId ? { ...candidate, position } : candidate),
        };
        mapDocument.updateWallState({ ...current, edges });
    };

    return (
        <g>
            {wallState.edges.map((edge) => {
                const points = pointsForEdge(edge, displayedNodes);
                if (!points) return null;
                const selected = selection?.type === "wall" && selection.wallId === edge.id;
                return (
                    <g key={edge.id}>
                        <line
                            x1={points[0]!.x}
                            y1={points[0]!.y}
                            x2={points[1]!.x}
                            y2={points[1]!.y}
                            stroke="transparent"
                            strokeWidth="20"
                            pointerEvents="stroke"
                            vectorEffect="non-scaling-stroke"
                            onPointerDown={(event) => {
                                if (editMode === "doors") return;
                                event.stopPropagation();
                                event.preventDefault();
                                event.currentTarget.setPointerCapture(event.pointerId);
                                if (lineSelectTimerRef.current !== null) clearTimeout(lineSelectTimerRef.current);
                                const pointerId = event.pointerId;
                                lineSelectPointerRef.current = { pointerId, x: event.clientX, y: event.clientY };
                                lineSelectTimerRef.current = setTimeout(() => {
                                    if (lineSelectPointerRef.current?.pointerId !== pointerId) return;
                                    lineSelectPointerRef.current = null;
                                    lineSelectTimerRef.current = null;
                                    mapController.setSelection(selected ? null : { type: "wall", wallId: edge.id });
                                    mapDocument.updateWallState({ ...wallStateRef.current, lastNodeId: null });
                                }, 500);
                            }}
                            onPointerMove={(event) => {
                                const press = lineSelectPointerRef.current;
                                if (press?.pointerId === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) {
                                    clearTimeout(lineSelectTimerRef.current!);
                                    lineSelectTimerRef.current = null;
                                    lineSelectPointerRef.current = null;
                                }
                            }}
                            onPointerUp={(event) => {
                                if (lineSelectPointerRef.current?.pointerId !== event.pointerId) {
                                    event.currentTarget.setAttribute("data-map-suppress-tap", "");
                                }
                                if (lineSelectTimerRef.current !== null) clearTimeout(lineSelectTimerRef.current);
                                lineSelectTimerRef.current = null;
                                lineSelectPointerRef.current = null;
                            }}
                            onPointerCancel={() => {
                                if (lineSelectTimerRef.current !== null) clearTimeout(lineSelectTimerRef.current);
                                lineSelectTimerRef.current = null;
                                lineSelectPointerRef.current = null;
                            }}
                        />
                        {selected && (
                            <line
                                x1={points[0]!.x}
                                y1={points[0]!.y}
                                x2={points[1]!.x}
                                y2={points[1]!.y}
                                stroke="blue"
                                strokeWidth="4"
                                vectorEffect="non-scaling-stroke"
                                pointerEvents="none"
                            />
                        )}
                        <DoorWall
                            wall={edge}
                            points={points}
                            editMode={editMode}
                            selectedDoorId={selection?.type === "door" && selection.wallId === edge.id ? selection.doorId : null}
                            onSelectDoor={(doorId) => mapController.setSelection({ type: "door", wallId: edge.id, doorId })}
                            onMoveDoor={(doorId, position) => handleDoorMove(edge.id, doorId, position)}
                        />
                    </g>
                );
            })}
            {editMode === "walls" && displayedNodes.filter((node) => visibleNodeIds.has(node.id)).map((node) => (
                <g key={node.id}>
                    <circle cx={node.x} cy={node.y} r={2 / scale} fill="white" vectorEffect="non-scaling-stroke" />
                    <circle
                        cx={node.x}
                        cy={node.y}
                        r={10 / scale}
                        fill="transparent"
                        pointerEvents="all"
                        data-map-node=""
                        onPointerDown={(event) => {
                            event.preventDefault();
                            event.currentTarget.setPointerCapture(event.pointerId);
                            if (longPressTimerRef.current !== null) clearTimeout(longPressTimerRef.current);
                            const pointerId = event.pointerId;
                            longPressTimerRef.current = setTimeout(() => {
                                longPressTimerRef.current = null;
                                movingPointerIdRef.current = pointerId;
                                const next = { nodeId: node.id, position: { x: node.x, y: node.y } };
                                movingNodeRef.current = next;
                                setMovingNode(next);
                                mapController.setHandlingMove(true);
                            }, 500);
                        }}
                        onPointerUp={(event) => {
                            if (longPressTimerRef.current !== null) clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                            finishNodeMove(event.pointerId, true);
                        }}
                        onPointerCancel={(event) => {
                            if (longPressTimerRef.current !== null) clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                            finishNodeMove(event.pointerId, false);
                        }}
                    />
                </g>
            ))}
            {wallState.lastNodeId && displayedNodeById.get(wallState.lastNodeId) && (
                <circle
                    cx={displayedNodeById.get(wallState.lastNodeId)!.x}
                    cy={displayedNodeById.get(wallState.lastNodeId)!.y}
                    r={5 / scale}
                    fill="blue"
                    pointerEvents="none"
                />
            )}
        </g>
    );
};
