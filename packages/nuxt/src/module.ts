import {
  addImportsDir,
  addServerHandler,
  addServerPlugin,
  createResolver,
  defineNuxtModule,
} from "@nuxt/kit";
import { defu } from "defu";
import type { TransportTlsOptions } from "@libmsmp/core";

export interface ModuleOptions {
  /** MSMP host. Default: `127.0.0.1`. */
  host: string;
  /** MSMP port (`management-server-port`). Required. */
  port: number;
  /** 40-character `management-server-secret`. Required. Server-side only. */
  secret: string;
  /** Use `wss:`. Default: true. */
  tls: boolean;
  tlsOptions?: TransportTlsOptions;
  authMode?: "subprotocol" | "bearer";
  /** Per-request timeout (ms). Default: 15000. */
  requestTimeoutMs?: number;
  /** Validate params via `rpc.discover`. Default: false. */
  validate?: boolean;
  /** Seed store on connect. Default: true. */
  seedOnConnect?: boolean;
  /** Base path for the auto-registered routes. Default: `/api/msmp`. */
  basePath: string;
  /** Allowed RPC methods for the POST route: `"*"` or an explicit list. Default: `"*"`. */
  allowedMethods: string[] | "*";
  /** Methods always rejected by the POST route. Default: `["minecraft:server/stop"]`. */
  denyMethods: string[];
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: "@libmsmp/nuxt",
    configKey: "msmp",
    compatibility: { nuxt: ">=3.14.0" },
  },
  defaults: {
    host: "127.0.0.1",
    port: 0,
    secret: "",
    tls: true,
    basePath: "/api/msmp",
    allowedMethods: "*",
    denyMethods: ["minecraft:server/stop"],
  },
  setup(options, nuxt) {
    const resolver = createResolver(import.meta.url);

    // Server-only connection config (never exposed to the client bundle).
    nuxt.options.runtimeConfig.msmp = defu(
      (nuxt.options.runtimeConfig.msmp as Record<string, unknown>) ?? {},
      {
        host: options.host,
        port: options.port,
        secret: options.secret,
        tls: options.tls,
        tlsOptions: options.tlsOptions ?? {},
        authMode: options.authMode ?? "subprotocol",
        requestTimeoutMs: options.requestTimeoutMs ?? 15_000,
        validate: options.validate ?? false,
        seedOnConnect: options.seedOnConnect ?? true,
        allowedMethods: options.allowedMethods,
        denyMethods: options.denyMethods,
      },
    );

    // Public config the composable needs in the browser.
    nuxt.options.runtimeConfig.public.msmp = defu(
      (nuxt.options.runtimeConfig.public.msmp as Record<string, unknown>) ?? {},
      { basePath: options.basePath },
    );

    addServerPlugin(resolver.resolve("./runtime/server/plugin"));
    addServerHandler({
      route: `${options.basePath}/events`,
      method: "get",
      handler: resolver.resolve("./runtime/server/routes/events.get"),
    });
    addServerHandler({
      route: `${options.basePath}/rpc`,
      method: "post",
      handler: resolver.resolve("./runtime/server/routes/rpc.post"),
    });
    addImportsDir(resolver.resolve("./runtime/composables"));
  },
});
