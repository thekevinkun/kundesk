import { describe, expect, it } from "vitest";
import {
  deriveStartChecklist,
  hasProfileContent,
} from "@/helpers/start-checklist";
import type { StartChecklistInput } from "@/types/dashboard";

const emptyProfile = {
  about: null,
  address: null,
  contacts: [],
  hours: [],
  paymentMethods: [],
};

describe("hasProfileContent", () => {
  it("is false for a profile full of defaults", () => {
    expect(hasProfileContent(emptyProfile)).toBe(false);
  });

  it("is false for whitespace-only text", () => {
    expect(hasProfileContent({ ...emptyProfile, about: "   " })).toBe(false);
    expect(hasProfileContent({ ...emptyProfile, address: "\n" })).toBe(false);
  });

  it("is true when any field has content", () => {
    expect(hasProfileContent({ ...emptyProfile, about: "Warung makan" })).toBe(
      true,
    );
    expect(hasProfileContent({ ...emptyProfile, address: "Jl. Mawar 1" })).toBe(
      true,
    );
    expect(hasProfileContent({ ...emptyProfile, contacts: [{}] })).toBe(true);
    expect(hasProfileContent({ ...emptyProfile, hours: [{}] })).toBe(true);
    expect(hasProfileContent({ ...emptyProfile, paymentMethods: [{}] })).toBe(
      true,
    );
  });
});

// A brand-new admin organization — each test changes only what it is about
const fresh: StartChecklistInput = {
  isAdmin: true,
  slug: "warung-paco",
  botActive: true,
  profileHasContent: false,
  totalChunks: 0,
  totalConversationCount: 0,
};

const done = (input: StartChecklistInput) =>
  deriveStartChecklist(input).steps.map((step) => step.done);

describe("deriveStartChecklist", () => {
  it("shows all three open steps to an admin of a new organization", () => {
    const result = deriveStartChecklist(fresh);
    expect(result.visible).toBe(true);
    expect(result.doneCount).toBe(0);
    expect(result.steps.map((step) => step.id)).toEqual([
      "profile",
      "knowledge",
      "try",
    ]);
    expect(result.nextStepId).toBe("profile");
  });

  it("marks each step from its own signal", () => {
    expect(done({ ...fresh, profileHasContent: true })).toEqual([
      true,
      false,
      false,
    ]);
    expect(done({ ...fresh, totalChunks: 3 })).toEqual([false, true, false]);
    expect(done({ ...fresh, totalConversationCount: 1 })).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("points the highlight at the first open step", () => {
    expect(
      deriveStartChecklist({ ...fresh, profileHasContent: true }).nextStepId,
    ).toBe("knowledge");
    expect(
      deriveStartChecklist({
        ...fresh,
        profileHasContent: true,
        totalChunks: 5,
      }).nextStepId,
    ).toBe("try");
  });

  it("hides itself once every step is done", () => {
    const result = deriveStartChecklist({
      ...fresh,
      profileHasContent: true,
      totalChunks: 5,
      totalConversationCount: 2,
    });
    expect(result.visible).toBe(false);
    expect(result.doneCount).toBe(3);
    expect(result.nextStepId).toBeNull();
  });

  it("never shows to a member, even when steps are open", () => {
    expect(deriveStartChecklist({ ...fresh, isAdmin: false }).visible).toBe(
      false,
    );
  });

  it("links the profile and knowledge steps to Info Bisnis", () => {
    const [profile, knowledge] = deriveStartChecklist(fresh).steps;
    expect(profile?.href).toBe("/dashboard/knowledge");
    expect(knowledge?.href).toBe("/dashboard/knowledge");
    expect(profile?.opensNewTab).toBe(false);
  });

  describe("the try step", () => {
    it("opens the customer chat page in a new tab when KUN is active", () => {
      const step = deriveStartChecklist(fresh).steps[2];
      expect(step?.href).toBe("/chat/warung-paco");
      expect(step?.opensNewTab).toBe(true);
      expect(step?.detail).toContain("dihitung ke kuota");
    });

    it("sends the owner to Konfigurasi when KUN is inactive, since the chat page would 404", () => {
      const step = deriveStartChecklist({ ...fresh, botActive: false })
        .steps[2];
      expect(step?.href).toBe("/dashboard/chatbot");
      expect(step?.opensNewTab).toBe(false);
      expect(step?.detail).toContain("Aktifkan KUN");
    });

    it("falls back to Konfigurasi when the organization has no slug yet", () => {
      const step = deriveStartChecklist({ ...fresh, slug: "" }).steps[2];
      expect(step?.href).toBe("/dashboard/chatbot");
      expect(step?.opensNewTab).toBe(false);
    });
  });
});
