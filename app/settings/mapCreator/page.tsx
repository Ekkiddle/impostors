'use client';

import SpaceBackground from "@/app/components/SpaceBackground";
import Map from "@/app/components/map/Map";
import { clearMapDraft, getMapDraft, saveMapDraft, type MapDraft } from "@/app/components/map/MapDraft";
import SupabaseManager from "@/app/game/supabaseManager";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

type CreatorMode = "checking" | "resume" | "new";

export default function MapCreator() {
    const [mode, setMode] = useState<CreatorMode>("checking");
    const [draft, setDraft] = useState<MapDraft | null>(null);
    const [mapName, setMapName] = useState("Untitled");
    const [savePromptOpen, setSavePromptOpen] = useState(false);
    const [promptName, setPromptName] = useState("Untitled");
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saveMessage, setSaveMessage] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        const initialize = async () => {
            const params = new URLSearchParams(window.location.search);
            const requestedMapId = params.get("mapId");
            const requestedDraftId = params.get("resumeDraft");
            const requestedNewMap = params.get('mode') === 'new';
            const cachedDraft = requestedDraftId
                ? getMapDraft(requestedDraftId === 'new' ? null : requestedDraftId)
                : requestedMapId
                    ? null
                    : (() => {
                        const activeDraft = getMapDraft();
                        return requestedNewMap && activeDraft?.isSaved ? null : activeDraft;
                    })();

            if (cachedDraft && (!requestedMapId || cachedDraft.mapId === requestedMapId)) {
                setDraft(cachedDraft);
                setMapName(cachedDraft.mapName ?? 'Untitled');
                setMode('resume');
                return;
            }

            if (requestedMapId) {
                try {
                    const map = await new SupabaseManager().loadMap(requestedMapId);
                    if (!active) return;
                    const loadedDraft: MapDraft = {
                        version: 1,
                        mapId: map.mapId,
                        isSaved: true,
                        mapName: map.mapName ?? 'Untitled',
                        updatedAt: new Date().toISOString(),
                        geometry: { rooms: map.rooms, nodes: map.nodes, edges: map.edges },
                        tasks: map.tasks,
                    };
                    setDraft(loadedDraft);
                    setMapName(loadedDraft.mapName ?? 'Untitled');
                    setMode('resume');
                } catch (error) {
                    if (!active) return;
                    setSaveError(error instanceof Error ? error.message : 'Could not load this map.');
                }
                return;
            }

            const newDraft = requestedDraftId || requestedNewMap ? null : getMapDraft();
            if (newDraft) {
                setDraft(newDraft);
                setMapName(newDraft.mapName ?? 'Untitled');
                setMode('resume');
            } else {
                setDraft(null);
                setMapName('Untitled');
                setMode('new');
            }
        };

        void initialize();
        return () => { active = false; };
    }, []);

    const saveMap = async (name: string) => {
        const normalizedName = name.trim();
        if (!normalizedName) {
            setSaveError("Enter a name for this map.");
            return;
        }

        const currentDraft = draft ?? getMapDraft(null) ?? {
            version: 1 as const,
            mapId: null,
            isSaved: false,
            mapName,
            updatedAt: new Date().toISOString(),
            geometry: { rooms: [], nodes: [], edges: [] },
            tasks: [],
        };

        setIsSaving(true);
        setSaveError(null);
        setSaveMessage(null);
        try {
            const supabaseManager = new SupabaseManager();
            const mapId = await supabaseManager.saveMap(
                currentDraft.mapId,
                normalizedName,
                currentDraft.geometry
            );
            const savedDraft: MapDraft = {
                ...currentDraft,
                mapId,
                isSaved: true,
                mapName: normalizedName,
                updatedAt: new Date().toISOString(),
            };

            if (currentDraft.mapId !== mapId) clearMapDraft(currentDraft.mapId);
            saveMapDraft(savedDraft);
            const url = new URL(window.location.href);
            url.searchParams.delete('mode');
            url.searchParams.delete('resumeDraft');
            url.searchParams.set('mapId', mapId);
            window.history.replaceState(null, '', url);
            setDraft(savedDraft);
            setMapName(normalizedName);
            setSavePromptOpen(false);
            setMode("resume");
            setSaveMessage("Saved to database");
            setTimeout(() => {
                setSaveMessage(null);
            }, 3000);
        } catch (error) {
            setSaveError(error instanceof Error ? error.message : "Could not save this map.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveClick = () => {
        setSaveError(null);
        setSaveMessage(null);
        const currentDraft = draft ?? getMapDraft(null);
        if (currentDraft?.mapId) {
            void saveMap(mapName);
            return;
        }
        setPromptName(mapName);
        setSavePromptOpen(true);
    };

    return (
        <div className="map-creator-layout relative flex h-dvh w-full flex-col gap-3 overflow-hidden p-4 sm:p-5 font-orbitron">
            <SpaceBackground className='-z-10' />
            <header className="map-creator-toolbar z-50 flex shrink-0 items-center gap-2">
                <Link
                    href="/settings"
                    className="map-creator-back min-w-[4.5rem] shrink-0 self-start rounded-lg border-2 border-slate-400 bg-slate-700 px-3 py-2 text-center text-sm font-medium text-white transition hover:bg-slate-600"
                >
                    Back
                </Link>
                <label className="min-w-0 flex-1">
                    <span className="sr-only">Map name</span>
                    <input
                        type="text"
                        aria-label="Map name"
                        value={mapName}
                        maxLength={80}
                        className="w-full min-w-0 border-2 border-slate-400 bg-slate-950/90 px-3 py-2 text-sm text-white outline-none focus:border-emerald-300"
                        onChange={(event) => {
                            setMapName(event.target.value);
                            setSaveMessage(null);
                        }}
                    />
                </label>
                <button
                    type="button"
                    className="shrink-0 border-2 border-emerald-400 bg-emerald-950 px-3 py-2 text-sm font-medium text-white transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60"
                    disabled={isSaving || mode === "checking"}
                    onClick={handleSaveClick}
                >
                    {isSaving ? "Saving..." : "Save"}
                </button>
            </header>
            <div className="map-creator-content min-h-0 min-w-0 flex-1">
                {saveError && <div role="alert" className="absolute bottom-3 left-1/2 z-50 -translate-x-1/2 border border-red-300/50 bg-red-950 px-3 py-2 text-sm text-red-100">{saveError}</div>}
                <AnimatePresence>
                    {saveMessage && (
                        <motion.div
                            key="save-message"
                            role="status"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.25, ease: "easeInOut" }}
                            className="absolute bottom-3 left-1/2 z-30 -translate-x-1/2 border border-emerald-300/50 bg-emerald-950 px-3 py-2 text-sm text-emerald-100"
                        >
                            {saveMessage}
                        </motion.div>
                    )}
                </AnimatePresence>
                {mode === "checking" && (
                    <div className="flex h-full items-center justify-center text-white">Checking for a saved draft...</div>
                )}
                {mode === "resume" && draft && <Map draft={draft} mapName={mapName} onDraftChange={setDraft} />}
                {mode === "new" && <Map mapName={mapName} onDraftChange={setDraft} />}
            </div>
            {savePromptOpen && (
                <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="map-save-title"
                        className="w-full max-w-sm border-2 border-slate-400 bg-slate-950 p-5 text-white shadow-xl"
                    >
                        <h2 id="map-save-title" className="text-lg font-semibold">Name this map</h2>
                        <label className="mt-4 block text-sm">
                            <span className="sr-only">Map name</span>
                            <input
                                type="text"
                                autoFocus
                                value={promptName}
                                maxLength={80}
                                className="w-full border border-slate-400 bg-black px-3 py-2 text-white outline-none focus:border-emerald-300"
                                onChange={(event) => setPromptName(event.target.value)}
                            />
                        </label>
                        {saveError && <p role="alert" className="mt-2 text-sm text-red-300">{saveError}</p>}
                        <div className="mt-5 flex justify-end gap-2">
                            <button
                                type="button"
                                className="border border-slate-400 px-3 py-2 hover:bg-white/10"
                                disabled={isSaving}
                                onClick={() => setSavePromptOpen(false)}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="border border-emerald-400 bg-emerald-950 px-3 py-2 hover:bg-emerald-900 disabled:opacity-60"
                                disabled={isSaving || !promptName.trim()}
                                onClick={() => void saveMap(promptName)}
                            >
                                {isSaving ? "Saving..." : "Save"}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}