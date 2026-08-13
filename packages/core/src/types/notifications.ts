/**
 * Server -> client notification payloads. Notifications are JSON-RPC messages
 * with no `id`, whose `method` starts with `minecraft:notification/`. Each
 * payload here is the decoded first positional param.
 */
import type {
  IpBan,
  Operator,
  Player,
  ServerState,
  TypedGameRule,
  UserBan,
} from "./protocol.js";

/** World upgrade progress (JE 26.3+). */
export interface WorldUpgradeProgress {
  /** 0..1 fraction complete. */
  progress: number;
  chunks?: number;
  totalChunks?: number;
}

/**
 * Maps each notification event name to its decoded payload type. The event
 * name is the method with the `minecraft:notification/` prefix stripped.
 */
export interface NotificationMap {
  "server/started": ServerState | undefined;
  "server/stopping": undefined;
  "server/saving": undefined;
  "server/saved": undefined;
  "server/status": ServerState;
  "server/activity": unknown;
  "players/joined": Player;
  "players/left": Player;
  "operators/added": Operator;
  "operators/removed": Operator;
  "allowlist/added": Player;
  "allowlist/removed": Player;
  "ip_bans/added": IpBan;
  "ip_bans/removed": IpBan;
  "bans/added": UserBan;
  "bans/removed": UserBan;
  "gamerules/updated": TypedGameRule;
  "world/upgrade_started": undefined;
  "world/upgrade_progress": WorldUpgradeProgress;
  "world/upgrade_finished": undefined;
  "world/upgrade_failed": { reason?: string };
}

/** Every known notification event name. */
export type NotificationName = keyof NotificationMap;

/** Full JSON-RPC method string for a notification event. */
export type NotificationMethod = `minecraft:notification/${NotificationName}`;

export const NOTIFICATION_PREFIX = "minecraft:notification/" as const;
