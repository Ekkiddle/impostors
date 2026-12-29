import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createMapController, type MapController } from './MapController';

interface MapCanvasProps {
    mapController?: MapController;
    className?: string;
    padding?: number;
    minZoom?: number; // pixels per world unit
    maxZoom?: number; // pixels per world unit
    overlay?: React.ReactNode;
    children: React.ReactNode;
}

interface Camera {
    x: number; // world X at viewport center
    y: number; // world Y at viewport center
    zoom: number; // pixels per world unit
}

function ResetIcon() {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
            <path d="M1 4v6h6" />
            <path d="M3.51 15a9 9 0 1 0 .49-5L1 10" />
        </svg>
    );
}

function roundToNearest(value: number, nearest: number) {
    return Math.round(value / nearest) * nearest;
}

function gridSizing(zoom: number) {
    if (zoom >= 120) return 0.25;
    if (zoom >= 40) return 0.5;
    if (zoom >= 20) return 1;
    if (zoom >= 10) return 2;
    if (zoom >= 5) return 4;
    if (zoom >= 2.5) return 8;
    return 16;
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
    mapController = createMapController(),
    className = '',
    minZoom = 1,
    maxZoom = 120,
    padding = 0,
    overlay,
    children
}) => {
    const canvasRef = useRef<HTMLDivElement>(null);
    const groupRef = useRef<SVGGElement>(null);

    const [bounds, setBounds] = useState({ x: 0, y: 0, width: 100, height: 100 });
    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [camera, setCamera] = useState<Camera>({ x: 50, y: 50, zoom: 10 });

    const cameraRef = useRef(camera);
    cameraRef.current = camera;

    const boundsRef = useRef(bounds);
    boundsRef.current = bounds;

    const viewportRef = useRef(viewport);
    viewportRef.current = viewport;

    const initializedFitRef = useRef(false);
    const activePointersRef = useRef(new Map<number, { x: number; y: number }>());
    const pointerRef = useRef<{ x: number; y: number } | null>(null);
    const startRef = useRef<{ x: number; y: number } | null>(null);
    const pinchStartRef = useRef<{
        distance: number;
        zoom: number;
        anchorWorldX: number;
        anchorWorldY: number;
    } | null>(null);

    const clampCamera = useCallback(
        (next: Camera, b = boundsRef.current, vp = viewportRef.current): Camera => {
            const zoom = Math.min(maxZoom, Math.max(minZoom, next.zoom));
            if (vp.width <= 0 || vp.height <= 0) {
                return { x: next.x, y: next.y, zoom };
            }

            const halfW = vp.width / (2 * zoom);
            const halfH = vp.height / (2 * zoom);

            const minX = b.x - halfW;
            const maxX = b.x + b.width + halfW;
            const minY = b.y - halfH;
            const maxY = b.y + b.height + halfH;

            return {
                zoom,
                x: minX <= maxX ? Math.max(minX, Math.min(maxX, next.x)) : b.x + b.width / 2,
                y: minY <= maxY ? Math.max(minY, Math.min(maxY, next.y)) : b.y + b.height / 2,
            };
        },
        [minZoom, maxZoom]
    );

    const commitCamera = useCallback(
        (next: Camera, b = boundsRef.current, vp = viewportRef.current) => {
            const clamped = clampCamera(next, b, vp);
            cameraRef.current = clamped;
            setCamera(clamped);
            mapController.setOffset({ x: clamped.x, y: clamped.y });
            mapController.setScale(clamped.zoom);
            return clamped;
        },
        [clampCamera, mapController]
    );

    const fitToBounds = useCallback(
        (b = boundsRef.current, vp = viewportRef.current) => {
            if (vp.width <= 0 || vp.height <= 0) return;
            const fitZoom = Math.min(vp.width / b.width, vp.height / b.height);
            commitCamera(
                {
                    x: b.x + b.width / 2,
                    y: b.y + b.height / 2,
                    zoom: fitZoom,
                },
                b,
                vp
            );
        },
        [commitCamera]
    );

    useLayoutEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const nextViewport = {
                width: entry.contentRect.width,
                height: entry.contentRect.height,
            };
            viewportRef.current = nextViewport;
            setViewport(nextViewport);

            if (!initializedFitRef.current && nextViewport.width > 0 && nextViewport.height > 0) {
                initializedFitRef.current = true;
                fitToBounds(boundsRef.current, nextViewport);
            } else {
                commitCamera(cameraRef.current, boundsRef.current, nextViewport);
            }
        });

        observer.observe(canvas);
        return () => observer.disconnect();
    }, [commitCamera, fitToBounds]);

    useLayoutEffect(() => {
        if (!groupRef.current) return;

        const bbox = groupRef.current.getBBox();
        const width = bbox.width + 2 * padding;
        const height = bbox.height + 2 * padding;
        const nextBounds = {
            x: width ? bbox.x - padding : 0,
            y: height ? bbox.y - padding : 0,
            width: Math.max(width, 1),
            height: Math.max(height, 1),
        };

        boundsRef.current = nextBounds;
        setBounds(nextBounds);
    }, [children, padding]);

    const viewWidth = viewport.width > 0 ? viewport.width / camera.zoom : bounds.width;
    const viewHeight = viewport.height > 0 ? viewport.height / camera.zoom : bounds.height;
    const viewX = camera.x - viewWidth / 2;
    const viewY = camera.y - viewHeight / 2;

    const screenToWorld = (clientX: number, clientY: number, cam = cameraRef.current) => {
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return { x: cam.x, y: cam.y };
        const vw = rect.width / cam.zoom;
        const vh = rect.height / cam.zoom;
        const vx = cam.x - vw / 2;
        const vy = cam.y - vh / 2;
        return {
            x: vx + (clientX - rect.left) / cam.zoom,
            y: vy + (clientY - rect.top) / cam.zoom,
        };
    };

    const beginPinch = () => {
        const pointers = Array.from(activePointersRef.current.values());
        const first = pointers[0];
        const second = pointers[1];
        if (!first || !second) return;

        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        if (distance === 0) return;

        const midX = (first.x + second.x) / 2;
        const midY = (first.y + second.y) / 2;
        const anchorWorld = screenToWorld(midX, midY, cameraRef.current);

        pinchStartRef.current = {
            distance,
            zoom: cameraRef.current.zoom,
            anchorWorldX: anchorWorld.x,
            anchorWorldY: anchorWorld.y,
        };
        pointerRef.current = null;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        const target = e.target instanceof Element ? e.target : null;
        if (target?.closest("[data-map-interactive]")) return;

        if (!target?.closest("[data-map-node]")) {
            e.currentTarget.setPointerCapture(e.pointerId);
        }
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (activePointersRef.current.size >= 2) {
            beginPinch();
        } else {
            pointerRef.current = { x: e.clientX, y: e.clientY };
            startRef.current = { x: e.clientX, y: e.clientY };
        }

        mapController.handlePointerDown({ clientX: e.clientX, clientY: e.clientY } as React.PointerEvent<HTMLDivElement>);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!activePointersRef.current.has(e.pointerId)) return;
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (mapController.handlingMove && activePointersRef.current.size === 1) {
            const world = screenToWorld(e.clientX, e.clientY, cameraRef.current);
            const gridSize = gridSizing(cameraRef.current.zoom);
            mapController.handlePointerMove({
                x: roundToNearest(world.x, gridSize),
                y: roundToNearest(world.y, gridSize),
            }, e.pointerId);
            return;
        }

        if (activePointersRef.current.size >= 2) {
            if (!pinchStartRef.current) beginPinch();
            const pinch = pinchStartRef.current;
            const pointers = Array.from(activePointersRef.current.values());
            const first = pointers[0];
            const second = pointers[1];
            const rect = canvasRef.current?.getBoundingClientRect();
            if (!pinch || !first || !second || !rect) return;

            const distance = Math.hypot(second.x - first.x, second.y - first.y);
            const midX = (first.x + second.x) / 2;
            const midY = (first.y + second.y) / 2;

            const nextZoom = Math.min(maxZoom, Math.max(minZoom, pinch.zoom * (distance / pinch.distance)));
            const screenOffsetX = midX - rect.left - rect.width / 2;
            const screenOffsetY = midY - rect.top - rect.height / 2;

            commitCamera({
                zoom: nextZoom,
                x: pinch.anchorWorldX - screenOffsetX / nextZoom,
                y: pinch.anchorWorldY - screenOffsetY / nextZoom,
            });
            return;
        }

        if (pointerRef.current) {
            const dx = e.clientX - pointerRef.current.x;
            const dy = e.clientY - pointerRef.current.y;
            const current = cameraRef.current;

            commitCamera({
                ...current,
                x: current.x - dx / current.zoom,
                y: current.y - dy / current.zoom,
            });

            pointerRef.current = { x: e.clientX, y: e.clientY };
        }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
        const target = e.target instanceof Element ? e.target : null;
        const suppressTapTarget = target?.closest("[data-map-suppress-tap]");
        if (!activePointersRef.current.has(e.pointerId)) {
            suppressTapTarget?.removeAttribute("data-map-suppress-tap");
            return;
        }

        activePointersRef.current.delete(e.pointerId);
        pinchStartRef.current = null;
        suppressTapTarget?.removeAttribute("data-map-suppress-tap");

        const remainingPointers = Array.from(activePointersRef.current.values());
        if (remainingPointers.length >= 2) {
            beginPinch();
        } else {
            if (startRef.current) {
                const dx = e.clientX - startRef.current.x;
                const dy = e.clientY - startRef.current.y;
                if (!cancelled && !suppressTapTarget && Math.hypot(dx, dy) < 5) {
                    const current = cameraRef.current;
                    const world = screenToWorld(e.clientX, e.clientY, current);
                    const gridSize = gridSizing(current.zoom);
                    mapController.handlePointerUp(
                        {
                            x: roundToNearest(world.x, gridSize),
                            y: roundToNearest(world.y, gridSize),
                        },
                        world
                    );
                }
            }
            pointerRef.current = remainingPointers[0] ?? null;
        }
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        e.preventDefault();
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;

        const current = cameraRef.current;
        const anchorWorld = screenToWorld(e.clientX, e.clientY, current);
        const factor = Math.exp(-e.deltaY * 0.0015);
        const nextZoom = Math.min(maxZoom, Math.max(minZoom, current.zoom * factor));

        const screenOffsetX = e.clientX - rect.left - rect.width / 2;
        const screenOffsetY = e.clientY - rect.top - rect.height / 2;

        commitCamera({
            zoom: nextZoom,
            x: anchorWorld.x - screenOffsetX / nextZoom,
            y: anchorWorld.y - screenOffsetY / nextZoom,
        });
    };

    const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
        e.preventDefault();
        mapController.handlePointerUp(null);
    };

    const scaledGridSize = gridSizing(camera.zoom) * camera.zoom;
    const gridOriginX = (viewport.width / 2 - camera.x * camera.zoom) % scaledGridSize;
    const gridOriginY = (viewport.height / 2 - camera.y * camera.zoom) % scaledGridSize;
    const offsetX = gridOriginX - scaledGridSize;
    const offsetY = gridOriginY - scaledGridSize;

    return (
        <div
            ref={canvasRef}
            className={`relative overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing ${className}`}
            onPointerDownCapture={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={(e) => handlePointerUp(e, true)}
            onWheel={handleWheel}
            onContextMenu={handleContextMenu}
        >
            <button
                type="button"
                aria-label="Reset map view"
                data-map-interactive=""
                className="pointer-events-auto absolute right-2 top-2 z-10 cursor-pointer rounded border-0 bg-black/40 px-2 py-1 font-mono text-[10px] leading-tight text-white/80"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                    fitToBounds();
                    mapController.handlePointerUp(null);
                }}
            >
                <ResetIcon />
            </button>

            <svg className="absolute top-0 left-0 w-full h-full pointer-events-none bg-gray-900 opacity-80">
                <defs>
                    <pattern
                        id="grid"
                        x={offsetX}
                        y={offsetY}
                        width={scaledGridSize}
                        height={scaledGridSize}
                        patternUnits="userSpaceOnUse"
                    >
                        <path
                            d={`M ${scaledGridSize} 0 L 0 0 0 ${scaledGridSize}`}
                            fill="none"
                            stroke="white"
                            strokeWidth="0.5"
                        />
                    </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#grid)" />
            </svg>

            <svg
                width="100%"
                height="100%"
                viewBox={`${viewX} ${viewY} ${viewWidth} ${viewHeight}`}
                preserveAspectRatio="xMidYMid meet"
                className="absolute inset-0 block h-full w-full max-w-none max-h-none"
            >
                <g ref={groupRef}>
                    {children}
                </g>
                {overlay}
            </svg>
        </div>
    );
};
