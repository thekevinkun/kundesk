import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePusherChannel } from "./use-pusher-channel";

const pusherMock = vi.hoisted(() => ({
  connectionHandlers: new Map<string, (value: unknown) => void>(),
  channelHandlers: new Map<string, (value: unknown) => void>(),
  subscribe: vi.fn(),
  disconnect: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("pusher-js", () => ({
  default: class {
    connection = {
      bind: (event: string, handler: (value: unknown) => void) => {
        pusherMock.connectionHandlers.set(event, handler);
      },
      unbind_all: vi.fn(),
    };

    subscribe = pusherMock.subscribe.mockImplementation(() => ({
      bind: (event: string, handler: (value: unknown) => void) => {
        pusherMock.channelHandlers.set(event, handler);
      },
      unbind_all: vi.fn(),
    }));

    disconnect = pusherMock.disconnect;
    unsubscribe = pusherMock.unsubscribe;
  },
}));

describe("usePusherChannel connection recovery", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_PUSHER_KEY", "test-key");
    vi.stubEnv("NEXT_PUBLIC_PUSHER_CLUSTER", "ap1");
    pusherMock.connectionHandlers.clear();
    pusherMock.channelHandlers.clear();
    pusherMock.subscribe.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("notifies the provider when the socket reconnects", async () => {
    const queryClient = new QueryClient();
    const onConnectionActive = vi.fn();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    renderHook(
      () => usePusherChannel("org_test", { onConnectionActive }),
      { wrapper },
    );

    await waitFor(() => expect(pusherMock.connectionHandlers.has("state_change")).toBe(true));
    pusherMock.connectionHandlers.get("state_change")?.({
      previous: "unavailable",
      current: "connected",
    });
    pusherMock.connectionHandlers.get("state_change")?.({
      previous: "connected",
      current: "connected",
    });

    expect(onConnectionActive).toHaveBeenCalledTimes(1);
  });

  it("reconciles after private-channel authorization succeeds", async () => {
    const queryClient = new QueryClient();
    const onConnectionActive = vi.fn();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    renderHook(
      () => usePusherChannel("org_test", { onConnectionActive }),
      { wrapper },
    );

    await waitFor(() =>
      expect(
        pusherMock.channelHandlers.has("pusher:subscription_succeeded"),
      ).toBe(true),
    );
    pusherMock.channelHandlers.get("pusher:subscription_succeeded")?.({});

    expect(onConnectionActive).toHaveBeenCalledTimes(1);
  });
});
