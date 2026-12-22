import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePusherChannel } from "@/hooks/use-pusher-channel";
import { PusherProvider } from "./pusher-provider";

vi.mock("@/hooks/use-pusher-channel", () => ({
  usePusherChannel: vi.fn(),
}));

vi.mock("@/hooks/use-sound-notification", () => ({
  useSoundNotification: () => ({
    playNewMessage: vi.fn(),
    playHandoffAlert: vi.fn(),
  }),
}));

const mockedUsePusherChannel = vi.mocked(usePusherChannel);

describe("PusherProvider dashboard recovery", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    mockedUsePusherChannel.mockReset();
  });

  afterEach(() => {
    queryClient.clear();
  });

  const mountProvider = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <PusherProvider orgId="org_test" />
      </QueryClientProvider>,
    );

  const getConnectionActiveCallback = () => {
    const callbacks = mockedUsePusherChannel.mock.calls[0]?.[1];
    expect(callbacks?.onConnectionActive).toBeTypeOf("function");
    return callbacks!.onConnectionActive!;
  };

  it("reconciles dashboard and conversation queries when Pusher reconnects", () => {
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    mountProvider();

    getConnectionActiveCallback()();

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["dashboard", "org_test"],
    });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["conversations", "recent"],
    });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["conversations", "human-unread"],
    });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["conversations", "pending-count"],
    });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["conversations", "awaiting-reply"],
    });
  });

  it("reconciles dashboard data when the tab becomes visible", () => {
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    mountProvider();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });

    document.dispatchEvent(new Event("visibilitychange"));

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["dashboard", "org_test"],
    });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["conversations", "recent"],
    });
  });
});
