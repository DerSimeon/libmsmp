import { describe, expect, it } from "vitest";
import { isAllowed } from "../src/runtime/server/utils/guard.js";

const DENY = ["minecraft:server/stop"];

describe("isAllowed", () => {
  it("allows minecraft: methods by default (*)", () => {
    expect(isAllowed("minecraft:allowlist/add", "*", DENY)).toBe(true);
  });

  it("blocks denied methods even with *", () => {
    expect(isAllowed("minecraft:server/stop", "*", DENY)).toBe(false);
  });

  it("rejects non-minecraft methods", () => {
    expect(isAllowed("rpc.discover", "*", DENY)).toBe(false);
    expect(isAllowed("eval", "*", [])).toBe(false);
  });

  it("honors an explicit allowlist", () => {
    const allow = ["minecraft:players/kick"];
    expect(isAllowed("minecraft:players/kick", allow, DENY)).toBe(true);
    expect(isAllowed("minecraft:allowlist/add", allow, DENY)).toBe(false);
  });
});
