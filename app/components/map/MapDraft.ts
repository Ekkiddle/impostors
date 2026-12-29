import type { MapTask } from "../../types/databaseTypes";
import type { MapGeometry } from "../../types/map";

export interface MapDraft {
    version: 1;
    mapId: string | null;
    updatedAt: string;
    geometry: MapGeometry;
    tasks: MapTask[];
}

const storageKey = (mapId: string | null) => `map-draft:${mapId ?? "new"}`;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function isMapDraft(value: unknown): value is MapDraft {
    if (!isRecord(value) || !isRecord(value.geometry)) return false;

    return value.version === 1 &&
        (value.mapId === null || typeof value.mapId === "string") &&
        typeof value.updatedAt === "string" &&
        Array.isArray(value.geometry.rooms) &&
        Array.isArray(value.geometry.walls) &&
        Array.isArray(value.tasks);
}

export function getMapDraft(mapId: string | null = null): MapDraft | null {
    if (typeof window === "undefined") return null;

    try {
        const storedDraft = window.sessionStorage.getItem(storageKey(mapId));
        if (!storedDraft) return null;

        const parsed: unknown = JSON.parse(storedDraft);
        return isMapDraft(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export function saveMapDraft(draft: MapDraft): void {
    if (typeof window === "undefined") return;

    try {
        window.sessionStorage.setItem(storageKey(draft.mapId), JSON.stringify(draft));
    } catch (error) {
        console.error("Could not save the map draft to session storage.", error);
    }
}

export function clearMapDraft(mapId: string | null = null): void {
    if (typeof window === "undefined") return;

    try {
        window.sessionStorage.removeItem(storageKey(mapId));
    } catch (error) {
        console.error("Could not clear the map draft from session storage.", error);
    }
}