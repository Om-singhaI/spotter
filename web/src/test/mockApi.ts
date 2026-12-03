import { vi } from "vitest";

// Routes the fetch stub by method and path so a page can talk to several endpoints. A handler
// may return a ready made Response (for a status code), a value (sent as JSON) or undefined
// (a 204); a handler that throws becomes a 500.
export function mockApi(handlers: Record<string, (body?: unknown) => unknown>) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^\/api/, "").split("?")[0];
    const key = `${method} ${path}`;
    calls.push(key);
    const handler = handlers[key] ?? (path.endsWith("/best") ? () => ({ best: null }) : undefined);
    if (!handler) return new Response("not found", { status: 404 });
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    let result: unknown;
    try {
      result = handler(body);
    } catch {
      return new Response("boom", { status: 500 });
    }
    if (result instanceof Response) return result;
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}
