// Unit tests for lib/constants/handoff-messages.ts
// The sentence is customer-facing wording shared by the dismiss flow and the chat route,
// so it is pinned exactly: changing it is a product decision, not a side effect

import { describe, it, expect } from "vitest";
import { ADMIN_UNAVAILABLE_REPLY } from "./handoff-messages";

describe("ADMIN_UNAVAILABLE_REPLY", () => {
  it("is the exact sentence customers see", () => {
    expect(ADMIN_UNAVAILABLE_REPLY).toBe(
      "Mohon maaf, Kak. Admin belum bisa membalas pesan Kakak sekarang. Tetap bicara sama KUN ya, KUN siap membantu! 😊",
    );
  });

  it("tells the customer to carry on with KUN", () => {
    expect(ADMIN_UNAVAILABLE_REPLY).toContain("KUN");
  });
});
