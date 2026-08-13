export { MinecraftManagementClient } from "./client.js";
export type { ClientOptions } from "./client.js";

export { WsTransport } from "./transport.js";
export type {
  TransportOptions,
  TransportTlsOptions,
  TransportCloseEvent,
  ReconnectOptions,
} from "./transport.js";

export { JsonRpcPeer } from "./jsonrpc.js";
export type { JsonRpcOptions, NotificationEvent } from "./jsonrpc.js";

export { ServerStore } from "./store.js";
export type { ServerStoreState, ConnectionState } from "./store.js";

export { Discovery } from "./discover.js";
export type { DiscoverDocument, JsonSchema } from "./discover.js";

export { createMethods } from "./methods.js";
export type {
  Caller,
  Methods,
  PlayersMethods,
  AllowlistMethods,
  BansMethods,
  IpBansMethods,
  OperatorsMethods,
  ServerMethods,
  ServerSettingsMethods,
  ServerSettingsShape,
  GamerulesMethods,
} from "./methods.js";

export { Emitter } from "./emitter.js";
export type { Listener } from "./emitter.js";

export { RpcError, AuthError, TransportError, RpcErrorCode } from "./errors.js";
export type { JsonRpcErrorObject } from "./errors.js";

export { NOTIFICATION_PREFIX } from "./types/notifications.js";
export type {
  NotificationMap,
  NotificationName,
  NotificationMethod,
  WorldUpgradeProgress,
} from "./types/notifications.js";

export type {
  Player,
  Version,
  Difficulty,
  GameMode,
  Message,
  SystemMessage,
  KickPlayer,
  Operator,
  IncomingOperator,
  UserBan,
  IncomingUserBan,
  IpBan,
  IncomingIpBan,
  ServerState,
  TypedGameRule,
  UntypedGameRule,
} from "./types/protocol.js";
