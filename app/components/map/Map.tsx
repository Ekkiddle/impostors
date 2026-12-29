// component to load in and save a map + all of its components from
// a JSON file (in the database, or from a local file).

import { useEffect, useState } from "react";
import { MdCancel, MdCheckCircle, MdRedo, MdUndo } from "react-icons/md";
import type { MapData, MapGeometry, MapPoint } from "../../types/map";
import { MapCanvas } from "./MapCanvas";
import { createMapController } from "./MapController";
import { saveMapDraft, type MapDraft } from "./MapDraft";
import { Walls } from "./Walls";
import { createMapDocument } from "./MapDocument";

export default function Map({ mapData, draft }: { mapData?: MapData; draft?: MapDraft }) {
    // Divide each mapData into its components
    // Components:
    // rooms (coords, polygons, text)
    // tasks (coords (in a room) + task type + task data)
    // need to make sure that the mapData is editable, so that the user can add/remove components and save the mapData back to the database.

    const [controller] = useState(createMapController);
    const [document] = useState(() => createMapDocument({
        walls: draft?.geometry.walls ?? mapData?.walls ?? [],
    }));
    const [clickLocation, setClickLocation] = useState<MapPoint | null>(null);

    useEffect(() => controller.onWallTouch(setClickLocation), [controller]);
    useEffect(() => {
        const mapId = draft?.mapId ?? mapData?.mapId ?? null;
        const rooms = draft?.geometry.rooms ?? mapData?.rooms ?? [];
        const tasks = draft?.tasks ?? mapData?.tasks ?? [];
        const persistDraft = (walls: MapGeometry["walls"]) => {
            const geometry: MapGeometry = {
                rooms,
                walls,
            };
            const draft: MapDraft = {
                version: 1,
                mapId,
                updatedAt: new Date().toISOString(),
                geometry,
                tasks,
            };
            saveMapDraft(draft);
        };

        persistDraft(document.wallState.walls);
        return document.onWallStateChange((wallState) => persistDraft(wallState.walls));
    }, [document, draft, mapData]);

    return (
        <div className="relative h-full w-full min-h-0 min-w-0 overflow-hidden border-2 border-gray-700">
            <div className="pointer-events-none absolute left-2 top-2 z-10 flex gap-1">
                <button
                    type="button"
                    aria-label="Undo"
                    className="pointer-events-auto cursor-pointer rounded border border-white/20 bg-black/50 p-2 text-white/80 transition-all duration-150 hover:bg-black/70 active:scale-95 active:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    onClick={() => document.undo()}
                >
                    <MdUndo size={20} />
                </button>
                <button
                    type="button"
                    aria-label="Redo"
                    className="pointer-events-auto cursor-pointer rounded border border-white/20 bg-black/50 p-2 text-white/80 transition-all duration-150 hover:bg-black/70 active:scale-95 active:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    onClick={() => document.redo()}
                >
                    <MdRedo size={20} />
                </button>
                <button
                    type="button"
                    aria-label="Accept"
                    className="pointer-events-auto cursor-pointer rounded border border-white/20 bg-black/50 p-2 text-white/80 transition-all duration-150 hover:bg-black/70 active:scale-95 active:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    onClick={() => document.accept()}
                >
                    <MdCheckCircle size={20} />
                </button>
                <button
                    type="button"
                    aria-label="Delete"
                    className="pointer-events-auto cursor-pointer rounded border border-white/20 bg-black/50 p-2 text-white/80 transition-all duration-150 hover:bg-black/70 active:scale-95 active:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    onClick={() => document.delete()}
                >
                    <MdCancel size={20} />
                </button>
            </div>
            <MapCanvas
                className="w-full h-full"
                mapController={controller}
            >
                {/* Render walls */}
                <Walls mapController={controller} mapDocument={document} />
            </MapCanvas>
        </div>
    );
}