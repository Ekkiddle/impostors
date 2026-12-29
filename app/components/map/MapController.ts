import type { MapPoint } from '../../types/map';

export interface MapState {
    scale: number;
    offset: { x: number; y: number };
    rotation: number;
    handlingMove: boolean; // who is currently handling the move event
}

export interface MapController extends MapState {
    setScale: (scale: number) => void;
    setOffset: (offset: { x: number; y: number }) => void;
    setRotation: (rotation: number) => void;
    setHandlingMove: (handlingMove: boolean) => void;
    handlePointerDown: (event: React.PointerEvent) => void;
    handlePointerMove: (point: MapPoint, pointerId: number) => void;
    handlePointerUp: (point: MapPoint | null, rawPoint?: MapPoint) => void;
    onStateChanged: (callback: (state: MapState) => void) => void;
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
        setHandlingMove: (handlingMove: boolean) => {
            state = { ...state, handlingMove };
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
            notifyWallMove(point, pointerId);
        },
        handlePointerUp: (point, rawPoint) => {
            // pass the touch to the person who is using it at the moment
            if (point) notifyWallTouch(point, rawPoint);
        },
        onStateChanged: (callback) => {
            stateSubscribers.push(callback);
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