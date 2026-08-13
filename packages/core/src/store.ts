/**
 * Framework-agnostic reactive cache of server state. Seeded from method reads
 * on connect and kept live by applying MSMP notifications. No Vue/React
 * dependency: subscribe for whole-state changes, or `on(slice, ...)` for a
 * single slice. The Nuxt layer mirrors this into Vue reactivity.
 */
import { Emitter } from "./emitter.js";
import type { NotificationEvent } from "./jsonrpc.js";
import type { ServerSettingsShape } from "./methods.js";
import type {
  IpBan,
  Operator,
  Player,
  ServerState,
  TypedGameRule,
  UserBan,
} from "./types/protocol.js";

export type ConnectionState = "disconnected" | "connecting" | "connected";

export interface ServerStoreState {
  connection: ConnectionState;
  status: ServerState | null;
  players: Player[];
  allowlist: Player[];
  bans: UserBan[];
  ipBans: IpBan[];
  operators: Operator[];
  serverSettings: Partial<ServerSettingsShape> & Record<string, unknown>;
  gamerules: TypedGameRule[];
}

type StoreEvents = {
  [K in keyof ServerStoreState]: ServerStoreState[K];
} & { change: Readonly<ServerStoreState> };

function samePlayer(a: Player, b: Player): boolean {
  if (a.id && b.id) return a.id === b.id;
  if (a.name && b.name) return a.name.toLowerCase() === b.name.toLowerCase();
  return false;
}

function upsertPlayer(list: Player[], player: Player): Player[] {
  const next = list.filter((p) => !samePlayer(p, player));
  next.push(player);
  return next;
}

function removePlayer(list: Player[], player: Player): Player[] {
  return list.filter((p) => !samePlayer(p, player));
}

export class ServerStore extends Emitter<StoreEvents> {
  #state: ServerStoreState = {
    connection: "disconnected",
    status: null,
    players: [],
    allowlist: [],
    bans: [],
    ipBans: [],
    operators: [],
    serverSettings: {},
    gamerules: [],
  };

  /** Current immutable snapshot. */
  get state(): Readonly<ServerStoreState> {
    return this.#state;
  }

  /** Subscribe to any state change. Returns an unsubscribe function. */
  subscribe(listener: (state: Readonly<ServerStoreState>) => void): () => void {
    return this.on("change", listener);
  }

  /** Replace a slice and notify listeners of that slice + the whole state. */
  set<K extends keyof ServerStoreState>(
    key: K,
    value: ServerStoreState[K],
  ): void {
    this.#state = { ...this.#state, [key]: value };
    this.emit(key, value as StoreEvents[K]);
    this.emit("change", this.#state);
  }

  /** Patch several slices at once (single `change` emission). */
  patch(partial: Partial<ServerStoreState>): void {
    this.#state = { ...this.#state, ...partial };
    for (const k of Object.keys(partial) as (keyof ServerStoreState)[]) {
      this.emit(k, this.#state[k] as never);
    }
    this.emit("change", this.#state);
  }

  /** Apply a decoded notification to the cache. */
  applyNotification(event: NotificationEvent): void {
    const { name, payload } = event;
    switch (name) {
      case "players/joined":
        this.set(
          "players",
          upsertPlayer(this.#state.players, payload as Player),
        );
        return;
      case "players/left":
        this.set(
          "players",
          removePlayer(this.#state.players, payload as Player),
        );
        return;
      case "allowlist/added":
        this.set(
          "allowlist",
          upsertPlayer(this.#state.allowlist, payload as Player),
        );
        return;
      case "allowlist/removed":
        this.set(
          "allowlist",
          removePlayer(this.#state.allowlist, payload as Player),
        );
        return;
      case "operators/added":
        this.set(
          "operators",
          upsertOperator(this.#state.operators, payload as Operator),
        );
        return;
      case "operators/removed":
        this.set(
          "operators",
          removeOperator(this.#state.operators, payload as Operator),
        );
        return;
      case "bans/added":
        this.set("bans", upsertBan(this.#state.bans, payload as UserBan));
        return;
      case "bans/removed":
        this.set("bans", removeBan(this.#state.bans, payload as UserBan));
        return;
      case "ip_bans/added":
        this.set("ipBans", upsertIpBan(this.#state.ipBans, payload as IpBan));
        return;
      case "ip_bans/removed":
        this.set("ipBans", removeIpBan(this.#state.ipBans, payload as IpBan));
        return;
      case "gamerules/updated":
        this.set(
          "gamerules",
          upsertGamerule(this.#state.gamerules, payload as TypedGameRule),
        );
        return;
      case "server/status": {
        const status = payload as ServerState;
        this.patch({ status, players: status.players ?? this.#state.players });
        return;
      }
      case "server/started": {
        const status =
          (payload as ServerState | undefined) ?? this.#state.status;
        this.set(
          "status",
          status ? { ...status, started: true } : this.#state.status,
        );
        return;
      }
      case "server/stopping":
        if (this.#state.status)
          this.set("status", { ...this.#state.status, started: false });
        return;
      default:
        return; // saving/saved/activity/world.* carry no cached slice
    }
  }
}

function upsertOperator(list: Operator[], op: Operator): Operator[] {
  const next = list.filter((o) => !samePlayer(o.player, op.player));
  next.push(op);
  return next;
}
function removeOperator(list: Operator[], op: Operator): Operator[] {
  return list.filter((o) => !samePlayer(o.player, op.player));
}
function upsertBan(list: UserBan[], ban: UserBan): UserBan[] {
  const next = list.filter((b) => !samePlayer(b.player, ban.player));
  next.push(ban);
  return next;
}
function removeBan(list: UserBan[], ban: UserBan): UserBan[] {
  return list.filter((b) => !samePlayer(b.player, ban.player));
}
function upsertIpBan(list: IpBan[], ban: IpBan): IpBan[] {
  const next = list.filter((b) => b.ip !== ban.ip);
  next.push(ban);
  return next;
}
function removeIpBan(list: IpBan[], ban: IpBan): IpBan[] {
  return list.filter((b) => b.ip !== ban.ip);
}
function upsertGamerule(
  list: TypedGameRule[],
  rule: TypedGameRule,
): TypedGameRule[] {
  const next = list.filter((r) => r.key !== rule.key);
  next.push(rule);
  return next;
}
