// component to load in and save a map + all of its components from
// a JSON file (in the database, or from a local file).

import { useState } from "react";
import { MapCanvas } from "./MapCanvas";

export default function Map({ mapData }: { mapData: any }) {
    // Divide each mapData into its components
    // Components:
    // rooms (coords, polygons, text)
    // tasks (coords (in a room) + task type + task data)
    // need to make sure that the mapData is editable, so that the user can add/remove components and save the mapData back to the database.

    const [clickLocation, setClickLocation] = useState<{ x: number; y: number } | null>(null);

    const handleClickLocation = (location: { x: number; y: number } | null) => {
        console.log("Clicked location:", location);
        setClickLocation(location);
    };

    return (
        <div className="relative h-full w-full min-h-0 min-w-0 overflow-hidden border-2 border-gray-700">
            <MapCanvas
                className="w-full h-full"
                handleClickLocation={handleClickLocation}
                overlay={clickLocation && (
                    <circle
                        cx={clickLocation.x}
                        cy={clickLocation.y}
                        r={0.025}
                        stroke="yellow"
                        strokeWidth={3}
                        fill="none"
                        vectorEffect="non-scaling-stroke"
                    />
                )}
            >
                {/* Render rooms */}
                <rect x={0} y={0} width={10} height={10} stroke="blue" strokeWidth={5} fill="none" vectorEffect="non-scaling-stroke" />
            </MapCanvas>
        </div>
    );
}