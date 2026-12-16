import { beforeEach, describe, expect, it, vi } from "vitest";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function loadClient() {
  vi.resetModules();
  return import("@/lib/api-client");
}

describe("api-client", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("deduplicates concurrent refresh requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ access_token: "fresh" }));
    vi.stubGlobal("fetch", fetchMock);
    const { refreshSession } = await loadClient();

    const [first, second] = await Promise.all([refreshSession(), refreshSession()]);

    expect(first).toBe("fresh");
    expect(second).toBe("fresh");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/refresh",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  });

  it("retries a 401 once with the refreshed token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { code: "expired" } }, 401))
      .mockResolvedValueOnce(jsonResponse({ access_token: "fresh" }))
      .mockResolvedValueOnce(jsonResponse({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const { apiRequest, setAccessToken } = await loadClient();
    setAccessToken("stale");

    await expect(apiRequest("/products")).resolves.toEqual({ items: [] });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const firstHeaders = new Headers(fetchMock.mock.calls[0][1]?.headers);
    const retryHeaders = new Headers(fetchMock.mock.calls[2][1]?.headers);
    expect(firstHeaders.get("Authorization")).toBe("Bearer stale");
    expect(retryHeaders.get("Authorization")).toBe("Bearer fresh");
  });

  it("drains a failed refresh response body", async () => {
    const failedRefresh = jsonResponse({ error: { code: "refresh_required" } }, 401);
    const textSpy = vi.spyOn(failedRefresh, "text");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(failedRefresh));
    const { refreshSession } = await loadClient();

    await expect(refreshSession()).resolves.toBeNull();
    expect(textSpy).toHaveBeenCalledTimes(1);
  });

  it("calls the auth failure handler when the refresh fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { code: "expired" } }, 401))
      .mockResolvedValueOnce(jsonResponse({ error: { code: "invalid" } }, 401));
    vi.stubGlobal("fetch", fetchMock);
    const { apiRequest, setAccessToken, setAuthFailureHandler } = await loadClient();
    const onFailure = vi.fn();
    setAccessToken("stale");
    setAuthFailureHandler(onFailure);

    await expect(apiRequest("/products")).rejects.toMatchObject({ status: 401 });
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it("does not attempt a refresh for login requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ detail: "no" }, 401));
    vi.stubGlobal("fetch", fetchMock);
    const { apiRequest } = await loadClient();

    await expect(apiRequest("/auth/login", { method: "POST", json: {} })).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps network failures to a friendly ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { apiRequest } = await loadClient();

    await expect(apiRequest("/products")).rejects.toMatchObject({
      status: 0,
      code: "network_error",
    });
  });

  it("parses structured error envelopes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: "conflict",
              message: "SKU already exists",
              details: { fields: [{ field: "sku", message: "Taken" }] },
              request_id: "req-1",
            },
          },
          409,
        ),
      ),
    );
    const { apiRequest, ApiError } = await loadClient();

    const error = await apiRequest("/products").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: "conflict",
      message: "SKU already exists",
      requestId: "req-1",
    });
  });
});
