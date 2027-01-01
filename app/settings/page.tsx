'use client';

// Create a page for selecting map, option to create new maps,
// customize tasks on the map, other map settings,
// also, download relevant QR codes for a configurable number of players

import Link from "next/link";
import SpaceBackground from "../components/SpaceBackground";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { clearMapDraft, getUnsavedMapDraft, getUnsavedMapDrafts, type MapDraft } from "../components/map/MapDraft";
import SupabaseManager, { type MapSummary } from "../game/supabaseManager";

export default function MapSettings() {
    const router = useRouter();
    const [unsavedDraft, setUnsavedDraft] = useState<MapDraft | null>(null);
    const [unsavedDrafts, setUnsavedDrafts] = useState<MapDraft[]>([]);
    const [createPromptOpen, setCreatePromptOpen] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [maps, setMaps] = useState<MapSummary[]>([]);
    const [mapsLoading, setMapsLoading] = useState(false);
    const [mapsError, setMapsError] = useState<string | null>(null);

    const createNewMap = () => {
        const pendingDraft = getUnsavedMapDraft();
        if (pendingDraft) {
            setUnsavedDraft(pendingDraft);
            setCreatePromptOpen(true);
            return;
        }
        router.push('/settings/mapCreator?mode=new');
    };

    const openMapPicker = async () => {
        const drafts = getUnsavedMapDrafts();
        setUnsavedDraft(drafts[0] ?? null);
        setUnsavedDrafts(drafts);
        setPickerOpen(true);
        setMapsLoading(true);
        setMapsError(null);
        try {
            const manager = new SupabaseManager();
            setMaps(await manager.getMaps());
        } catch (error) {
            setMapsError(error instanceof Error ? error.message : 'Could not load maps.');
        } finally {
            setMapsLoading(false);
        }
    };

    const resumeDraft = (draft: MapDraft | null = unsavedDraft) => {
        if (!draft) return;
        const draftId = draft.mapId ?? 'new';
        router.push(`/settings/mapCreator?resumeDraft=${encodeURIComponent(draftId)}`);
    };

    const discardDraftAndCreate = () => {
        if (unsavedDraft) clearMapDraft(unsavedDraft.mapId);
        setCreatePromptOpen(false);
        router.push('/settings/mapCreator?mode=new');
    };

    return (
        <div className={`relative w-screen h-screen overflow-hidden font-orbitron`}>
            <SpaceBackground className='-z-10' />
            <Link
                href="/"
                className="fixed left-3 top-3 z-50 min-w-[4.5rem] rounded-lg border-2 border-slate-400 bg-slate-700 px-3 py-2 text-center text-sm font-medium text-white transition hover:bg-slate-600"
            >
                Back
            </Link>
            <div className="p-10 flex flex-col gap-4 w-full h-full justify-center items-center align-center">
                <h1 className="text-white text-5xl">Map Settings</h1>
                <button
                    type="button"
                    aria-label="Create a new map"
                    className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
                    onClick={createNewMap}
                >
                    Create New Map
                </button>
                <button
                    type="button"
                    aria-label="Customize existing map"
                    className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
                    onClick={() => void openMapPicker()}
                >
                    Customize Existing Map
                </button>
                <button
                    type="button"
                    aria-label="Download QR codes"
                    className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
                >
                    Download QR Codes
                </button>
            </div>
            {createPromptOpen && unsavedDraft && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
                    <section role="dialog" aria-modal="true" aria-labelledby="unsaved-create-title" className="w-full max-w-md border-2 border-slate-400 bg-slate-950 p-6 text-white shadow-xl">
                        <h2 id="unsaved-create-title" className="text-xl font-semibold">Unsaved draft found</h2>
                        <p className="mt-3 text-sm text-white/80">
                            “{unsavedDraft.mapName || 'Untitled'}” has changes that are not saved to the database.
                        </p>
                        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
                            <button type="button" className="border border-slate-400 px-3 py-2 hover:bg-white/10" onClick={() => setCreatePromptOpen(false)}>
                                Cancel
                            </button>
                            <button type="button" className="border border-emerald-400 bg-emerald-950 px-3 py-2 hover:bg-emerald-900" onClick={() => resumeDraft()}>
                                Resume draft
                            </button>
                            <button type="button" className="border border-red-300/60 bg-red-950 px-3 py-2 hover:bg-red-900" onClick={discardDraftAndCreate}>
                                Discard and create new
                            </button>
                        </div>
                    </section>
                </div>
            )}
            {pickerOpen && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
                    <section role="dialog" aria-modal="true" aria-labelledby="map-picker-title" className="flex max-h-[80dvh] w-full max-w-xl flex-col border-2 border-slate-400 bg-slate-950 text-white shadow-xl">
                        <div className="flex shrink-0 items-center justify-between border-b border-white/15 p-4">
                            <h2 id="map-picker-title" className="text-lg font-semibold">Customize a map</h2>
                            <button type="button" aria-label="Close map list" className="border border-white/20 px-2 py-1 hover:bg-white/10" onClick={() => setPickerOpen(false)}>
                                Close
                            </button>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
                            {unsavedDrafts
                                .filter((draft) => !draft.mapId || !maps.some((map) => map.mapId === draft.mapId))
                                .map((draft) => (
                                    <button
                                        key={draft.mapId ?? 'new-draft'}
                                        type="button"
                                        className="mb-2 flex w-full items-center justify-between border border-amber-300/50 bg-amber-950/50 px-4 py-3 text-left hover:bg-amber-900/60"
                                        onClick={() => resumeDraft(draft)}
                                    >
                                        <span>{draft.mapName || 'Untitled'}-draft <span className="ml-2 text-xs text-amber-200">Unsaved draft</span></span>
                                        <span aria-hidden="true">›</span>
                                    </button>
                                ))}
                            {mapsLoading && <p className="p-4 text-center text-sm text-white/70">Loading maps...</p>}
                            {mapsError && <p role="alert" className="p-4 text-sm text-red-300">{mapsError}</p>}
                            {!mapsLoading && !mapsError && maps.length === 0 && <p className="p-4 text-sm text-white/60">No database maps found.</p>}
                            {!mapsLoading && !mapsError && maps.map((map) => {
                                const draft = unsavedDrafts.find((candidate) => candidate.mapId === map.mapId);
                                return (
                                    <div key={map.mapId} className="mb-2 grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            aria-label={`Open ${map.mapName} database version`}
                                            className="flex items-center justify-between border border-white/20 px-4 py-3 text-left hover:bg-white/10"
                                            onClick={() => router.push(`/settings/mapCreator?mapId=${encodeURIComponent(map.mapId)}`)}
                                        >
                                            <span>{map.mapName}</span>
                                            <span aria-hidden="true">›</span>
                                        </button>
                                        {draft ? (
                                            <button
                                                type="button"
                                                aria-label={`Open ${draft.mapName || map.mapName} draft`}
                                                className="flex items-center justify-between border border-amber-300/50 bg-amber-950/50 px-4 py-3 text-left hover:bg-amber-900/60"
                                                onClick={() => resumeDraft(draft)}
                                            >
                                                <span>{draft.mapName || map.mapName}-draft</span>
                                                <span aria-hidden="true">›</span>
                                            </button>
                                        ) : (
                                            <div aria-hidden="true" />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}