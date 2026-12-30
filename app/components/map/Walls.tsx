// responsible for rendering and managing the visual representation of walls on the map.

import { useEffect, useRef, useState } from "react";
import type { Door, MapWall, MapPoint } from "../../types/map";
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
    origin: MapPoint;
    position: MapPoint;
}

function isPointOnSegmentInterior(
    point: MapPoint,
    start: MapPoint,
    end: MapPoint,
    proximityPoint = point,
    maxDistance = 1e-6
) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return false;

    const projection = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
    if (projection <= 0 || projection >= 1) return false;

    const proximityProjection = Math.max(0, Math.min(1,
        ((proximityPoint.x - start.x) * dx + (proximityPoint.y - start.y) * dy) / lengthSquared
    ));
    const closestX = start.x + proximityProjection * dx;
    const closestY = start.y + proximityProjection * dy;
    return Math.hypot(proximityPoint.x - closestX, proximityPoint.y - closestY) <= maxDistance;
}

function insertPointIntoWalls(
    walls: MapWall[],
    point: MapPoint,
    proximityPoint = point,
    maxDistance = 1e-6
) {
    let changed = false;
    const updatedWalls = walls.map((wall) => {
        let inserted = false;
        const points: MapPoint[] = [];
        const splitSegments: Array<{ segmentIndex: number; splitPosition: number; leftLength: number; rightLength: number }> = [];
        wall.points.forEach((wallPoint, index) => {
            points.push(wallPoint);
            const nextPoint = wall.points[index + 1];
            if (nextPoint && isPointOnSegmentInterior(point, wallPoint, nextPoint, proximityPoint, maxDistance)) {
                points.push(point);
                inserted = true;
                splitSegments.push({
                    segmentIndex: index,
                    splitPosition: Math.hypot(point.x - wallPoint.x, point.y - wallPoint.y),
                    leftLength: Math.hypot(point.x - wallPoint.x, point.y - wallPoint.y),
                    rightLength: Math.hypot(nextPoint.x - point.x, nextPoint.y - point.y),
                });
            }
        });

        if (!inserted) return wall;
        changed = true;
        const doors = wall.doors.map((door) => {
            const segmentIndex = door.segmentIndex ?? 0;
            const precedingSplits = splitSegments.filter((split) => split.segmentIndex < segmentIndex).length;
            const split = splitSegments.find((candidate) => candidate.segmentIndex === segmentIndex);
            const nextSegmentIndex = segmentIndex + precedingSplits;
            if (!split) return { ...door, segmentIndex: nextSegmentIndex };

            const position = door.position ?? 0;
            if (position + door.width <= split.splitPosition) {
                return { ...door, segmentIndex: nextSegmentIndex, position };
            }
            if (position >= split.splitPosition) {
                return { ...door, segmentIndex: nextSegmentIndex + 1, position: position - split.splitPosition };
            }

            const leftPosition = split.leftLength >= door.width
                ? Math.max(0, Math.min(split.leftLength - door.width, position))
                : null;
            const rightPosition = split.rightLength >= door.width
                ? split.splitPosition + Math.max(0, Math.min(split.rightLength - door.width, position - split.splitPosition))
                : null;
            if (leftPosition === null && rightPosition === null) {
                return { ...door, segmentIndex: nextSegmentIndex, position: split.leftLength };
            }
            if (rightPosition === null || (leftPosition !== null && Math.abs(position - leftPosition) <= Math.abs(position - rightPosition))) {
                return { ...door, segmentIndex: nextSegmentIndex, position: leftPosition! };
            }
            return { ...door, segmentIndex: nextSegmentIndex + 1, position: rightPosition! - split.splitPosition };
        });
        return { ...wall, points, doors };
    });

    return changed ? updatedWalls : walls;
}

export const Walls: React.FC<WallProps> = ({ mapController, mapDocument }) => {
    const [wallState, setWallState] = useState<WallState>(mapDocument.wallState);
    const wallStateRef = useRef(wallState);
    const [controllerState, setControllerState] = useState(mapController.getSnapshot());
    const { scale, editMode, selection } = controllerState;
    const [fullWallSelected, setFullWallSelected] = useState(false);
    const [movingNode, setMovingNode] = useState<MovingNode | null>(null);
    const movingNodeRef = useRef<MovingNode | null>(null);
    const movingPointerIdRef = useRef<number | null>(null);
    const longPressPointerIdRef = useRef<number | null>(null);
    const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lineSelectPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
    const lineSelectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => mapController.onStateChanged(setControllerState), [mapController]);

    useEffect(() => mapDocument.onWallStateChange((newWallState) => {
        wallStateRef.current = newWallState;
        setWallState(newWallState);
    }), [mapDocument]);

    useEffect(() => mapController.onWallMove((point, pointerId) => {
        if (movingPointerIdRef.current !== pointerId) return;
        const currentMovingNode = movingNodeRef.current;
        if (!currentMovingNode) return;

        const nextMovingNode = { ...currentMovingNode, position: point };
        movingNodeRef.current = nextMovingNode;
        setMovingNode(nextMovingNode);
    }), [mapController]);

    useEffect(() => () => {
        if (longPressTimerRef.current !== null) {
            clearTimeout(longPressTimerRef.current);
        }
        if (lineSelectTimerRef.current !== null) {
            clearTimeout(lineSelectTimerRef.current);
        }
        if (movingPointerIdRef.current !== null) {
            mapController.setHandlingMove(false);
        }
    }, [mapController]);

    useEffect(() => mapController.onWallTouch((point: MapPoint, rawPoint?: MapPoint) => {
        setFullWallSelected(false);
        mapController.setSelection(null);
        const currentWallState = wallStateRef.current;

        if (editMode === 'doors') {
            const touch = rawPoint ?? point;
            const maxDistance = 6 / scale;
            let closest: { wallIndex: number; segmentIndex: number; position: number; distance: number } | null = null;
            for (const [wallIndex, wall] of currentWallState.walls.entries()) {
                for (let segmentIndex = 0; segmentIndex < wall.points.length - 1; segmentIndex += 1) {
                    const start = wall.points[segmentIndex];
                    const end = wall.points[segmentIndex + 1];
                    if (!start || !end) continue;
                    const dx = end.x - start.x;
                    const dy = end.y - start.y;
                    const lengthSquared = dx * dx + dy * dy;
                    if (lengthSquared === 0) continue;
                    const t = Math.max(0, Math.min(1, ((touch.x - start.x) * dx + (touch.y - start.y) * dy) / lengthSquared));
                    const projected = { x: start.x + t * dx, y: start.y + t * dy };
                    const distance = Math.hypot(touch.x - projected.x, touch.y - projected.y);
                    if (!closest || distance < closest.distance) {
                        closest = { wallIndex, segmentIndex, position: t * Math.sqrt(lengthSquared), distance };
                    }
                }
            }

            if (!closest || closest.distance > maxDistance) return;
            const wall = currentWallState.walls[closest.wallIndex];
            if (!wall) return;
            const start = wall.points[closest.segmentIndex];
            const end = wall.points[closest.segmentIndex + 1];
            if (!start || !end) return;
            const width = Math.min(1, Math.hypot(end.x - start.x, end.y - start.y));
            const position = findDoorPosition(wall.points, wall.doors, closest.segmentIndex, width, closest.position);
            if (position === null) return;

            const door: Door = {
                id: crypto.randomUUID(),
                segmentIndex: closest.segmentIndex,
                position,
                offset: position,
                width: 1,
                orientation: 'left',
            };
            const newWalls = [...currentWallState.walls];
            newWalls[closest.wallIndex] = { ...wall, doors: [...wall.doors, door] };
            mapDocument.updateWallState({ ...currentWallState, walls: newWalls });
            mapController.setSelection({ type: 'door', wallId: wall.id, doorId: door.id });
            return;
        }

        let existingPoint: { point: MapPoint; wallIndex: number } | null = null;
        if (currentWallState.lastWallpoint === null) {
            for (const [wallIndex, wall] of currentWallState.walls.entries()) {
                const pointIndex = wall.points.findIndex(
                    wallPoint => wallPoint.x === point.x && wallPoint.y === point.y
                );
                if (pointIndex !== -1) {
                    const existingWallPoint = wall.points[pointIndex];
                    if (existingWallPoint !== undefined) {
                        existingPoint = { point: existingWallPoint, wallIndex };
                        break;
                    }
                }
            }
        }

        if (existingPoint !== null) {
            mapDocument.updateWallState({
                ...currentWallState,
                lastWallpoint: existingPoint.point,
                lastWallIndex: existingPoint.wallIndex,
            });
            return;
        }

        if (currentWallState.lastWallpoint == null) {
            const wallsWithPoint = insertPointIntoWalls(
                currentWallState.walls,
                point,
                rawPoint ?? point,
                rawPoint ? 5.5 / scale : 1e-6
            );
            const wallIndex = wallsWithPoint.findIndex((wall) =>
                wall.points.some((wallPoint) => wallPoint.x === point.x && wallPoint.y === point.y)
            );
            mapDocument.updateWallState({
                ...currentWallState,
                walls: wallsWithPoint,
                lastWallpoint: point,
                lastWallIndex: wallIndex === -1 ? currentWallState.lastWallIndex : wallIndex,
            });
            return;
        }

        const selectedPoint = currentWallState.lastWallpoint;
        const findConnectedWallIndex = (walls: MapWall[]) => walls.findIndex((candidateWall) =>
            candidateWall.points.some((wallPoint, pointIndex) => {
                if (wallPoint.x !== selectedPoint.x || wallPoint.y !== selectedPoint.y) return false;

                return [-1, 1].some((offset) => {
                    const neighbor = candidateWall.points[pointIndex + offset];
                    return neighbor?.x === point.x && neighbor.y === point.y;
                });
            })
        );
        const existingWallIndex = findConnectedWallIndex(currentWallState.walls);
        if (existingWallIndex !== -1) {
            mapDocument.updateWallState({
                ...currentWallState,
                lastWallpoint: point,
                lastWallIndex: existingWallIndex,
            });
            return;
        }

        const wallsWithPoint = insertPointIntoWalls(
            currentWallState.walls,
            point,
            rawPoint ?? point,
            rawPoint ? 5.5 / scale : 1e-6
        );
        const connectedWallIndex = findConnectedWallIndex(wallsWithPoint);
        if (connectedWallIndex !== -1) {
            mapDocument.updateWallState({
                ...currentWallState,
                walls: wallsWithPoint,
                lastWallpoint: point,
                lastWallIndex: connectedWallIndex,
            });
            return;
        }

        const wall = currentWallState.lastWallIndex !== null
            ? wallsWithPoint[currentWallState.lastWallIndex]
            : undefined;
        const wallList = wall?.points ?? [];
        const pointIndex = wallList.findIndex(
            p => p.x === currentWallState.lastWallpoint!.x && p.y === currentWallState.lastWallpoint!.y
        );
        const isWallStart = pointIndex === 0;
        const isWallEnd = pointIndex === wallList.length - 1;
        if (wall && currentWallState.lastWallIndex !== null && (isWallStart || isWallEnd)) {
            const newWalls = [...wallsWithPoint];
            newWalls[currentWallState.lastWallIndex] = {
                ...wall,
                points: isWallStart ? [point, ...wall.points] : [...wall.points, point],
                doors: isWallStart
                    ? wall.doors.map((door) => ({ ...door, segmentIndex: (door.segmentIndex ?? 0) + 1 }))
                    : wall.doors,
            };
            mapDocument.updateWallState({
                ...currentWallState,
                walls: newWalls,
                lastWallpoint: point,
            });
            return;
        }

        const newWall: MapWall = {
            id: crypto.randomUUID(),
            points: [currentWallState.lastWallpoint, point],
            doors: [],
        };
        mapDocument.updateWallState({
            ...currentWallState,
            walls: [...wallsWithPoint, newWall],
            lastWallpoint: point,
            lastWallIndex: wallsWithPoint.length,
        });
    }), [editMode, mapController, mapDocument, scale]);

    useEffect(() => mapDocument.onSelectionEvent((event) => {
        if (event === SelectionEnum.Accept) {
            // clear the last index and last wallpoint
            const currentWallState = wallStateRef.current;
            setFullWallSelected(false);
            mapDocument.updateWallState({
                ...currentWallState,
                lastWallpoint: null,
                lastWallIndex: null,
            });
        } else if (event === SelectionEnum.Delete) {
            // Handle delete event
            const currentWallState = wallStateRef.current;
            if (currentWallState.lastWallIndex !== null && fullWallSelected) {
                const newWalls = [...currentWallState.walls];
                newWalls.splice(currentWallState.lastWallIndex, 1);
                mapDocument.updateWallState({
                    ...currentWallState,
                    walls: newWalls,
                    lastWallpoint: null,
                    lastWallIndex: null,
                });
                setFullWallSelected(false);
            }
            else if (currentWallState.lastWallIndex !== null && currentWallState.lastWallpoint) {
                const wallIndex = currentWallState.lastWallIndex;
                const lastWallpoint = currentWallState.lastWallpoint;
                const wall = currentWallState.walls[wallIndex];
                const pointIndex = wall?.points.findIndex((point) =>
                    point.x === lastWallpoint.x &&
                    point.y === lastWallpoint.y
                ) ?? -1;
                if (wall && pointIndex !== -1) {
                    const before = wall.points.slice(0, pointIndex);
                    const after = wall.points.slice(pointIndex + 1);
                    const replacementWalls: MapWall[] = [];
                    if (before.length > 1) {
                        replacementWalls.push({
                            id: wall.id,
                            points: before,
                            doors: wall.doors.filter((door) => (door.segmentIndex ?? 0) < pointIndex - 1),
                        });
                    }
                    if (after.length > 1) {
                        replacementWalls.push({
                            id: before.length > 1 ? crypto.randomUUID() : wall.id,
                            points: after,
                            doors: wall.doors
                                .filter((door) => (door.segmentIndex ?? 0) > pointIndex)
                                .map((door) => ({ ...door, segmentIndex: (door.segmentIndex ?? 0) - pointIndex - 1 })),
                        });
                    }
                    const newWalls = [...currentWallState.walls];
                    newWalls.splice(wallIndex, 1, ...replacementWalls);
                    mapDocument.updateWallState({
                        ...currentWallState,
                        walls: newWalls,
                        lastWallpoint: null,
                        lastWallIndex: null,
                    });
                }
            }
            else {
                setWallState({
                    ...currentWallState,
                    lastWallpoint: null,
                    lastWallIndex: null,
                })
            }
        }
    }), [fullWallSelected, mapDocument]);

    const clearLongPressTimer = () => {
        if (longPressTimerRef.current !== null) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
        longPressPointerIdRef.current = null;
    };

    const clearLineSelectTimer = (pointerId?: number) => {
        if (pointerId !== undefined && lineSelectPointerRef.current?.pointerId !== pointerId) return;
        if (lineSelectTimerRef.current !== null) {
            clearTimeout(lineSelectTimerRef.current);
            lineSelectTimerRef.current = null;
        }
        lineSelectPointerRef.current = null;
    };

    const finishNodeMove = (pointerId: number, commit: boolean) => {
        if (longPressPointerIdRef.current === pointerId) {
            clearLongPressTimer();
        }
        if (movingPointerIdRef.current !== pointerId) return;

        const currentMovingNode = movingNodeRef.current;
        if (commit && currentMovingNode) {
            const { origin, position } = currentMovingNode;
            if (origin.x !== position.x || origin.y !== position.y) {
                const currentWallState = wallStateRef.current;
                const newWalls = currentWallState.walls.map((wall) => {
                    let hasMovedPoint = false;
                    const points = wall.points.map((point) => {
                        if (point.x !== origin.x || point.y !== origin.y) return point;
                        hasMovedPoint = true;
                        return position;
                    });
                    return hasMovedPoint ? { ...wall, points } : wall;
                });
                mapDocument.updateWallState({
                    ...currentWallState,
                    walls: newWalls,
                    lastWallpoint: position,
                });
            }
        }

        movingNodeRef.current = null;
        movingPointerIdRef.current = null;
        setMovingNode(null);
        mapController.setHandlingMove(false);
    };

    const wallPoints = new Map<string, MapPoint>();
    const displayedWalls = movingNode
        ? wallState.walls.map((wall) => {
            let hasMovedPoint = false;
            const points = wall.points.map((point) => {
                if (point.x !== movingNode.origin.x || point.y !== movingNode.origin.y) return point;
                hasMovedPoint = true;
                return movingNode.position;
            });
            return hasMovedPoint ? { ...wall, points } : wall;
        })
        : wallState.walls;
    displayedWalls.forEach((wall) => {
        if (wall.style === 'invisible') return;
        wall.points.forEach((point) => {
            const key = movingNode &&
                point.x === movingNode.position.x &&
                point.y === movingNode.position.y
                ? `moving-${movingNode.origin.x},${movingNode.origin.y}`
                : `${point.x},${point.y}`;
            wallPoints.set(key, point);
        });
    });
    const displayedLastWallpoint = movingNode?.position ?? wallState.lastWallpoint;

    const handleDoorMove = (wallId: string, doorId: string, requestedPosition: number) => {
        const wallIndex = wallStateRef.current.walls.findIndex((wall) => wall.id === wallId);
        const wall = wallStateRef.current.walls[wallIndex];
        if (!wall) return;
        const door = wall.doors.find((candidate) => candidate.id === doorId);
        if (!door) return;
        const position = findDoorPosition(
            wall.points,
            wall.doors,
            door.segmentIndex ?? 0,
            door.width,
            requestedPosition,
            doorId
        );
        if (position === null) return;
        const newWalls = [...wallStateRef.current.walls];
        newWalls[wallIndex] = {
            ...wall,
            doors: wall.doors.map((candidate) => candidate.id === doorId ? { ...candidate, position } : candidate),
        };
        mapDocument.updateWallState({ ...wallStateRef.current, walls: newWalls });
    };

    return (
        <g>
            {displayedWalls.map((wall, index) => (
                <g key={index}>
                    <polyline
                        points={wall.points.map((point) => `${point.x},${point.y}`).join(" ")}
                        fill="none"
                        stroke="transparent"
                        strokeWidth="10"
                        pointerEvents="stroke"
                        vectorEffect="non-scaling-stroke"
                        onPointerDown={(event) => {
                            if (editMode === 'doors') return;
                            event.stopPropagation();
                            event.preventDefault();
                            event.currentTarget.setPointerCapture(event.pointerId);
                            clearLineSelectTimer();

                            const pointerId = event.pointerId;
                            lineSelectPointerRef.current = {
                                pointerId,
                                x: event.clientX,
                                y: event.clientY,
                            };
                            lineSelectTimerRef.current = setTimeout(() => {
                                if (lineSelectPointerRef.current?.pointerId !== pointerId) return;
                                lineSelectPointerRef.current = null;
                                lineSelectTimerRef.current = null;

                                const currentWallState = wallStateRef.current;
                                const selectWall =
                                    currentWallState.lastWallIndex !== index || !fullWallSelected;
                                setFullWallSelected(selectWall);
                                const selectedWall = currentWallState.walls[index];
                                mapController.setSelection(selectWall && selectedWall
                                    ? { type: 'wall', wallId: selectedWall.id }
                                    : null);
                                mapDocument.updateWallState({
                                    ...currentWallState,
                                    lastWallpoint: null,
                                    lastWallIndex: selectWall ? index : null,
                                });
                            }, 500);
                        }}
                        onPointerMove={(event) => {
                            if (editMode === 'doors') return;
                            const linePress = lineSelectPointerRef.current;
                            if (
                                linePress?.pointerId === event.pointerId &&
                                Math.hypot(event.clientX - linePress.x, event.clientY - linePress.y) > 5
                            ) {
                                clearLineSelectTimer(event.pointerId);
                            }
                        }}
                        onPointerUp={(event) => {
                            if (editMode === 'doors') return;
                            const suppressCanvasTap = lineSelectPointerRef.current?.pointerId !== event.pointerId;
                            if (suppressCanvasTap) {
                                event.currentTarget.setAttribute("data-map-suppress-tap", "");
                            }
                            clearLineSelectTimer(event.pointerId);
                        }}
                        onPointerCancel={(event) => {
                            if (editMode === 'doors') return;
                            clearLineSelectTimer(event.pointerId);
                        }}
                    />
                    <DoorWall
                        wall={wall}
                        editMode={editMode}
                        selectedDoorId={selection?.type === 'door' && selection.wallId === wall.id ? selection.doorId : null}
                        onSelectDoor={(doorId) => mapController.setSelection({ type: 'door', wallId: wall.id, doorId })}
                        onMoveDoor={(doorId, position) => handleDoorMove(wall.id, doorId, position)}
                    />
                </g>
            ))}
            {Array.from(wallPoints.entries(), ([key, point]) => (
                <g key={key}>
                    <circle
                        cx={point.x}
                        cy={point.y}
                        r={2 / scale}
                        fill="white"
                        vectorEffect="non-scaling-stroke"
                    />
                    <circle
                        cx={point.x}
                        cy={point.y}
                        r={10 / scale}
                        fill="transparent"
                        pointerEvents="all"
                        data-map-node=""
                        data-map-interactive={editMode === 'doors' ? '' : undefined}
                        onPointerDown={(event) => {
                            event.preventDefault();
                            event.currentTarget.setPointerCapture(event.pointerId);

                            if (longPressTimerRef.current !== null) {
                                clearTimeout(longPressTimerRef.current);
                            }
                            setFullWallSelected(false);
                            longPressPointerIdRef.current = event.pointerId;
                            const pointerId = event.pointerId;
                            longPressTimerRef.current = setTimeout(() => {
                                longPressTimerRef.current = null;
                                longPressPointerIdRef.current = null;
                                movingPointerIdRef.current = pointerId;
                                const nextMovingNode = {
                                    origin: { x: point.x, y: point.y },
                                    position: { x: point.x, y: point.y },
                                };
                                movingNodeRef.current = nextMovingNode;
                                setMovingNode(nextMovingNode);
                                mapController.setHandlingMove(true);
                            }, 500);

                            const currentWallState = wallStateRef.current;
                            if (
                                currentWallState.lastWallpoint !== null &&
                                currentWallState.lastWallpoint.x === point.x &&
                                currentWallState.lastWallpoint.y === point.y
                            ) {
                                event.stopPropagation();
                                return;
                            }
                        }}
                        onPointerUp={(event) => {
                            finishNodeMove(event.pointerId, true);
                        }}
                        onPointerCancel={(event) => {
                            finishNodeMove(event.pointerId, false);
                        }}
                    />
                </g>
            ))
            }
            {fullWallSelected && wallState.lastWallIndex !== null && (
                <polyline
                    points={displayedWalls[wallState.lastWallIndex]?.points.map((point) => `${point.x},${point.y}`).join(" ") ?? ""}
                    fill="none"
                    stroke="blue"
                    strokeWidth="4"
                    vectorEffect="non-scaling-stroke"
                />
            )}
            {displayedLastWallpoint && (
                <circle
                    cx={displayedLastWallpoint.x}
                    cy={displayedLastWallpoint.y}
                    r={5 / scale}
                    fill="blue"
                    pointerEvents="none"
                />
            )}
        </g >
    );
};