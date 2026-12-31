import { useEffect, useRef, useState } from 'react';
import type { Door, MapPoint, MapWall } from '@/app/types/map';
import type { MapEditMode } from './MapController';

interface DoorWallProps {
    wall: MapWall;
    points: MapPoint[];
    editMode: MapEditMode;
    selectedDoorId: string | null;
    onSelectDoor: (doorId: string) => void;
    onMoveDoor: (doorId: string, position: number) => void;
}

export interface DoorPlacement {
    door: Door;
    segmentIndex: number;
    position: number;
    width: number;
}

function segmentLength(points: MapPoint[], segmentIndex: number) {
    const start = points[segmentIndex];
    const end = points[segmentIndex + 1];
    return start && end ? Math.hypot(end.x - start.x, end.y - start.y) : 0;
}

function nearestOpenPosition(length: number, width: number, desired: number, occupied: Array<[number, number]>) {
    if (!Number.isFinite(width) || width <= 0 || width > length) return null;

    const gaps: Array<[number, number]> = [];
    let cursor = 0;
    for (const [start, end] of [...occupied].sort((a, b) => a[0] - b[0])) {
        if (start > cursor) gaps.push([cursor, start]);
        cursor = Math.max(cursor, end);
    }
    if (cursor < length) gaps.push([cursor, length]);

    let bestPosition: number | null = null;
    let bestDistance = Infinity;
    for (const [gapStart, gapEnd] of gaps) {
        const latestStart = gapEnd - width;
        if (latestStart < gapStart) continue;
        const candidate = Math.max(gapStart, Math.min(latestStart, desired));
        const distance = Math.abs(candidate - desired);
        if (distance < bestDistance) {
            bestPosition = candidate;
            bestDistance = distance;
        }
    }
    return bestPosition;
}

export function layoutDoors(points: MapPoint[], doors: Door[]): DoorPlacement[] {
    const occupied = new Map<number, Array<[number, number]>>();
    const placements: DoorPlacement[] = [];

    for (const door of doors) {
        const segmentIndex = door.segmentIndex ?? 0;
        const length = segmentLength(points, segmentIndex);
        const position = nearestOpenPosition(length, door.width, door.position ?? 0, occupied.get(segmentIndex) ?? []);
        if (position === null) continue;

        placements.push({ door, segmentIndex, position, width: door.width });
        const segmentDoors = occupied.get(segmentIndex) ?? [];
        segmentDoors.push([position, position + door.width]);
        occupied.set(segmentIndex, segmentDoors);
    }

    return placements;
}

export function findDoorPosition(
    points: MapPoint[],
    doors: Door[],
    segmentIndex: number,
    width: number,
    desired: number,
    excludedDoorId?: string
) {
    const occupied = layoutDoors(points, doors.filter((door) => door.id !== excludedDoorId))
        .filter((placement) => placement.segmentIndex === segmentIndex)
        .map((placement) => [placement.position, placement.position + placement.width] as [number, number]);
    return nearestOpenPosition(segmentLength(points, segmentIndex), width, desired, occupied);
}

function projectToSegment(point: MapPoint, start: MapPoint, end: MapPoint) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return 0;
    const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
    return t * Math.sqrt(lengthSquared);
}

function screenToMapPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const screenPoint = svg.createSVGPoint();
    screenPoint.x = clientX;
    screenPoint.y = clientY;
    const point = screenPoint.matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
}

export function getDoorPaths(points: MapPoint[], placement: DoorPlacement) {
    const start = points[placement.segmentIndex];
    const end = points[placement.segmentIndex + 1];
    if (!start || !end) return null;
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length === 0) return null;

    const direction = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
    const right = { x: -direction.y, y: direction.x };
    const openingStart = {
        x: start.x + direction.x * placement.position,
        y: start.y + direction.y * placement.position,
    };
    const hingeAtEnd = placement.door.orientation === 'right';
    const hinge = hingeAtEnd
        ? { x: openingStart.x + direction.x * placement.width, y: openingStart.y + direction.y * placement.width }
        : openingStart;
    const intoOpening = hingeAtEnd ? { x: -direction.x, y: -direction.y } : direction;
    const side = placement.door.offset >= 0 ? 1 : -1;
    const swingEnd = { x: hinge.x + right.x * side * placement.width, y: hinge.y + right.y * side * placement.width };
    const jamb = { x: hinge.x + intoOpening.x * placement.width, y: hinge.y + intoOpening.y * placement.width };
    const cross = intoOpening.x * right.y * side - intoOpening.y * right.x * side;
    const sweep = cross > 0 ? 1 : 0;

    return {
        arc: `M ${jamb.x} ${jamb.y} A ${placement.width} ${placement.width} 0 0 ${sweep} ${swingEnd.x} ${swingEnd.y}`,
        leaf: `M ${hinge.x} ${hinge.y} L ${swingEnd.x} ${swingEnd.y}`,
        sector: `M ${hinge.x} ${hinge.y} L ${jamb.x} ${jamb.y} A ${placement.width} ${placement.width} 0 0 ${sweep} ${swingEnd.x} ${swingEnd.y} Z`,
    };
}

const DoorWall: React.FC<DoorWallProps> = ({ wall, points, editMode, selectedDoorId, onSelectDoor, onMoveDoor }) => {
    const pressRef = useRef<{
        pointerId: number;
        doorId: string;
        startX: number;
        startY: number;
        timer: ReturnType<typeof setTimeout>;
    } | null>(null);
    const draggingDoorRef = useRef<string | null>(null);
    const dragPositionRef = useRef<{ doorId: string; position: number } | null>(null);
    const [dragPosition, setDragPosition] = useState<{ doorId: string; position: number } | null>(null);
    useEffect(() => () => {
        if (pressRef.current) clearTimeout(pressRef.current.timer);
    }, []);
    const displayDoors = dragPosition
        ? wall.doors.map((door) => door.id === dragPosition.doorId ? { ...door, position: dragPosition.position } : door)
        : wall.doors;
    const placements = layoutDoors(points, displayDoors);

    const setPreviewPosition = (doorId: string, position: number) => {
        const next = { doorId, position };
        dragPositionRef.current = next;
        setDragPosition(next);
    };

    const handlePointerDown = (event: React.PointerEvent<SVGPathElement>, placement: DoorPlacement) => {
        if (editMode !== 'doors') return;
        event.stopPropagation();
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        onSelectDoor(placement.door.id);
        if (pressRef.current) clearTimeout(pressRef.current.timer);
        draggingDoorRef.current = null;
        dragPositionRef.current = null;
        const timer = setTimeout(() => {
            if (pressRef.current?.pointerId !== event.pointerId) return;
            draggingDoorRef.current = placement.door.id;
            setPreviewPosition(placement.door.id, placement.position);
        }, 450);
        pressRef.current = {
            pointerId: event.pointerId,
            doorId: placement.door.id,
            startX: event.clientX,
            startY: event.clientY,
            timer,
        };
    };

    const handlePointerMove = (event: React.PointerEvent<SVGPathElement>, placement: DoorPlacement) => {
        const press = pressRef.current;
        if (!press || press.pointerId !== event.pointerId || press.doorId !== placement.door.id) return;
        if (!draggingDoorRef.current && Math.hypot(event.clientX - press.startX, event.clientY - press.startY) > 5) {
            clearTimeout(press.timer);
            pressRef.current = null;
            return;
        }
        if (draggingDoorRef.current !== placement.door.id) return;

        const svg = event.currentTarget.ownerSVGElement;
        const pointer = svg ? screenToMapPoint(svg, event.clientX, event.clientY) : null;
        const start = points[placement.segmentIndex];
        const end = points[placement.segmentIndex + 1];
        if (!pointer || !start || !end) return;
        setPreviewPosition(placement.door.id, projectToSegment(pointer, start, end));
    };

    const handlePointerUp = (event: React.PointerEvent<SVGPathElement>, placement: DoorPlacement) => {
        const press = pressRef.current;
        if (!press || press.pointerId !== event.pointerId) return;
        clearTimeout(press.timer);
        const draggedPosition = dragPositionRef.current;
        if (draggingDoorRef.current === placement.door.id && draggedPosition?.doorId === placement.door.id) {
            onMoveDoor(placement.door.id, draggedPosition.position);
        }
        pressRef.current = null;
        draggingDoorRef.current = null;
        dragPositionRef.current = null;
        setDragPosition(null);
    };

    const handlePointerCancel = (event: React.PointerEvent<SVGPathElement>) => {
        if (pressRef.current?.pointerId !== event.pointerId) return;
        clearTimeout(pressRef.current.timer);
        pressRef.current = null;
        draggingDoorRef.current = null;
        dragPositionRef.current = null;
        setDragPosition(null);
    };

    return (
        <g>
            {points.slice(0, -1).map((start, segmentIndex) => {
                const end = points[segmentIndex + 1];
                if (!end) return null;
                const dx = end.x - start.x;
                const dy = end.y - start.y;
                const length = Math.hypot(dx, dy);
                if (length === 0) return null;
                const segmentDoors = placements
                    .filter((placement) => placement.segmentIndex === segmentIndex)
                    .sort((a, b) => a.position - b.position);
                const isVisible = wall.style !== 'invisible' || editMode === 'walls';
                const strokeDasharray = wall.style === 'temporary' ? '6 4' : undefined;
                const strokeColor = wall.style === 'invisible' ? "#396ac3" : "white";
                const strokes: React.ReactNode[] = [];
                let cursor = 0;
                for (const placement of isVisible ? segmentDoors : []) {
                    if (placement.position > cursor) {
                        strokes.push(
                            <line
                                key={`${placement.door.id}-before`}
                                x1={start.x + dx * cursor / length}
                                y1={start.y + dy * cursor / length}
                                x2={start.x + dx * placement.position / length}
                                y2={start.y + dy * placement.position / length}
                                stroke={strokeColor}
                                strokeWidth="2"
                                strokeDasharray={strokeDasharray}
                                vectorEffect="non-scaling-stroke"
                            />
                        );
                    }
                    cursor = Math.max(cursor, placement.position + placement.width);
                }
                if (isVisible && cursor < length) {
                    strokes.push(
                        <line
                            key="after-doors"
                            x1={start.x + dx * cursor / length}
                            y1={start.y + dy * cursor / length}
                            x2={end.x}
                            y2={end.y}
                            stroke={strokeColor}
                            strokeWidth="2"
                            strokeDasharray={strokeDasharray}
                            vectorEffect="non-scaling-stroke"
                        />
                    );
                }
                return <g key={segmentIndex}>{strokes}</g>;
            })}
            {wall.style !== 'invisible' && placements.map((placement) => {
                const paths = getDoorPaths(points, placement);
                if (!paths) return null;
                const selected = selectedDoorId === placement.door.id;
                return (
                    <g key={placement.door.id}>
                        <path d={paths.arc} fill="none" stroke={selected ? '#facc15' : 'white'} strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                        <path d={paths.leaf} fill="none" stroke={selected ? '#facc15' : 'white'} strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                        <path
                            d={`${paths.arc} ${paths.leaf}`}
                            fill="none"
                            stroke="transparent"
                            strokeWidth="16"
                            vectorEffect="non-scaling-stroke"
                            pointerEvents="stroke"
                            data-map-interactive={editMode === 'doors' ? '' : undefined}
                            style={{ pointerEvents: editMode === 'doors' ? 'stroke' : 'none' }}
                            aria-label="Door"
                            onPointerDown={(event) => handlePointerDown(event, placement)}
                            onPointerMove={(event) => handlePointerMove(event, placement)}
                            onPointerUp={(event) => handlePointerUp(event, placement)}
                            onPointerCancel={handlePointerCancel}
                        />
                    </g>
                );
            })}
        </g>
    );
};

export default DoorWall;
