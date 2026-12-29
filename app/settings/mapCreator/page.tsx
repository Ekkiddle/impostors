'use client';

// Probably going to make a map component... One that has
// an option to be able to edit, and view.
// This page will utilize the editable map component.

// Will need to keep the edits up to date. Maybe store locally and
// have a save to cloud button so that refreshes won't mess
// things up.

import SpaceBackground from "@/app/components/SpaceBackground";
import Map from "@/app/components/map/Map";
import { clearMapDraft, getMapDraft, type MapDraft } from "@/app/components/map/MapDraft";
import Link from "next/link";
import { useEffect, useState } from "react";

type CreatorMode = "checking" | "choose-draft" | "resume" | "new";

export default function MapCreator() {
    const [mode, setMode] = useState<CreatorMode>("checking");
    const [draft, setDraft] = useState<MapDraft | null>(null);

    useEffect(() => {
        const storedDraft = getMapDraft();
        setDraft(storedDraft);
        setMode(storedDraft ? "choose-draft" : "new");
    }, []);

    const startNewMap = () => {
        clearMapDraft();
        setDraft(null);
        setMode("new");
    };

    return (
        <div className="map-creator-layout relative flex h-dvh w-full flex-col gap-3 overflow-hidden p-4 sm:p-5 font-orbitron">
            <SpaceBackground className='-z-10' />
            <Link
                href="/settings"
                className="map-creator-back z-50 min-w-[4.5rem] shrink-0 self-start rounded-lg border-2 border-slate-400 bg-slate-700 px-3 py-2 text-center text-sm font-medium text-white transition hover:bg-slate-600"
            >
                Back
            </Link>
            <div className="map-creator-content min-h-0 min-w-0 flex-1">
                {mode === "checking" && (
                    <div className="flex h-full items-center justify-center text-white">Checking for a saved draft...</div>
                )}
                {mode === "choose-draft" && (
                    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
                        <section
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="map-draft-title"
                            className="w-full max-w-md border-2 border-slate-400 bg-slate-950 p-6 text-white shadow-xl"
                        >
                            <h1 id="map-draft-title" className="text-xl font-semibold">Unsaved map draft found</h1>
                            <p className="mt-3 text-sm text-white/80">
                                This draft is stored only for this browser session and has not been saved to the database.
                            </p>
                            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
                                <button
                                    type="button"
                                    className="border border-slate-400 px-4 py-2 hover:bg-white/10"
                                    onClick={startNewMap}
                                >
                                    Discard Draft and Start New
                                </button>
                                <button
                                    type="button"
                                    className="border border-emerald-400 bg-emerald-950 px-4 py-2 hover:bg-emerald-900"
                                    onClick={() => setMode("resume")}
                                >
                                    Resume Draft
                                </button>
                            </div>
                        </section>
                    </div>
                )}
                {mode === "resume" && draft && <Map draft={draft} />}
                {mode === "new" && <Map />}
            </div>
        </div>
    );
}