'use client'

import { useRouter } from 'next/navigation';

import SpaceBackground from './components/SpaceBackground';
import Link from 'next/link';

export default function Home() {
  const router = useRouter();

  return (
    <div className={`relative w-screen h-screen overflow-hidden font-orbitron`}>
      <SpaceBackground className='-z-10' />
      <div className="p-10 flex flex-col gap-4 w-full h-full justify-center items-center align-center">
        <h1 className="text-white text-5xl">Impostors</h1>

        <Link
          aria-label="Host a new game"
          className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
          href="/host"
        >
          Host Game
        </Link>

        <Link
          href="/client"
          aria-label="Join an existing game"
          className="bg-black border-2 border-stone-400 text-white px-4 py-2 rounded-lg w-full max-w-64 hover:bg-stone-950 hover:border-white"
        >
          Join Game
        </Link>
      </div>
      <div className="absolute top-0 left-0 m-2 flex flex-row gap-2">
        <Link
          href="/client/tasks"
          aria-label="Join an existing game"
          className="bg-black border-2 border-stone-400 text-xs text-white px-4 py-2 rounded-lg hover:bg-stone-950 hover:border-white"
          onClick={() => router.push('/client/tasks')}
        >
          Practice Tasks
        </Link>
        <Link
          href="/settings"
          aria-label="Map Settings"
          className="bg-black border-2 border-stone-400 text-xs text-white px-4 py-2 rounded-lg hover:bg-stone-950 hover:border-white"
        >
          Map Settings
        </Link>
      </div>
    </div>
  );
}
