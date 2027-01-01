// track the map state. Like walls, rooms, etc.
// track the map state. Like walls, rooms, etc.
import type { MapGeometry, MapNodes, MapRoom, MapWall } from '../../types/map';

export enum SelectionEnum {
    Accept = "ACCEPT",
    Delete = "DELETE"
}

export interface WallState {
    nodes: MapNodes[];
    edges: MapWall[];
    lastNodeId: string | null;
}

export interface MapDocumentState {
    wallState: WallState;
    roomState: MapRoom[];
}

export interface MapDocumentProps {
    geometry: MapGeometry;
}

export interface MapDocument extends MapDocumentState {
    undo: () => void;
    redo: () => void;
    accept: () => void;
    delete: () => void;
    updateWallState: (wallState: WallState) => void;
    updateRoomState: (roomState: MapRoom[]) => void;
    syncRoomState: (roomState: MapRoom[]) => void;
    onWallStateChange: (callback: (wallState: WallState) => void) => () => void;
    onRoomStateChange: (callback: (roomState: MapRoom[]) => void) => () => void;
    onSelectionEvent: (callback: (event: SelectionEnum) => void) => () => void;
    onMapUpdate: (callback: (state: MapDocumentState) => void) => () => void;
}

export const createMapDocument = (props: MapDocumentProps): MapDocument => {
    let state: MapDocumentState = {
        wallState: {
            nodes: props.geometry.nodes,
            edges: props.geometry.edges,
            lastNodeId: null,
        },
        roomState: props.geometry.rooms,
    };

    let undoStack: MapDocumentState[] = [];
    let redoStack: MapDocumentState[] = [];

    const wallStateSubscribers: ((wallState: WallState) => void)[] = [];
    const roomStateSubscribers: ((roomState: MapRoom[]) => void)[] = [];
    const selectionEventSubscribers: ((event: SelectionEnum) => void)[] = [];
    const mapUpdateSubscribers: ((state: MapDocumentState) => void)[] = [];

    const notifyWallStateChange = (wallState: WallState) => {
        [...wallStateSubscribers].forEach(callback => callback(wallState));
    };
    const notifyRoomStateChange = (roomState: MapRoom[]) => {
        [...roomStateSubscribers].forEach(callback => callback(roomState));
    };
    const notifySelectionEvent = (event: SelectionEnum) => {
        [...selectionEventSubscribers].forEach(callback => callback(event));
    };
    const notifyMapUpdate = (state: MapDocumentState) => {
        [...mapUpdateSubscribers].forEach(callback => callback(state));
    };
    const notifyDocumentUpdate = () => {
        notifyMapUpdate(state);
    };
    const setWallState = (wallState: WallState) => {
        state = { ...state, wallState };
        notifyWallStateChange(wallState);
        notifyDocumentUpdate();
    };
    const setRoomState = (roomState: MapRoom[]) => {
        state = { ...state, roomState };
        notifyRoomStateChange(roomState);
        notifyDocumentUpdate();
    };

    const document: MapDocument = {
        get wallState() {
            return state.wallState;
        },
        get roomState() {
            return state.roomState;
        },

        undo: () => {
            if (undoStack.length > 0) {
                redoStack.push(state);
                state = undoStack.pop()!;
                notifyWallStateChange(state.wallState);
                notifyRoomStateChange(state.roomState);
                notifyDocumentUpdate();
            }
        },
        redo: () => {
            if (redoStack.length > 0) {
                undoStack.push(state);
                state = redoStack.pop()!;
                notifyWallStateChange(state.wallState);
                notifyRoomStateChange(state.roomState);
                notifyDocumentUpdate();
            }
        },
        accept: () => {
            notifySelectionEvent(SelectionEnum.Accept);
        },
        delete: () => {
            notifySelectionEvent(SelectionEnum.Delete);
        },
        updateWallState: (wallState: WallState) => {
            if (
                wallState.edges !== state.wallState.edges ||
                wallState.nodes !== state.wallState.nodes
            ) {
                undoStack.push(state);
                redoStack = [];
            }
            setWallState(wallState);
        },
        updateRoomState: (roomState) => {
            if (roomState !== state.roomState) {
                undoStack.push(state);
                redoStack = [];
            }
            setRoomState(roomState);
        },
        syncRoomState: (roomState) => {
            if (roomState !== state.roomState) setRoomState(roomState);
        },
        onWallStateChange: (callback: (wallState: WallState) => void) => {
            wallStateSubscribers.push(callback);
            return () => {
                const subscriberIndex = wallStateSubscribers.indexOf(callback);
                if (subscriberIndex !== -1) {
                    wallStateSubscribers.splice(subscriberIndex, 1);
                }
            };
        },
        onRoomStateChange: (callback: (roomState: MapRoom[]) => void) => {
            roomStateSubscribers.push(callback);
            return () => {
                const subscriberIndex = roomStateSubscribers.indexOf(callback);
                if (subscriberIndex !== -1) {
                    roomStateSubscribers.splice(subscriberIndex, 1);
                }
            };
        },
        onSelectionEvent: (callback: (event: SelectionEnum) => void) => {
            selectionEventSubscribers.push(callback);
            return () => {
                const subscriberIndex = selectionEventSubscribers.indexOf(callback);
                if (subscriberIndex !== -1) {
                    selectionEventSubscribers.splice(subscriberIndex, 1);
                }
            };
        },
        onMapUpdate: (callback: (state: MapDocumentState) => void) => {
            mapUpdateSubscribers.push(callback);
            return () => {
                const subscriberIndex = mapUpdateSubscribers.indexOf(callback);
                if (subscriberIndex !== -1) {
                    mapUpdateSubscribers.splice(subscriberIndex, 1);
                }
            };
        }
    };
    return document;
};