import { computed, reactive, readonly, type ComputedRef } from "vue";
import { $fetch } from "ofetch";
import { useRuntimeConfig } from "#imports";
import {
  createMethods,
  type Caller,
  type ServerStoreState,
} from "@libmsmp/core";

function initialState(): ServerStoreState {
  return {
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
}

interface MsmpComposable extends ReturnType<typeof createMethods> {
  /** Live, read-only reactive server state (mirrored from the Nitro store via SSE). */
  state: Readonly<ServerStoreState>;
  /** Whether the SSE stream is currently connected. */
  connected: ComputedRef<boolean>;
  /** Raw RPC escape hatch (POSTs to the command route). */
  call: Caller;
}

let singleton: MsmpComposable | null = null;

/**
 * Reactive handle to the Minecraft server. State is streamed from Nitro over
 * SSE; typed actions POST to the command route. Shared as a single instance
 * per app so only one EventSource is opened.
 */
export function useMinecraftServer(): MsmpComposable {
  if (singleton) return singleton;

  const basePath = (useRuntimeConfig().public.msmp as { basePath: string })
    .basePath;
  const state = reactive<ServerStoreState>(initialState());

  const call: Caller = <T = unknown>(method: string, params: unknown[] = []) =>
    $fetch<{ result: T }>(`${basePath}/rpc`, {
      method: "POST",
      body: { method, params },
    }).then((r) => r.result);

  const connected = computed(() => state.connection === "connected");

  if (import.meta.client) {
    const source = new EventSource(`${basePath}/events`);
    source.onmessage = (ev: MessageEvent<string>) => {
      try {
        const msg = JSON.parse(ev.data) as {
          state?: Partial<ServerStoreState>;
        };
        if (msg.state) Object.assign(state, msg.state);
      } catch {
        /* ignore malformed frames */
      }
    };
    source.onerror = () => {
      state.connection = "connecting";
    };
  }

  singleton = {
    state: readonly(state) as Readonly<ServerStoreState>,
    connected,
    call,
    ...createMethods(call),
  };
  return singleton;
}
