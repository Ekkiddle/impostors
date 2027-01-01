import type { MapPoint, WallStyle } from '../../types/map';

export type MapEditMode = 'walls' | 'doors' | 'rooms' | 'tasks';

export interface DoorSelection {
    type: 'door';
    wallId: string;
    doorId: string;
}

export interface WallSelection {
    type: 'wall';
    wallId: string;
}

export interface RoomSelection {
    type: 'room';
    roomId: string;
}

export interface TaskSelection {
    type: 'task';
    taskId: string;
}

export type MapSelection = DoorSelection | WallSelection | RoomSelection | TaskSelection | null;

export interface MapState {
    scale: number;
    offset: { x: number; y: number };
    rotation: number;
    handlingMove: boolean; // who is currently handling the move event
    editMode: MapEditMode;
    wallMode: WallStyle;
    selection: MapSelection;
}

export interface MapController extends MapState {
    setScale: (scale: number) => void;
    setOffset: (offset: { x: number; y: number }) => void;
    setRotation: (rotation: number) => void;
    setHandlingMove: (handlingMove: boolean) => void;
    setEditMode: (mode: MapEditMode) => void;
    setWallMode: (mode: WallStyle) => void;
    setSelection: (selection: MapSelection) => void;
    handlePointerDown: (event: React.PointerEvent) => void;
    handlePointerMove: (point: MapPoint, pointerId: number) => void;
    handlePointerUp: (point: MapPoint | null, rawPoint?: MapPoint) => void;
    onStateChanged: (callback: (state: MapState) => void) => () => void;
    onWallTouch: (callback: (point: MapPoint, rawPoint?: MapPoint) => void) => () => void;
    onWallMove: (callback: (point: MapPoint, pointerId: number) => void) => () => void;
    getSnapshot: () => MapState;
}

export const createMapController = (): MapController => {
    let state: MapState = {
        scale: 1,
        offset: { x: 0, y: 0 },
        rotation: 0,
        handlingMove: false,
        editMode: 'walls',
        wallMode: 'solid',
        selection: null,
    };
    const stateSubscribers: ((state: MapState) => void)[] = [];
    const wallTouchSubscribers: ((point: MapPoint, rawPoint?: MapPoint) => void)[] = [];
    const wallMoveSubscribers: ((point: MapPoint, pointerId: number) => void)[] = [];


    const notifyStateChange = () => {
        stateSubscribers.forEach((callback) => callback(state));
    };
    const notifyWallTouch = (point: MapPoint, rawPoint?: MapPoint) => {
        wallTouchSubscribers.forEach((callback) => callback(point, rawPoint));
    };
    const notifyWallMove = (point: MapPoint, pointerId: number) => {
        wallMoveSubscribers.forEach((callback) => callback(point, pointerId));
    };

    const controller: MapController = {
        ...state,
        get handlingMove() {
            return state.handlingMove;
        },
        get wallMode() {
            return state.wallMode;
        },
        setHandlingMove: (handlingMove: boolean) => {
            state = { ...state, handlingMove };
            notifyStateChange();
        },
        setEditMode: (editMode) => {
            state = { ...state, editMode, selection: null };
            notifyStateChange();
        },
        setWallMode: (wallMode) => {
            state = { ...state, wallMode };
            notifyStateChange();
        },
        setSelection: (selection) => {
            state = { ...state, selection };
            notifyStateChange();
        },
        setScale: (scale) => {
            state = { ...state, scale };
            notifyStateChange();
        },
        setOffset: (offset) => {
            state = { ...state, offset };
            notifyStateChange();
        },
        setRotation: (rotation) => {
            state = { ...state, rotation };
            notifyStateChange();
        },
        handlePointerDown: (event) => {
            // do something -> decide who takes control of the touch if any
        },
        handlePointerMove: (point, pointerId) => {
            if (state.editMode === "walls") notifyWallMove(point, pointerId);
        },
        handlePointerUp: (point, rawPoint) => {
            // pass the touch to the person who is using it at the moment
            if (point && state.editMode === "walls") notifyWallTouch(point, rawPoint);
        },
        onStateChanged: (callback) => {
            stateSubscribers.push(callback);
            return () => {
                const subscriberIndex = stateSubscribers.indexOf(callback);
                if (subscriberIndex !== -1) {
                    stateSubscribers.splice(subscriberIndex, 1);
                }
            };
        },
        onWallTouch: (callback) => {
            wallTouchSubscribers.push(callback);
            return () => {
                const subscriberIndex = wallTouchSubscribers.indexOf(callback);
                if (subscriberIndex !== -1) {
                    wallTouchSubscribers.splice(subscriberIndex, 1);
                }
            };
        },
        onWallMove: (callback) => {
            wallMoveSubscribers.push(callback);
            return () => {
                const subscriberIndex = wallMoveSubscribers.indexOf(callback);
                if (subscriberIndex !== -1) {
                    wallMoveSubscribers.splice(subscriberIndex, 1);
                }
            };
        },
        getSnapshot: () => state,
    };
    return controller;
};