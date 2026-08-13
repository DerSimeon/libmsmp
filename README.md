# libmsmp

A TypeScript client for the [Minecraft Server Management Protocol][spec] (MSMP) —
the WebSocket + JSON-RPC 2.0 API that Java Edition dedicated servers expose for
remote administration (Java Edition 25w35a and later).

[![CI](https://github.com/DerSimeon/libmsmp/actions/workflows/ci.yml/badge.svg)](https://github.com/DerSimeon/libmsmp/actions/workflows/ci.yml)
[![npm @libmsmp/core](https://img.shields.io/npm/v/@libmsmp/core?label=%40libmsmp%2Fcore)](https://www.npmjs.com/package/@libmsmp/core)
[![npm @libmsmp/nuxt](https://img.shields.io/npm/v/@libmsmp/nuxt?label=%40libmsmp%2Fnuxt)](https://www.npmjs.com/package/@libmsmp/nuxt)
[![license](https://img.shields.io/npm/l/@libmsmp/core)](./LICENSE)

MSMP is Mojang's official successor to ad-hoc management channels like RCON. It
speaks JSON-RPC 2.0 over a WebSocket and covers players, allowlist, bans, IP
bans, operators, server settings, game rules, and lifecycle control — with
push notifications for live state. `libmsmp` implements the protocol from
scratch (no wrapper around an existing library) and its method names, argument
shapes, and schemas are verified against a live server via `rpc.discover`.

> This is not RCON, Query, or Server List Ping. See the [protocol spec][spec].

## Packages

| Package                            | Description                                                     |
| ---------------------------------- | --------------------------------------------------------------- |
| [`@libmsmp/core`](./packages/core) | The client: transport, JSON-RPC, typed methods, reactive store. |
| [`@libmsmp/nuxt`](./packages/nuxt) | Nuxt module and `useMinecraftServer()` composable.              |

Both run on **Node/Nitro only** — the secret stays server-side and never
reaches the browser. `@libmsmp/nuxt` bridges live state to the browser over SSE.

## Install

```bash
npm install @libmsmp/core
# or, for a Nuxt app:
npm install @libmsmp/nuxt
```

## Enable MSMP on your server

In `server.properties`:

```properties
management-server-enabled=true
management-server-host=127.0.0.1
management-server-port=25585
management-server-secret=<40-char-secret>
# TLS is on by default with a self-signed keystore.
# management-server-tls-enabled=false   # plaintext ws:// for local dev
```

## Quick start

```ts
import { MinecraftManagementClient } from "@libmsmp/core";

const client = new MinecraftManagementClient({
  host: "127.0.0.1",
  port: 25585,
  secret: process.env.MSMP_SECRET!,
});

await client.connect();

await client.allowlist.add([{ name: "jeb_" }]);
await client.players.kick([{ name: "griefer" }], { literal: "Not today" });
await client.serverSettings.set("motd", "Welcome!");

// Live notifications keep an in-memory store current.
client.onNotification("players/joined", (p) => console.log(`${p.name} joined`));
client.store.subscribe((s) => render(s.players));

await client.close();
```

Every group is fully typed:

```ts
client.players; // list, kick
client.allowlist; // get, set, add, remove, clear
client.bans; // get, set, add, remove, clear
client.ipBans; // get, set, add, remove, clear
client.operators; // get, set, add, remove, clear
client.server; // status, save, stop, systemMessage
client.serverSettings; // get, set (typed) + getRaw, setRaw
client.gamerules; // get, update
client.call(method, params); // raw JSON-RPC escape hatch
```

### Authentication and TLS

Auth defaults to a bearer token (`Authorization: Bearer <secret>`). The
`subprotocol` form is also supported via `authMode: "subprotocol"`. TLS is on
by default; MSMP ships a self-signed keystore, so for local development set
`tlsOptions: { rejectUnauthorized: false }` (and provide `ca` in production).

```ts
new MinecraftManagementClient({
  host,
  port,
  secret,
  tls: true,
  tlsOptions: { rejectUnauthorized: false },
  reconnect: { baseDelayMs: 500, maxDelayMs: 30_000 }, // exponential backoff + jitter
});
```

## Nuxt

Add the module and point it at your server. The secret is read server-side only.

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["@libmsmp/nuxt"],
  msmp: {
    host: "127.0.0.1",
    port: 25585,
    secret: process.env.MSMP_SECRET,
    tls: true,
    tlsOptions: { rejectUnauthorized: false },
    // basePath: "/api/msmp",
    // denyMethods: ["minecraft:server/stop"], // blocked from the command route by default
  },
});
```

The module registers a Nitro plugin (one client and store per instance), an SSE
route for live state, and a guarded command route. In any component:

```vue
<script setup lang="ts">
const mc = useMinecraftServer();

async function kick(name: string) {
  await mc.players.kick([{ name }]);
}
</script>

<template>
  <p>
    {{ mc.connected ? "Live" : "Connecting…" }} —
    {{ mc.state.players.length }} online
  </p>
  <ul>
    <li v-for="p in mc.state.players" :key="p.id ?? p.name">
      {{ p.name }} <button @click="kick(p.name!)">Kick</button>
    </li>
  </ul>
</template>
```

`mc.state` is reactive and streamed from Nitro over SSE; actions POST to the
command route. `minecraft:server/stop` is excluded from the command route by
default — opt in with `denyMethods: []`.

## Spec coverage

Verified against MSMP spec **3.0.0** (Minecraft 26.2). A few details worth
knowing, since the public wiki does not fully pin them:

- List getters are the bare namespace, e.g. `minecraft:players`,
  `minecraft:allowlist` — no trailing slash.
- `players/kick` takes `[{ player, message? }]`; `gamerules/update` takes an
  untyped `{ key, value }`; `server/system_message` requires an `overlay` flag.
- `server/status` may omit `players` when empty; fetch them with `players.list()`.

Call `client.discover()` to fetch the live OpenRPC schema for the running server
version, and pass `validate: true` to check request params against it (requires
the optional `ajv` peer dependency).

## Development

This is a Yarn 4 workspace.

```bash
yarn install
yarn build       # tsup (core) + module-builder (nuxt)
yarn test        # vitest
yarn typecheck
yarn lint
```

Unit tests run against an in-process fake MSMP server. Integration tests hit a
real server and are skipped unless `MSMP_SECRET` is set:

```bash
MSMP_HOST=localhost MSMP_PORT=25566 MSMP_SECRET=… \
  yarn workspace @libmsmp/core test
```

Commits follow [Conventional Commits][cc] (enforced by commitlint); staged files
are linted and formatted on commit via Husky + lint-staged.

## License

[MIT](./LICENSE) © Simeon L

[spec]: https://minecraft.wiki/w/Minecraft_Server_Management_Protocol
[cc]: https://www.conventionalcommits.org
