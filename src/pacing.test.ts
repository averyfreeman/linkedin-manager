import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PacingPolicy } from "./pacing.js";

describe("pacing policy", () => {
  test("off never sleeps", async () => {
    const delays: number[] = [];
    const pacing = new PacingPolicy({ profile: "off", sleep: async (milliseconds) => { delays.push(milliseconds); } });
    await pacing.wait("click");
    await pacing.wait("submit");
    assert.deepEqual(delays, []);
  });

  test("standard uses bounded deterministic delays by action", async () => {
    const delays: number[] = [];
    const pacing = new PacingPolicy({ profile: "standard", random: () => 0.5, sleep: async (milliseconds) => { delays.push(milliseconds); } });
    await pacing.wait("click");
    await pacing.wait("navigate");
    await pacing.wait("submit");
    assert.deepEqual(delays, [800, 1_750, 3_500]);
  });

  test("manual mode requires a continuation callback", async () => {
    const pacing = new PacingPolicy({ profile: "manual" });
    await assert.rejects(() => pacing.wait("submit"), { code: "STEP_CONFIRMATION_REQUIRED" });
  });

  test("manual mode delegates each step", async () => {
    const actions: string[] = [];
    const pacing = new PacingPolicy({ profile: "manual", onManualStep: async (action) => { actions.push(action); } });
    await pacing.wait("navigate");
    await pacing.wait("submit");
    assert.deepEqual(actions, ["navigate", "submit"]);
  });
});
