/**
 * Typed wrappers over MSMP JSON-RPC methods, grouped by namespace. Each wrapper
 * builds the positional `params` array and delegates to {@link Caller}.
 *
 * NOTE: JSON-RPC param shapes follow the documented spec; where the wiki does
 * not pin an exact positional layout, the shape chosen here is the reasonable
 * default and can be confirmed against a live server via `rpc.discover`. The
 * raw {@link MinecraftManagementClient.call} escape hatch is always available.
 */
import type {
  Difficulty,
  GameMode,
  IncomingIpBan,
  IncomingOperator,
  IncomingUserBan,
  IpBan,
  Message,
  Operator,
  Player,
  ServerState,
  SystemMessage,
  TypedGameRule,
  UntypedGameRule,
  UserBan,
} from "./types/protocol.js";

export type Caller = <T = unknown>(
  method: string,
  params?: unknown[],
) => Promise<T>;

export interface PlayersMethods {
  /** List currently connected players. */
  list(): Promise<Player[]>;
  /** Kick players with an optional disconnect message. */
  kick(players: Player[], message?: Message): Promise<void>;
}

export interface AllowlistMethods {
  get(): Promise<Player[]>;
  set(players: Player[]): Promise<Player[]>;
  add(players: Player[]): Promise<Player[]>;
  remove(players: Player[]): Promise<Player[]>;
  clear(): Promise<void>;
}

export interface BansMethods {
  get(): Promise<UserBan[]>;
  set(bans: IncomingUserBan[]): Promise<UserBan[]>;
  add(bans: IncomingUserBan[]): Promise<UserBan[]>;
  remove(players: Player[]): Promise<UserBan[]>;
  clear(): Promise<void>;
}

export interface IpBansMethods {
  get(): Promise<IpBan[]>;
  set(bans: IncomingIpBan[]): Promise<IpBan[]>;
  add(bans: IncomingIpBan[]): Promise<IpBan[]>;
  remove(ips: string[]): Promise<IpBan[]>;
  clear(): Promise<void>;
}

export interface OperatorsMethods {
  get(): Promise<Operator[]>;
  set(operators: IncomingOperator[]): Promise<Operator[]>;
  add(operators: IncomingOperator[]): Promise<Operator[]>;
  remove(players: Player[]): Promise<Operator[]>;
  clear(): Promise<void>;
}

export interface ServerMethods {
  status(): Promise<ServerState>;
  /** Save the world; `flush` (default false) forces a synchronous disk flush. */
  save(flush?: boolean): Promise<void>;
  stop(): Promise<void>;
  /** Broadcast a system message; `options` can scope it or make it an overlay. */
  systemMessage(
    message: Message,
    options?: { overlay?: boolean; receivingPlayers?: Player[] },
  ): Promise<void>;
}

/** Known typed server settings and their value types (spec 3.x). */
export interface ServerSettingsShape {
  autosave: boolean;
  difficulty: Difficulty;
  enforce_allowlist: boolean;
  use_allowlist: boolean;
  max_players: number;
  pause_when_empty_seconds: number;
  player_idle_timeout: number;
  allow_flight: boolean;
  motd: string;
  spawn_protection_radius: number;
  force_game_mode: boolean;
  game_mode: GameMode;
  view_distance: number;
  simulation_distance: number;
  accept_transfers: boolean;
  status_heartbeat_interval: number;
  operator_user_permission_level: number;
  hide_online_players: boolean;
  status_replies: boolean;
  entity_broadcast_range: number;
}

export interface ServerSettingsMethods {
  /** Read a typed setting. */
  get<K extends keyof ServerSettingsShape>(
    key: K,
  ): Promise<ServerSettingsShape[K]>;
  /** Write a typed setting. */
  set<K extends keyof ServerSettingsShape>(
    key: K,
    value: ServerSettingsShape[K],
  ): Promise<void>;
  /** Read an arbitrary setting by raw name (for settings not in the typed map). */
  getRaw<T = unknown>(key: string): Promise<T>;
  /** Write an arbitrary setting by raw name. */
  setRaw(key: string, value: unknown): Promise<void>;
}

export interface GamerulesMethods {
  /** All game rules with their current typed values. */
  get(): Promise<TypedGameRule[]>;
  /** Update a single game rule (send `{ key, value }`; `type` is not sent). */
  update(rule: UntypedGameRule): Promise<TypedGameRule>;
}

export interface Methods {
  players: PlayersMethods;
  allowlist: AllowlistMethods;
  bans: BansMethods;
  ipBans: IpBansMethods;
  operators: OperatorsMethods;
  server: ServerMethods;
  serverSettings: ServerSettingsMethods;
  gamerules: GamerulesMethods;
}

export function createMethods(call: Caller): Methods {
  return {
    players: {
      list: () => call<Player[]>("minecraft:players"),
      kick: (players, message) =>
        call<void>("minecraft:players/kick", [
          players.map((player) =>
            message === undefined ? { player } : { player, message },
          ),
        ]),
    },
    allowlist: {
      get: () => call<Player[]>("minecraft:allowlist"),
      set: (players) => call<Player[]>("minecraft:allowlist/set", [players]),
      add: (players) => call<Player[]>("minecraft:allowlist/add", [players]),
      remove: (players) =>
        call<Player[]>("minecraft:allowlist/remove", [players]),
      clear: () => call<void>("minecraft:allowlist/clear"),
    },
    bans: {
      get: () => call<UserBan[]>("minecraft:bans"),
      set: (bans) => call<UserBan[]>("minecraft:bans/set", [bans]),
      add: (bans) => call<UserBan[]>("minecraft:bans/add", [bans]),
      remove: (players) => call<UserBan[]>("minecraft:bans/remove", [players]),
      clear: () => call<void>("minecraft:bans/clear"),
    },
    ipBans: {
      get: () => call<IpBan[]>("minecraft:ip_bans"),
      set: (bans) => call<IpBan[]>("minecraft:ip_bans/set", [bans]),
      add: (bans) => call<IpBan[]>("minecraft:ip_bans/add", [bans]),
      remove: (ips) => call<IpBan[]>("minecraft:ip_bans/remove", [ips]),
      clear: () => call<void>("minecraft:ip_bans/clear"),
    },
    operators: {
      get: () => call<Operator[]>("minecraft:operators"),
      set: (operators) =>
        call<Operator[]>("minecraft:operators/set", [operators]),
      add: (operators) =>
        call<Operator[]>("minecraft:operators/add", [operators]),
      remove: (players) =>
        call<Operator[]>("minecraft:operators/remove", [players]),
      clear: () => call<void>("minecraft:operators/clear"),
    },
    server: {
      status: () => call<ServerState>("minecraft:server/status"),
      save: (flush = false) => call<void>("minecraft:server/save", [flush]),
      stop: () => call<void>("minecraft:server/stop"),
      systemMessage: (message, options) => {
        // `overlay` is required by the server; default it to false (chat).
        const payload: SystemMessage = {
          message,
          overlay: options?.overlay ?? false,
          ...(options?.receivingPlayers
            ? { receivingPlayers: options.receivingPlayers }
            : {}),
        };
        return call<void>("minecraft:server/system_message", [payload]);
      },
    },
    serverSettings: {
      get: (key) => call(`minecraft:serversettings/${key}`),
      set: (key, value) =>
        call<void>(`minecraft:serversettings/${key}/set`, [value]),
      getRaw: (key) => call(`minecraft:serversettings/${key}`),
      setRaw: (key, value) =>
        call<void>(`minecraft:serversettings/${key}/set`, [value]),
    },
    gamerules: {
      get: () => call<TypedGameRule[]>("minecraft:gamerules"),
      update: (rule) =>
        call<TypedGameRule>("minecraft:gamerules/update", [rule]),
    },
  };
}
