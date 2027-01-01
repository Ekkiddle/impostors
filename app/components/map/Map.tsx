// component to load in and save a map + all of its components from
// a JSON file (in the database, or from a local file).

import { useEffect, useState } from "react";
import { MdCancel, MdCheckCircle, MdExpandLess, MdExpandMore, MdRedo, MdUndo } from "react-icons/md";
import type { Door, MapData, MapGeometry, MapWall, RoomType, WallStyle } from "../../types/map";
import { MapCanvas } from "./MapCanvas";
import { createMapController } from "./MapController";
import { saveMapDraft, type MapDraft } from "./MapDraft";
import Rooms from "./Rooms";
import { Walls } from "./Walls";
import { createMapDocument, type MapDocumentState } from "./MapDocument";

export default function Map({ mapData, draft, mapName: mapNameProp, editable, onDraftChange }: {
    mapData?: MapData;
    draft?: MapDraft;
    mapName?: string;
    editable?: boolean;
    onDraftChange?: (draft: MapDraft) => void;
}) {
    const [controller] = useState(createMapController);
    const [geometry] = useState<MapGeometry>(() => draft?.geometry ?? mapData ?? { rooms: [], nodes: [], edges: [] });
    const [document] = useState(() => createMapDocument({ geometry }));
    const mapName = mapNameProp ?? draft?.mapName ?? mapData?.mapName ?? 'Untitled';
    const savedMapName = draft?.mapName ?? mapData?.mapName;
    const remainsSaved = (draft?.isSaved ?? Boolean(mapData?.mapId)) &&
        (savedMapName === undefined || mapName === savedMapName);
    const [controllerState, setControllerState] = useState(controller.getSnapshot());
    const [wallState, setWallState] = useState(document.wallState);
    const [roomState, setRoomState] = useState(document.roomState);
    const [menuExpanded, setMenuExpanded] = useState(true);

    useEffect(() => controller.onStateChanged(setControllerState), [controller]);
    useEffect(() => document.onWallStateChange(setWallState), [document]);
    useEffect(() => document.onRoomStateChange(setRoomState), [document]);
    useEffect(() => {
        const mapId = draft?.mapId ?? mapData?.mapId ?? null;
        const tasks = draft?.tasks ?? mapData?.tasks ?? [];
        const persistDraft = (state: MapDocumentState, isSaved: boolean) => {
            const draftGeometry: MapGeometry = {
                rooms: state.roomState,
                nodes: state.wallState.nodes,
                edges: state.wallState.edges,
            };
            const updatedDraft: MapDraft = {
                version: 1,
                mapId,
                isSaved,
                mapName,
                updatedAt: new Date().toISOString(),
                geometry: draftGeometry,
                tasks,
            };
            saveMapDraft(updatedDraft);
            return updatedDraft;
        };

        let previousEdges = document.wallState.edges;
        let previousNodes = document.wallState.nodes;
        let previousRooms = document.roomState;
        persistDraft({ wallState: document.wallState, roomState: document.roomState }, remainsSaved);
        return document.onMapUpdate((state) => {
            const geometryChanged = state.wallState.edges !== previousEdges ||
                state.wallState.nodes !== previousNodes ||
                state.roomState !== previousRooms;
            previousEdges = state.wallState.edges;
            previousNodes = state.wallState.nodes;
            previousRooms = state.roomState;
            const updatedDraft = persistDraft(state, remainsSaved && !geometryChanged);
            onDraftChange?.(updatedDraft);
        });
    }, [document, draft, mapData, mapName, remainsSaved, onDraftChange]);

    const selection = controllerState.selection;
    const selectedWall = selection?.type === 'door'
        ? wallState.edges.find((wall) => wall.id === selection.wallId)
        : selection?.type === 'wall'
            ? wallState.edges.find((wall) => wall.id === selection.wallId)
            : undefined;
    const selectedDoor = selectedWall?.doors.find((door) => door.id === (selection?.type === 'door' ? selection.doorId : null));
    const selectedRoom = selection?.type === 'room'
        ? roomState.find((room) => room.id === selection.roomId)
        : undefined;

    const updateDoor = (update: (door: Door) => Door) => {
        if (selection?.type !== 'door') return;
        const currentWallState = wallState;
        const wallIndex = currentWallState.edges.findIndex((wall) => wall.id === selection.wallId);
        const wall = currentWallState.edges[wallIndex];
        if (!wall) return;
        const newEdges = [...currentWallState.edges];
        newEdges[wallIndex] = {
            ...wall,
            doors: wall.doors.map((door) => door.id === selection.doorId ? update(door) : door),
        };
        document.updateWallState({ ...currentWallState, edges: newEdges });
    };

    const updateSelectedWall = (update: (wall: MapWall) => MapWall) => {
        if (selection?.type !== 'wall') return;
        const wallIndex = wallState.edges.findIndex((wall) => wall.id === selection.wallId);
        const wall = wallState.edges[wallIndex];
        if (!wall) return;
        const newEdges = [...wallState.edges];
        newEdges[wallIndex] = update(wall);
        document.updateWallState({ ...wallState, edges: newEdges });
    };

    const removeSelectedDoor = () => {
        if (selection?.type !== 'door') return;
        const currentWallState = wallState;
        const newEdges = currentWallState.edges.map((wall) => wall.id === selection.wallId
            ? { ...wall, doors: wall.doors.filter((door) => door.id !== selection.doorId) }
            : wall
        );
        document.updateWallState({ ...currentWallState, edges: newEdges });
        controller.setSelection(null);
    };

    const changeEditMode = (mode: 'walls' | 'doors' | 'rooms' | 'tasks') => {
        if (controllerState.editMode === mode) return;
        document.accept();
        controller.setEditMode(mode);
    };

    const acceptCurrentEdit = () => {
        document.accept();
        controller.setSelection(null);
    };

    const deleteCurrentSelection = () => {
        if (controllerState.editMode === 'doors') {
            removeSelectedDoor();
            return;
        }
        document.delete();
        controller.setSelection(null);
    };

    return (
        <div className="relative h-full w-full min-h-0 min-w-0 overflow-hidden border-2 border-gray-700">
            <div className="pointer-events-none absolute left-2 top-2 z-20">
                <section className="pointer-events-auto w-68 max-w-[calc(100vw-1rem)] border border-white/20 bg-black/90 text-xs text-white shadow-lg">
                    <div className="flex h-7 items-center justify-between border-b border-white/15 p-4">
                        <div className="flex gap-1">
                            <button
                                type="button"
                                aria-label="Undo"
                                title="Undo"
                                className="cursor-pointer border border-white/20 p-1 text-white/80 hover:bg-white/10"
                                onClick={() => document.undo()}
                            >
                                <MdUndo size={16} />
                            </button>
                            <button
                                type="button"
                                aria-label="Redo"
                                title="Redo"
                                className="cursor-pointer border border-white/20 p-1 text-white/80 hover:bg-white/10"
                                onClick={() => document.redo()}
                            >
                                <MdRedo size={16} />
                            </button>
                        </div>
                        <div className="flex gap-1">
                            <button
                                type="button"
                                aria-label="Accept current edit"
                                title="Accept"
                                className="cursor-pointer border border-emerald-300/40 p-1 text-emerald-100 hover:bg-emerald-950"
                                onClick={acceptCurrentEdit}
                            >
                                <MdCheckCircle size={16} />
                            </button>
                            <button
                                type="button"
                                aria-label={controllerState.editMode === 'doors' ? 'Remove selected door' : 'Delete selected wall or point'}
                                title={controllerState.editMode === 'doors' ? 'Remove door' : 'Delete'}
                                disabled={controllerState.editMode === 'doors' && !selectedDoor}
                                className="cursor-pointer border border-red-300/40 p-1 text-red-100 hover:bg-red-950 disabled:cursor-not-allowed disabled:opacity-40"
                                onClick={deleteCurrentSelection}
                            >
                                <MdCancel size={16} />
                            </button>
                        </div>
                    </div>
                    <div role="tablist" aria-label="Map editing mode" className="grid h-8 grid-cols-[minmax(0,1fr)_2.5rem] items-stretch border-b border-white/15">
                        <div className="flex min-w-0 overflow-x-auto">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={controllerState.editMode === 'walls'}
                                className={`shrink-0 cursor-pointer border-r border-white/15 px-3 ${controllerState.editMode === 'walls' ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10'}`}
                                onClick={() => changeEditMode('walls')}
                            >
                                Walls
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={controllerState.editMode === 'doors'}
                                className={`shrink-0 cursor-pointer border-r border-white/15 px-3 ${controllerState.editMode === 'doors' ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10'}`}
                                onClick={() => changeEditMode('doors')}
                            >
                                Doors
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={controllerState.editMode === 'rooms'}
                                className={`shrink-0 cursor-pointer border-r border-white/15 px-3 ${controllerState.editMode === 'rooms' ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10'}`}
                                onClick={() => changeEditMode('rooms')}
                            >
                                Rooms
                            </button>
                            <button
                                type="button"
                                role="tab"
                                className={`shrink-0 cursor-pointer border-r border-white/15 px-3 ${controllerState.editMode === 'tasks' ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10'}`}
                                onClick={() => changeEditMode('tasks')}
                            >
                                Tasks

                            </button>
                        </div>
                        <button
                            type="button"
                            aria-label={menuExpanded ? 'Collapse editing menu' : 'Expand editing menu'}
                            aria-expanded={menuExpanded}
                            className="flex cursor-pointer items-center justify-center text-white/80 hover:bg-white/10"
                            onClick={() => setMenuExpanded((expanded) => !expanded)}
                        >
                            {menuExpanded ? <MdExpandLess size={18} /> : <MdExpandMore size={18} />}
                        </button>
                    </div>
                    {menuExpanded && (
                        <div className="max-h-24 overflow-y-auto overscroll-contain">
                            <div className="flex min-h-max flex-col gap-2 p-2">
                                <div>
                                    {controllerState.editMode === 'walls' && selection?.type === 'wall' && selectedWall ? (
                                        <div className="flex flex-col gap-2">
                                            <label className="flex items-center justify-between gap-3">
                                                <span>Wall style</span>
                                                <select
                                                    value={selectedWall.style ?? 'solid'}
                                                    className="border border-white/25 bg-black px-1.5 py-1 text-xs text-white"
                                                    onChange={(event) => updateSelectedWall((wall) => ({ ...wall, style: event.target.value as WallStyle }))}
                                                >
                                                    <option value="solid">Solid</option>
                                                    <option value="temporary">Temporary</option>
                                                    <option value="invisible">Invisible</option>
                                                </select>
                                            </label>
                                            <label className="flex items-center justify-between gap-3">
                                                <span>Room boundary</span>
                                                <input
                                                    type="checkbox"
                                                    checked={selectedWall.createsRoomBoundary ?? true}
                                                    onChange={(event) => updateSelectedWall((wall) => ({ ...wall, createsRoomBoundary: event.target.checked }))}
                                                />
                                            </label>
                                        </div>
                                    ) : controllerState.editMode === 'walls' ? (
                                        <label className="flex items-center justify-between gap-3">
                                            <span>New wall style</span>
                                            <select
                                                value={controllerState.wallMode}
                                                className="border border-white/25 bg-black px-1.5 py-1 text-xs text-white"
                                                onChange={(event) => controller.setWallMode(event.target.value as WallStyle)}
                                            >
                                                <option value="solid">Solid</option>
                                                <option value="temporary">Temporary</option>
                                                <option value="invisible">Invisible</option>
                                            </select>
                                        </label>
                                    ) : controllerState.editMode === 'doors' && selectedDoor && selectedWall ? (
                                        <div className="flex flex-col gap-2">
                                            <label className="flex items-center justify-between gap-3">
                                                <span>Width</span>
                                                <input
                                                    key={`${selectedDoor.id}-${selectedDoor.width}`}
                                                    type="number"
                                                    min="0.25"
                                                    step="0.25"
                                                    defaultValue={selectedDoor.width}
                                                    className="w-20 border border-white/25 bg-black px-1.5 py-1 text-right text-xs text-white"
                                                    onBlur={(event) => {
                                                        const width = Number(event.currentTarget.value);
                                                        if (Number.isFinite(width) && width > 0 && width !== selectedDoor.width) {
                                                            updateDoor((door) => ({ ...door, width }));
                                                        }
                                                    }}
                                                />
                                            </label>
                                            <label className="flex items-center justify-between gap-3">
                                                <span>Swing</span>
                                                <select
                                                    value={selectedDoor.orientation}
                                                    className="border border-white/25 bg-black px-1.5 py-1 text-xs text-white"
                                                    onChange={(event) => updateDoor((door) => ({ ...door, orientation: event.target.value as Door['orientation'] }))}
                                                >
                                                    <option value="left">Left</option>
                                                    <option value="right">Right</option>
                                                </select>
                                            </label>
                                            <label className="flex items-center justify-between gap-3">
                                                <span>Side</span>
                                                <select
                                                    value={selectedDoor.offset >= 0 ? 'right' : 'left'}
                                                    className="border border-white/25 bg-black px-1.5 py-1 text-xs text-white"
                                                    onChange={(event) => updateDoor((door) => ({ ...door, offset: event.target.value === 'right' ? 1 : -1 }))}
                                                >
                                                    <option value="right">Right</option>
                                                    <option value="left">Left</option>
                                                </select>
                                            </label>
                                        </div>
                                    ) : controllerState.editMode === 'doors' ? (
                                        <div className="text-white/60">No door selected</div>
                                    ) : controllerState.editMode === 'rooms' ? (
                                        selectedRoom ? (
                                            <div>
                                                <label className="flex items-center justify-between gap-3">
                                                    <span>Room label</span>
                                                    <input
                                                        type="text"
                                                        aria-label="Room label"
                                                        value={selectedRoom.name}
                                                        maxLength={80}
                                                        className="w-36 border border-white/25 bg-black px-1.5 py-1 text-xs text-white"
                                                        onChange={(event) => document.updateRoomState(roomState.map((room) =>
                                                            room.id === selectedRoom.id ? { ...room, name: event.target.value } : room
                                                        ))}
                                                    />
                                                </label>
                                                <label className="flex items-center justify-between gap-3">
                                                    <span>Room type</span>
                                                    <select
                                                        aria-label="Room type"
                                                        value={selectedRoom.type ?? 'open'}
                                                        className="w-36 border border-white/25 bg-black px-1.5 py-1 text-xs text-white"
                                                        onChange={(event) => document.updateRoomState(roomState.map((room) =>
                                                            room.id === selectedRoom.id ? { ...room, type: event.target.value as RoomType } : room
                                                        ))}
                                                    >
                                                        <option value="open">Open</option>
                                                        <option value="closed">Closed</option>
                                                        <option value="impostors">Impostors</option>
                                                    </select>
                                                </label>
                                            </div>
                                        ) : (
                                            <div className="text-white/60">No room selected</div>
                                        )
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    )}
                </section>
            </div>
            <MapCanvas
                className="w-full h-full"
                mapController={controller}
            >
                <Rooms mapController={controller} mapDocument={document} />
                <Walls mapController={controller} mapDocument={document} />
            </MapCanvas>
        </div>
    );
}