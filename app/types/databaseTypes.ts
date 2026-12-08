
export interface Player {
    id: string;
    game_id: string;
    name: string;
    color: string;
    connected: boolean;
    alive: boolean;
    role: 'pending' | 'impostor' | 'crewmate';
    player_vote: string | null;
    tasks: string[];
    created_at: string;
}

export interface Game {
    id: string;
    code: string;
    host_id: string | null;
    status: 'waiting' | 'started' | 'ended';
    map_id: string | null;
    num_impostors: number | null;
    created_at: string;
}

export interface MapTask {
    task_id: string;
    map_location: MapLocation | null;
    task_type: string;
    sub_task_type: string | null;
}

export interface MapLocation {
    x: number;
    y: number;
    room_id?: string;
}

export interface PlayerTask {
    id: string;
    player_id: string;
    task_id: string;
    ready: boolean;
    completed: boolean;
    time_started: string | null; // time stamp
}

export interface PlayerMapTask {
    id: string;
    player_id: string;
    task_id: string;
    ready: boolean;
    completed: boolean;
    time_started: string | null; // time stamp
    map_location: MapLocation | null;
    task_type: string;
    sub_task_type: string | null;
}

export interface GameResult {
    gameId: string;
    gameCode: string;
    playerId: string;
}
