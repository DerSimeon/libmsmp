/**
 * Hand-written TypeScript types for the Minecraft Server Management Protocol
 * (MSMP) data schemas. Mirrors the JSON shapes described by the protocol spec
 * (JE 25w35a+, spec versions 1.0.0 -> 3.1.0).
 *
 * @see https://minecraft.wiki/w/Minecraft_Server_Management_Protocol
 */

/** A player reference. At least one of `id` / `name` is present. */
export interface Player {
  /** Player UUID, e.g. `853c80ef-3c37-49fd-aa49-938b674adae6`. */
  id?: string;
  /** Player name, e.g. `jeb_`. */
  name?: string;
}

/** The Minecraft version object reported by the server. */
export interface Version {
  name: string;
  protocol: number;
}

/** Difficulty levels. */
export type Difficulty = "peaceful" | "easy" | "normal" | "hard";

/** Game modes. */
export type GameMode = "survival" | "creative" | "adventure" | "spectator";

/**
 * A user-facing message: either a translatable key (with optional string
 * params) or a literal string. Used for kick reasons, broadcasts, etc.
 */
export type Message =
  | { literal: string; translatable?: never; translatableParams?: never }
  | { translatable: string; translatableParams?: string[]; literal?: never };

/** A message directed at players via `server/system_message`. */
export interface SystemMessage {
  message: Message;
  /** Show as an action-bar overlay instead of chat. */
  overlay?: boolean;
  /** Restrict delivery to these players (default: everyone). */
  receivingPlayers?: Player[];
}

/** One entry accepted by `players/kick`. */
export interface KickPlayer {
  player: Player;
  message?: Message;
}

/** An operator entry as returned by the server. */
export interface Operator {
  player: Player;
  /** Permission level (vanilla 0-4). */
  permissionLevel: number;
  /** Whether this operator bypasses the player limit. */
  bypassesPlayerLimit: boolean;
}

/** Operator entry accepted by `operators/add` / `operators/set`. */
export interface IncomingOperator {
  player: Player;
  permissionLevel?: number;
  bypassesPlayerLimit?: boolean;
}

/** A player ban entry as returned by the server. */
export interface UserBan {
  player: Player;
  reason?: string;
  /** Defaults to "Management server" when created via MSMP. */
  source?: string;
  /** ISO-8601 expiry; absent means permanent. */
  expires?: string;
}

/** A player ban accepted by `bans/add` / `bans/set`. */
export interface IncomingUserBan {
  player: Player;
  reason?: string;
  source?: string;
  expires?: string;
}

/** An IP ban entry as returned by the server. */
export interface IpBan {
  ip: string;
  reason?: string;
  source?: string;
  expires?: string;
}

/**
 * An IP ban accepted by `ip_bans/add`. Either an explicit `ip` or a `player`
 * whose current IP the server resolves.
 */
export interface IncomingIpBan {
  ip?: string;
  player?: Player;
  reason?: string;
  source?: string;
  expires?: string;
}

/** Overall server state. `players` may be omitted (e.g. when empty). */
export interface ServerState {
  started: boolean;
  players?: Player[];
  version: Version;
}

/** A game rule with its declared value type (as returned by `gamerules`). */
export interface TypedGameRule {
  key: string;
  type: "boolean" | "integer";
  value: boolean | number;
}

/** A game rule update payload accepted by `gamerules/update` (no `type`). */
export interface UntypedGameRule {
  key: string;
  value: boolean | number;
}
