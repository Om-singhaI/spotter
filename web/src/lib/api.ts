import { supabase } from "./supabase";
import { fetchAwake } from "./wake";

// Every API call goes to /api on the same origin. In development Vite proxies that to the
// Express app; in production a Vercel rewrite forwards it to the deployed API, so the
// browser never makes a cross origin request and the API needs no CORS setup.
export const apiBase = "/api";

async function headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const auth: Record<string, string> = data.session
    ? { Authorization: `Bearer ${data.session.access_token}` }
    : {};
  return { ...auth, ...extra };
}

// Thrown for any non 2xx answer, so a page can tell "no such code" (404) from "the API is
// down" without parsing the message.
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// The one place a request leaves the app, so no call can skip the wake handling.
const send = (path: string, init: RequestInit) =>
  fetchAwake(apiBase + path, init, apiBase + "/health");

async function parse<T>(res: Response, path: string): Promise<T> {
  if (!res.ok) throw new ApiError(res.status, `${res.status} from ${path}`);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await send(path, { headers: await headers() });
  return parse<T>(res, path);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await send(path, {
    method: "POST",
    headers: await headers(body === undefined ? {} : { "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return parse<T>(res, path);
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(apiBase + path, {
    method: "PATCH",
    headers: await headers({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  return parse<T>(res, path);
}

export async function apiDelete(path: string): Promise<void> {
  const res = await send(path, { method: "DELETE", headers: await headers() });
  await parse<void>(res, path);
}
