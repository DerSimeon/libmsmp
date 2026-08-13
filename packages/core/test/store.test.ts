import { describe, expect, it } from "vitest";
import { ServerStore } from "../src/store.js";
import type { NotificationEvent } from "../src/jsonrpc.js";

function notify(name: string, payload: unknown): NotificationEvent {
  return {
    method: `minecraft:notification/${name}`,
    name,
    payload,
    params: [payload],
  };
}

describe("ServerStore", () => {
  it("upserts and removes players by identity", () => {
    const store = new ServerStore();
    store.applyNotification(
      notify("players/joined", { id: "u1", name: "alice" }),
    );
    store.applyNotification(
      notify("players/joined", { id: "u1", name: "alice" }),
    ); // dup
    expect(store.state.players).toHaveLength(1);
    store.applyNotification(notify("players/left", { id: "u1" }));
    expect(store.state.players).toHaveLength(0);
  });

  it("upserts gamerules by key", () => {
    const store = new ServerStore();
    store.applyNotification(
      notify("gamerules/updated", {
        key: "keepInventory",
        type: "boolean",
        value: true,
      }),
    );
    store.applyNotification(
      notify("gamerules/updated", {
        key: "keepInventory",
        type: "boolean",
        value: false,
      }),
    );
    expect(store.state.gamerules).toEqual([
      { key: "keepInventory", type: "boolean", value: false },
    ]);
  });

  it("removes ip bans by ip", () => {
    const store = new ServerStore();
    store.set("ipBans", [{ ip: "1.2.3.4", source: "s" }]);
    store.applyNotification(notify("ip_bans/removed", { ip: "1.2.3.4" }));
    expect(store.state.ipBans).toHaveLength(0);
  });

  it("tracks server/status and stopping", () => {
    const store = new ServerStore();
    store.applyNotification(
      notify("server/status", {
        started: true,
        players: [{ name: "x" }],
        version: { name: "1.21", protocol: 767 },
      }),
    );
    expect(store.state.status?.started).toBe(true);
    expect(store.state.players).toHaveLength(1);
    store.applyNotification(notify("server/stopping", undefined));
    expect(store.state.status?.started).toBe(false);
  });

  it("emits change and slice events", () => {
    const store = new ServerStore();
    let changes = 0;
    let players = 0;
    store.subscribe(() => (changes += 1));
    store.on("players", () => (players += 1));
    store.applyNotification(notify("players/joined", { name: "a" }));
    expect(changes).toBe(1);
    expect(players).toBe(1);
  });
});
