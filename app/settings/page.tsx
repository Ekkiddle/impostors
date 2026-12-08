// Create a page for selecting map, option to create new maps,
// customize tasks on the map, other map settings,
// also, download relevant QR codes for a configurable number of players

import Link from "next/link";
import SpaceBackground from "../components/SpaceBackground";

export default function MapSettings() {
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
                <Link
                    href="/settings/mapCreator"
                    aria-label="Create a new map"
                    className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
                >
                    Create New Map
                </Link>
                <button
                    aria-label="Customize existing map"
                    className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
                >
                    Customize Existing Map
                </button>
                <button
                    aria-label="Download QR codes"
                    className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
                >
                    Download QR Codes
                </button>
            </div>
        </div>
    );
}