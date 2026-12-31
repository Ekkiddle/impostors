// track the map state. Like walls, rooms, etc.
// track the map state. Like walls, rooms, etc.
import type { MapGeometry, MapNodes, MapWall } from '../../types/map';

export enum SelectionEnum {
    Accept = "ACCEPT",
    Delete = "DELETE"
}

export interface WallState {
    rooms: MapGeometry['rooms'];
    nodes: MapNodes[];
    edges: MapWall[];
    lastNodeId: string | null;
}

export interface MapDocumentState {
    wallState: WallState;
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
    onWallStateChange: (callback: (wallState: WallState) => void) => () => void;
    onSelectionEvent: (callback: (event: SelectionEnum) => void) => () => void;
    onMapUpdate: (callback: (state: MapDocumentState) => void) => () => void;
}

export const createMapDocument = (props: MapDocumentProps): MapDocument => {
    let state: MapDocumentState = {
        wallState: {
            ...props.geometry,
            lastNodeId: null,
        }
    };

    let undoStack: MapDocumentState[] = [];
    let redoStack: MapDocumentState[] = [];

    const wallStateSubscribers: ((wallState: WallState) => void)[] = [];
    const selectionEventSubscribers: ((event: SelectionEnum) => void)[] = [];
    const mapUpdateSubscribers: ((state: MapDocumentState) => void)[] = [];

    const notifyWallStateChange = (wallState: WallState) => {
        [...wallStateSubscribers].forEach(callback => callback(wallState));
    };
    const notifySelectionEvent = (event: SelectionEnum) => {
        [...selectionEventSubscribers].forEach(callback => callback(event));
    };
    const notifyMapUpdate = (state: MapDocumentState) => {
        [...mapUpdateSubscribers].forEach(callback => callback(state));
    };
    const setWallState = (wallState: WallState) => {
        state = { wallState };
        notifyWallStateChange(wallState);
    };

    const document: MapDocument = {
        get wallState() {
            return state.wallState;
        },

        undo: () => {
            if (undoStack.length > 0) {
                redoStack.push(state);
                state = undoStack.pop()!;
                notifyWallStateChange(state.wallState);
            }
        },
        redo: () => {
            if (redoStack.length > 0) {
                undoStack.push(state);
                state = redoStack.pop()!;
                notifyWallStateChange(state.wallState);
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
                wallState.nodes !== state.wallState.nodes ||
                wallState.rooms !== state.wallState.rooms
            ) {
                undoStack.push(state);
                redoStack = [];
            }
            setWallState(wallState);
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