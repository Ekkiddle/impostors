import type { MapTask } from "../../types/databaseTypes";
import { parseMapGeometry, type MapGeometry } from "../../types/map";

export interface MapDraft {
    version: 1;
    mapId: string | null;
    isSaved: boolean;
    updatedAt: string;
    geometry: MapGeometry;
    tasks: MapTask[];
    mapName?: string;
}

const storageKey = "map-draft:active";
const draftStoragePrefix = "map-draft:";

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function parseMapDraft(value: unknown): MapDraft | null {
    if (!isRecord(value) || !isRecord(value.geometry)) return null;
    if (value.version !== 1 || (value.mapId !== null && typeof value.mapId !== "string")) return null;
    if (typeof value.updatedAt !== "string") return null;
    if (!Array.isArray(value.tasks) || (value.mapName !== undefined && typeof value.mapName !== "string")) return null;
    if (typeof value.isSaved !== "boolean") return null;
    let geometry: MapGeometry;
    try {
        geometry = parseMapGeometry(value.geometry, typeof value.mapId === "string" ? value.mapId : "draft");
    } catch {
        return null;
    }

    return {
        version: 1,
        mapId: value.mapId,
        isSaved: value.isSaved,
        updatedAt: value.updatedAt,
        geometry,
        tasks: value.tasks as MapTask[],
        ...(typeof value.mapName === "string" ? { mapName: value.mapName } : {}),
    };
}

export function getMapDraft(mapId?: string | null): MapDraft | null {
    const draft = getMapDrafts()[0] ?? null;
    return draft && (mapId === undefined || draft.mapId === mapId) ? draft : null;
}

export function getMapDrafts(): MapDraft[] {
    if (typeof window === "undefined") return [];

    try {
        const storedDraft = window.localStorage.getItem(storageKey);
        removeOldDraftKeys();
        if (!storedDraft) return [];
        const draft = parseMapDraft(JSON.parse(storedDraft) as unknown);
        return draft ? [draft] : [];
    } catch {
        return [];
    }
}

export function saveMapDraft(draft: MapDraft): void {
    if (typeof window === "undefined") return;

    try {
        window.localStorage.setItem(storageKey, JSON.stringify(draft));
        removeOldDraftKeys();
    } catch (error) {
        console.error("Could not save the map draft to session storage.", error);
    }
}

function removeOldDraftKeys(): void {
    try {
        for (const storage of [window.sessionStorage, window.localStorage]) {
            for (let index = storage.length - 1; index >= 0; index -= 1) {
                const key = storage.key(index);
                if (!key || key === storageKey) continue;
                if (key.startsWith(draftStoragePrefix)) storage.removeItem(key);
            }
        }
    } catch (error) {
        console.error("Could not remove old map draft entries from storage.", error);
    }
}

export function getUnsavedMapDraft(): MapDraft | null {
    return getMapDrafts().find((draft) => !draft.isSaved) ?? null;
}

export function getUnsavedMapDrafts(): MapDraft[] {
    return getMapDrafts().filter((draft) => !draft.isSaved);
}

export function clearMapDraft(mapId: string | null = null): void {
    if (typeof window === "undefined") return;

    try {
        const storedActiveDraft = window.localStorage.getItem(storageKey);
        const activeDraft = storedActiveDraft
            ? parseMapDraft(JSON.parse(storedActiveDraft) as unknown)
            : null;
        if (activeDraft && (mapId === null || activeDraft.mapId === mapId)) {
            window.localStorage.removeItem(storageKey);
        }
        removeOldDraftKeys();
    } catch (error) {
        console.error("Could not clear the map draft from session storage.", error);
    }
}