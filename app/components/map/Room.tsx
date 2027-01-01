// this one is a room item for rendering individual rooms on the map
import React, { useId, useLayoutEffect } from 'react';

interface RoomProps {
    room: {
        id: string;
        name: string;
        points: { x: number; y: number }[];
        fillPath: string;
        accessibleFromOutside: boolean;
        type: string;
    };
    selectedRoomId: string | null;
    scale: number;
    editMode: string;
    onPointerDown: (roomId: string) => void;
}

const Room = ({ room, selectedRoomId, scale, editMode, onPointerDown }: RoomProps) => {
    const pathRef = React.useRef<SVGPathElement>(null);
    const clipId = useId();
    const [lines, setLines] = React.useState<string[]>([]);
    const fontSize = 10 / scale;
    const lineHeight = fontSize * 1.2;

    const centerX = room.points.reduce((sum, point) => sum + point.x, 0) / room.points.length;
    const centerY = room.points.reduce((sum, point) => sum + point.y, 0) / room.points.length;
    const xs = room.points.map(point => point.x);
    const padding = fontSize * 1;
    const maxTextWidth = Math.max(...xs) - Math.min(...xs);

    useLayoutEffect(() => {
        const pathElement = pathRef.current;
        if (!pathElement || !room.name || scale <= 10 || maxTextWidth <= 0) {
            setLines([]);
            return;
        }

        const svgEl = pathElement.ownerSVGElement;
        if (!svgEl) {
            setLines([]);
            return;
        }
        const fontSize = 10 / scale;
        const svgNS = 'http://www.w3.org/2000/svg';
        const tempText = document.createElementNS(svgNS, 'text');
        tempText.setAttribute('font-size', `${fontSize}`);
        svgEl.appendChild(tempText);

        const words = room.name.split(' ');
        const wrapped: string[] = [];
        let currentLine = '';
        for (const word of words) {
            const testLine = currentLine ? `${currentLine} ${word}` : word;
            tempText.textContent = testLine;
            const textWidth = tempText.getComputedTextLength();
            if (textWidth > maxTextWidth) {
                if (currentLine) wrapped.push(currentLine);
                currentLine = word;
            } else {
                currentLine = testLine;
            }
        }
        if (currentLine) wrapped.push(currentLine);
        svgEl.removeChild(tempText);
        tempText.remove();
        setLines(wrapped);

    }, [room.name, lineHeight, scale, maxTextWidth]);

    const startY = centerY - (lines.length - 1) * lineHeight / 2;

    const fillColor = () => {
        if (selectedRoomId === room.id && room.type === 'impostors') return '#d18710';
        if (selectedRoomId === room.id) return '#dbe21a';
        if (room.type === 'impostors') return '#cd4b4b';
        if (room.accessibleFromOutside && room.type === 'open') return '#60a5fa';
        return '#4e545f';
    };

    return (
        <g key={room.id}>
            <path
                ref={pathRef}
                d={room.fillPath}
                fill={fillColor()}
                fillOpacity={0.2}
                fillRule="evenodd"
                pointerEvents={editMode === 'rooms' ? 'auto' : 'none'}
                onPointerDown={() => onPointerDown(room.id)}
                stroke={selectedRoomId === room.id ? '#1d4ed8' : 'none'}
                strokeWidth={selectedRoomId === room.id ? 8 : 0}
                vectorEffect="non-scaling-stroke"
            />
            {room.name && scale > 10 && (
                <text
                    x={centerX}
                    y={startY}
                    fill="white"
                    fontSize={fontSize}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    pointerEvents="none"
                >
                    {lines.map((line, index) => (
                        <tspan key={index} x={centerX} dy={index === 0 ? 0 : lineHeight}>
                            {line}
                        </tspan>
                    ))}
                </text>
            )}
        </g>
    );
};

export default Room;