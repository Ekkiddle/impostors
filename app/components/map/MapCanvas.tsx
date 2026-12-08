import React, { useLayoutEffect, useRef, useState } from 'react';

interface MapCanvasProps {
    className?: string;
    padding?: number;
    minZoom?: number;
    maxZoom?: number;
    handleClickLocation?: (location: { x: number; y: number } | null) => void;
    handleContextMenuLocation?: (location: { x: number; y: number } | null) => void;
    overlay?: React.ReactNode;
    children: React.ReactNode;
}

function ResetIcon() {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
            <path d="M1 4v6h6" />
            <path d="M3.51 15a9 9 0 1 0 .49-5L1 10" />
        </svg>
    );
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
    className = '',
    minZoom = 0.05,
    maxZoom = 2,
    padding = 0,
    handleClickLocation,
    handleContextMenuLocation,
    overlay,
    children
}) => {
    const canvasRef = useRef<HTMLDivElement>(null);
    const groupRef = useRef<SVGGElement>(null);
    const [bounds, setBounds] = useState({ x: 0, y: 0, width: 100, height: 100 });
    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
    const [clickLocation, setClickLocation] = useState<{ x: number; y: number } | null>(null);

    const activePointersRef = useRef(new Map<number, { x: number; y: number }>());
    const pointerRef = useRef<{ x: number; y: number } | null>(null);
    const startRef = useRef<{ x: number; y: number } | null>(null);
    const pinchStartRef = useRef<{
        distance: number;
        scale: number;
        anchorX: number;
        anchorY: number;
    } | null>(null);

    useLayoutEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
        });
        observer.observe(canvas);
        return () => observer.disconnect();
    }, []);

    useLayoutEffect(() => {
        if (groupRef.current) {
            const bbox = groupRef.current.getBBox();
            const width = bbox.width + 2 * padding;
            const height = bbox.height + 2 * padding;
            setBounds({
                x: width ? bbox.x - padding : 0,
                y: height ? bbox.y - padding : 0,
                width: Math.max(width, 1),
                height: Math.max(height, 1)
            });
        }
    }, [children, padding]);

    const fitScale = viewport.width > 0 && viewport.height > 0
        ? Math.min(viewport.width / bounds.width, viewport.height / bounds.height)
        : 1;
    const fitOffsetX = (viewport.width - bounds.width * fitScale) / 2 - bounds.x * fitScale;
    const fitOffsetY = (viewport.height - bounds.height * fitScale) / 2 - bounds.y * fitScale;

    const clampTransform = (next: typeof transform) => {
        const displayedScale = fitScale * next.scale;
        if (viewport.width <= 0 || viewport.height <= 0 || displayedScale <= 0) return next;

        const contentLeft = (viewport.width - bounds.width * fitScale) / 2
            + fitScale * (next.scale - 1) * bounds.x;
        const contentTop = (viewport.height - bounds.height * fitScale) / 2
            + fitScale * (next.scale - 1) * bounds.y;
        const contentWidth = bounds.width * displayedScale;
        const contentHeight = bounds.height * displayedScale;
        const visibleWidth = Math.min(4, bounds.width, viewport.width / displayedScale) * displayedScale;
        const visibleHeight = Math.min(4, bounds.height, viewport.height / displayedScale) * displayedScale;
        const minX = visibleWidth - contentLeft - contentWidth;
        const maxX = viewport.width - visibleWidth - contentLeft;
        const minY = visibleHeight - contentTop - contentHeight;
        const maxY = viewport.height - visibleHeight - contentTop;

        return {
            ...next,
            x: Math.max(minX, Math.min(maxX, next.x)),
            y: Math.max(minY, Math.min(maxY, next.y))
        };
    };

    const beginPinch = () => {
        const pointers = Array.from(activePointersRef.current.values());
        const first = pointers[0];
        const second = pointers[1];
        if (!first || !second) return;

        const midpointX = (first.x + second.x) / 2;
        const midpointY = (first.y + second.y) / 2;
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        if (distance === 0) return;

        pinchStartRef.current = {
            distance,
            scale: transform.scale,
            anchorX: (midpointX - fitOffsetX - transform.x) / transform.scale,
            anchorY: (midpointY - fitOffsetY - transform.y) / transform.scale
        };
        pointerRef.current = null;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointersRef.current.size >= 2) {
            beginPinch();
        } else {
            pointerRef.current = { x: e.clientX, y: e.clientY };
            startRef.current = { x: e.clientX, y: e.clientY };
        }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!activePointersRef.current.has(e.pointerId)) return;
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (activePointersRef.current.size >= 2) {
            if (!pinchStartRef.current) beginPinch();
            const pinchStart = pinchStartRef.current;
            const pointers = Array.from(activePointersRef.current.values());
            const first = pointers[0];
            const second = pointers[1];
            if (!pinchStart || !first || !second) return;

            const distance = Math.hypot(second.x - first.x, second.y - first.y);
            const midpointX = (first.x + second.x) / 2;
            const midpointY = (first.y + second.y) / 2;
            const scale = Math.min(maxZoom, Math.max(minZoom, pinchStart.scale * distance / pinchStart.distance));
            setTransform(clampTransform({
                x: midpointX - fitOffsetX - pinchStart.anchorX * scale,
                y: midpointY - fitOffsetY - pinchStart.anchorY * scale,
                scale
            }));
            return;
        }

        if (pointerRef.current) {
            const dx = e.clientX - pointerRef.current.x;
            const dy = e.clientY - pointerRef.current.y;
            setTransform((prev) => clampTransform({ ...prev, x: prev.x + dx, y: prev.y + dy }));
            pointerRef.current = { x: e.clientX, y: e.clientY };
        }
    }

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        activePointersRef.current.delete(e.pointerId);
        pinchStartRef.current = null;
        const remainingPointers = Array.from(activePointersRef.current.values());
        if (remainingPointers.length >= 2) {
            beginPinch();
        } else {
            // calculate total moved:
            const dx = e.clientX - startRef.current!.x;
            const dy = e.clientY - startRef.current!.y;
            if (Math.hypot(dx, dy) < 5) {
                const canvasRect = e.currentTarget.getBoundingClientRect();
                const gridSize = gridSizing(transform.scale);
                const screenScale = fitScale * transform.scale;
                const clickX = roundToNearest(
                    (e.clientX - canvasRect.left - fitOffsetX - transform.x) / screenScale,
                    gridSize
                );
                const clickY = roundToNearest(
                    (e.clientY - canvasRect.top - fitOffsetY - transform.y) / screenScale,
                    gridSize
                );
                setClickLocation({ x: clickX, y: clickY });
                handleClickLocation?.({ x: clickX, y: clickY });
            }
            pointerRef.current = remainingPointers[0] ?? null;
        }
    };

    const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
        e.preventDefault();
        setClickLocation(null);
        handleContextMenuLocation?.(null);
    };

    function roundToNearest(value: number, nearest: number) {
        return Math.round(value / nearest) * nearest;
    }

    function gridSizing(scale: number) {
        if (scale >= 2) return 0.5;
        if (scale >= 0.5) return 1;
        if (scale >= 0.25) return 2;
        if (scale >= 0.125) return 4;
        if (scale >= 0.0625) return 8;
        if (scale >= 0.03125) return 16;
        return 32;
    }
    const scaledGridSize = gridSizing(transform.scale) * fitScale * transform.scale;
    const offsetX = ((fitOffsetX + transform.x) % scaledGridSize) - scaledGridSize;
    const offsetY = ((fitOffsetY + transform.y) % scaledGridSize) - scaledGridSize;

    return (
        <div
            ref={canvasRef}
            className={`relative overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing ${className}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onContextMenu={handleContextMenu}
        >
            <div className="pointer-events-none absolute left-2 top-2 z-10 rounded bg-black/40 px-2 py-1 font-mono text-[10px] leading-tight text-white/80">
                x: {clickLocation?.x.toFixed(1) ?? 0} | y: {clickLocation?.y.toFixed(1) ?? 0}
            </div>
            <button
                type="button"
                aria-label="Reset map view"
                className="pointer-events-auto absolute right-2 top-2 z-10 cursor-pointer rounded border-0 bg-black/40 px-2 py-1 font-mono text-[10px] leading-tight text-white/80"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                    setTransform({ x: 0, y: 0, scale: 1 });
                    setClickLocation(null);
                    handleClickLocation?.(null);
                }}
            >
                <ResetIcon />
            </button>
            <svg className="absolute top-0 left-0 w-full h-full pointer-events-none bg-gray-900 opacity-80">
                <defs>
                    <pattern id="grid" x={offsetX} y={offsetY} width={scaledGridSize} height={scaledGridSize} patternUnits="userSpaceOnUse">
                        <path d={`M ${scaledGridSize} 0 L 0 0 0 ${scaledGridSize}`} fill="none" stroke="white" strokeWidth="0.5" />
                    </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#grid)" />
            </svg>
            <svg
                width="100%"
                height="100%"
                viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`}
                preserveAspectRatio="xMidYMid meet"
                className="absolute inset-0 block h-full w-full max-w-none max-h-none origin-top-left"
            >
                <g transform={`translate(${transform.x / fitScale}, ${transform.y / fitScale}) scale(${transform.scale})`}>
                    <g ref={groupRef}>
                        {children}
                    </g>
                    {overlay}
                </g>
            </svg>
        </div>
    );
};