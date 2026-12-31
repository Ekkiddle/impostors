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
const legacyStoragePrefix = "map-draft:";

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function parseMapDraft(value: unknown): MapDraft | null {
    if (!isRecord(value) || !isRecord(value.geometry)) return null;
    if (value.version !== 1 || (value.mapId !== null && typeof value.mapId !== "string")) return null;
    if (typeof value.updatedAt !== "string") return null;
    if (!Array.isArray(value.tasks) || (value.mapName !== undefined && typeof value.mapName !== "string")) return null;
    if (value.isSaved !== undefined && typeof value.isSaved !== "boolean") return null;
    let geometry: MapGeometry;
    try {
        geometry = parseMapGeometry(value.geometry, typeof value.mapId === "string" ? value.mapId : "draft");
    } catch {
        return null;
    }

    return {
        version: 1,
        mapId: value.mapId,
        isSaved: value.isSaved ?? value.mapId !== null,
        updatedAt: value.updatedAt,
        geometry,
        tasks: value.tasks as MapTask[],
        ...(typeof value.mapName === "string" ? { mapName: value.mapName } : {}),
    };
}

function readLegacyDrafts(): MapDraft[] {
    if (typeof window === "undefined") return [];
    const drafts = new Map<string, MapDraft>();
    for (const storage of [window.sessionStorage, window.localStorage]) {
        try {
            for (let index = 0; index < storage.length; index += 1) {
                const key = storage.key(index);
                if (!key?.startsWith(legacyStoragePrefix) || key === storageKey) continue;
                const value = storage.getItem(key);
                if (!value) continue;
                try {
                    const draft = parseMapDraft(JSON.parse(value) as unknown);
                    if (draft) drafts.set(draft.mapId ?? "new", draft);
                } catch {
                    continue;
                }
            }
        } catch {
            continue;
        }
    }
    return [...drafts.values()];
}

export function getMapDraft(mapId?: string | null): MapDraft | null {
    if (typeof window === "undefined") return null;

    let activeDraft: MapDraft | null = null;
    try {
        const storedDraft = window.localStorage.getItem(storageKey);
        if (storedDraft) activeDraft = parseMapDraft(JSON.parse(storedDraft) as unknown);
    } catch {
        // Fall back to migrating a legacy draft below.
    }

    if (activeDraft) {
        return mapId === undefined || activeDraft.mapId === mapId ? activeDraft : null;
    }

    const legacyDrafts = readLegacyDrafts();
    const matchingDrafts = mapId === undefined
        ? legacyDrafts
        : legacyDrafts.filter((draft) => draft.mapId === mapId);
    const legacyDraft = matchingDrafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
    if (legacyDraft) saveMapDraft(legacyDraft);
    return legacyDraft;
}

export function saveMapDraft(draft: MapDraft): void {
    if (typeof window === "undefined") return;

    try {
        window.localStorage.setItem(storageKey, JSON.stringify(draft));
        for (const storage of [window.sessionStorage, window.localStorage]) {
            for (let index = storage.length - 1; index >= 0; index -= 1) {
                const key = storage.key(index);
                if (key?.startsWith(legacyStoragePrefix) && key !== storageKey) storage.removeItem(key);
            }
        }
    } catch (error) {
        console.error("Could not save the map draft to session storage.", error);
    }
}

export function getUnsavedMapDraft(): MapDraft | null {
    const draft = getMapDraft();
    return draft && !draft.isSaved ? draft : null;
}

export function clearMapDraft(mapId: string | null = null): void {
    if (typeof window === "undefined") return;

    try {
        const activeDraft = getMapDraft();
        if (mapId !== null && activeDraft && activeDraft.mapId !== mapId) return;
        window.localStorage.removeItem(storageKey);
        for (const storage of [window.sessionStorage, window.localStorage]) {
            for (let index = storage.length - 1; index >= 0; index -= 1) {
                const key = storage.key(index);
                if (key?.startsWith(legacyStoragePrefix) && key !== storageKey) storage.removeItem(key);
            }
        }
    } catch (error) {
        console.error("Could not clear the map draft from session storage.", error);
    }
}