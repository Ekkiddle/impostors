'use client';

// Probably going to make a map component... One that has
// an option to be able to edit, and view.
// This page will utilize the editable map component.

// Will need to keep the edits up to date. Maybe store locally and
// have a save to cloud button so that refreshes won't mess
// things up.

import SpaceBackground from "@/app/components/SpaceBackground";
import Map from "@/app/components/map/Map";
import Link from "next/link";

export default function MapCreator() {
    return (
        <div className="relative h-dvh w-full overflow-hidden p-4 sm:p-5 font-orbitron">
            <SpaceBackground className='-z-10' />
            {/** Create a nice UI for editing. Top will be exit, select map, save */}
            {/** Middle will be the map editor component (save locally before cloud)*/}
            <Map mapData={undefined} />
        </div>
    );
}