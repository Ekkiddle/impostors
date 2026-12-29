// responsible for rendering and managing the visual representation of walls on the map.

import { useEffect, useRef, useState } from "react";
import type { MapWall, MapPoint } from "../../types/map";
import type { MapController } from "./MapController";
import { SelectionEnum, type MapDocument, type WallState } from "./MapDocument";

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

export const Walls: React.FC<WallProps> = ({ mapController, mapDocument }) => {
    const [wallState, setWallState] = useState<WallState>(mapDocument.wallState);
    const wallStateRef = useRef(wallState);
    const [scale, setScale] = useState(mapController.scale);
    const [fullWallSelected, setFullWallSelected] = useState(false);
    const [movingNode, setMovingNode] = useState<MovingNode | null>(null);
    const movingNodeRef = useRef<MovingNode | null>(null);
    const movingPointerIdRef = useRef<number | null>(null);
    const longPressPointerIdRef = useRef<number | null>(null);
    const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lineSelectPointerRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
    const lineSelectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => mapController.onStateChanged((state) => setScale(state.scale)), [mapController]);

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

    useEffect(() => mapController.onWallTouch((point: MapPoint) => {
        setFullWallSelected(false);
        const currentWallState = wallStateRef.current;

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
            mapDocument.updateWallState({ ...currentWallState, lastWallpoint: point });
            return;
        }

        const wall = currentWallState.lastWallIndex !== null
            ? currentWallState.walls[currentWallState.lastWallIndex]
            : undefined;
        const wallList = wall?.points ?? [];
        const pointIndex = wallList.findIndex(
            p => p.x === currentWallState.lastWallpoint!.x && p.y === currentWallState.lastWallpoint!.y
        );
        const isWallStart = pointIndex === 0;
        const isWallEnd = pointIndex === wallList.length - 1;
        if (wall && currentWallState.lastWallIndex !== null && (isWallStart || isWallEnd)) {
            const newWalls = [...currentWallState.walls];
            newWalls[currentWallState.lastWallIndex] = {
                ...wall,
                points: isWallStart ? [point, ...wall.points] : [...wall.points, point],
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
            walls: [...currentWallState.walls, newWall],
            lastWallpoint: point,
            lastWallIndex: currentWallState.walls.length,
        });
    }), [mapController, mapDocument]);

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
                        replacementWalls.push({ id: crypto.randomUUID(), points: before, doors: [] });
                    }
                    if (after.length > 1) {
                        replacementWalls.push({ id: crypto.randomUUID(), points: after, doors: [] });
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

    return (
        <g>
            {displayedWalls.map((wall, index) => (
                <g key={index}>
                    <polyline
                        points={wall.points.map((point) => `${point.x},${point.y}`).join(" ")}
                        fill="none"
                        stroke="white"
                        strokeWidth="2"
                        vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                        points={wall.points.map((point) => `${point.x},${point.y}`).join(" ")}
                        fill="none"
                        stroke="transparent"
                        strokeWidth="10"
                        pointerEvents="stroke"
                        vectorEffect="non-scaling-stroke"
                        onPointerDown={(event) => {
                            const selectedWallpoint = wallStateRef.current.lastWallpoint;
                            if (
                                selectedWallpoint !== null &&
                                !wall.points.some(
                                    (point) => point.x === selectedWallpoint.x && point.y === selectedWallpoint.y
                                )
                            ) return;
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
                                mapDocument.updateWallState({
                                    ...currentWallState,
                                    lastWallpoint: null,
                                    lastWallIndex: selectWall ? index : null,
                                });
                            }, 500);
                        }}
                        onPointerMove={(event) => {
                            const linePress = lineSelectPointerRef.current;
                            if (
                                linePress?.pointerId === event.pointerId &&
                                Math.hypot(event.clientX - linePress.x, event.clientY - linePress.y) > 5
                            ) {
                                clearLineSelectTimer(event.pointerId);
                            }
                        }}
                        onPointerUp={(event) => {
                            event.stopPropagation();
                            clearLineSelectTimer(event.pointerId);
                        }}
                        onPointerCancel={(event) => {
                            event.stopPropagation();
                            clearLineSelectTimer(event.pointerId);
                        }}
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