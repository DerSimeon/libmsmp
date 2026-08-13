// Minimal ambient shims so the runtime files type-check under plain `tsc`.
// At build time (@nuxt/module-builder) and in a real Nuxt app these are
// provided by Nuxt/Nitro's virtual `#imports` and injected globals.

declare module "#imports" {
  export function defineNitroPlugin<T extends (nitroApp: NitroAppLike) => void>(
    plugin: T,
  ): T;
  export function useRuntimeConfig(): {
    msmp?: Record<string, unknown>;
    public: { msmp?: Record<string, unknown> } & Record<string, unknown>;
  } & Record<string, unknown>;
}

interface NitroAppLike {
  hooks: { hook(name: string, fn: (...args: unknown[]) => unknown): void };
}

interface ImportMeta {
  readonly client: boolean;
  readonly server: boolean;
}
