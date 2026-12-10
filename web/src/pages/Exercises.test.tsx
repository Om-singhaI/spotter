import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth/AuthProvider";
import { fakeSession, state } from "../test/fakeSupabase";
import ExercisesPage, { type Exercise } from "./Exercises";

const bench: Exercise = {
  id: "Barbell_Bench_Press_-_Medium_Grip",
  name: "Barbell Bench Press",
  category: "strength",
  equipment: "barbell",
  primary_muscles: ["chest"],
  images: ["Barbell_Bench_Press_-_Medium_Grip/0.jpg"],
};

const squat: Exercise = { ...bench, id: "Barbell_Squat", name: "Barbell Squat", images: [] };

function respond(exercises: Exercise[]) {
  return new Response(JSON.stringify({ exercises }));
}

function mockSearch(exercises: Exercise[]) {
  const fetchMock = vi.fn(() => Promise.resolve(respond(exercises)));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <ExercisesPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("ExercisesPage", () => {
  it("gives a visitor a way back to the front page, and a signed in lifter none", async () => {
    mockSearch([bench]);
    const visitor = renderPage();
    expect(await screen.findByRole("link", { name: "Spotter" })).toHaveAttribute("href", "/");
    visitor.unmount();
    state.session = fakeSession();
    renderPage();
    expect(await screen.findByText("Barbell Bench Press")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Spotter" })).toBeNull();
  });

  it("loads the library and shows a result with its muscles and equipment", async () => {
    const fetchMock = mockSearch([bench]);
    renderPage();
    expect(await screen.findByText("Barbell Bench Press")).toBeInTheDocument();
    expect(screen.getByText("chest \u00b7 barbell")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 exercise");
    expect(screen.getByRole("status")).not.toHaveTextContent("1 exercises");
    expect(fetchMock).toHaveBeenCalledWith("/api/exercises?limit=20&q=", expect.anything());
  });

  it("says a full page is only the first of the library, not its size", async () => {
    const page = Array.from({ length: 20 }, (_, i) => ({
      ...bench,
      id: `ex-${i}`,
      name: `Exercise ${i}`,
    }));
    mockSearch(page);
    renderPage();
    expect(await screen.findByText("Exercise 19")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "First 20 shown. Search to narrow it down.",
    );
    mockSearch(page.slice(0, 2));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ex" } });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("2 exercises"));
  });

  it("says so when nothing matches", async () => {
    mockSearch([]);
    renderPage();
    expect(await screen.findByText("Nothing matches that.")).toBeInTheDocument();
  });

  it("shows an error when the API is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network"))),
    );
    renderPage();
    expect(await screen.findByText("Could not reach the API.")).toBeInTheDocument();
  });

  it("sends one debounced request for a burst of typing", async () => {
    const fetchMock = mockSearch([bench]);
    renderPage();
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "b" } });
    fireEvent.change(box, { target: { value: "be" } });
    fireEvent.change(box, { target: { value: "ben" } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/exercises?limit=20&q=ben",
        expect.anything(),
      ),
    );
    // typing within 250 ms of mount cancels the initial empty query, so one request for the burst
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ignores a slow response that arrives after a newer search", async () => {
    const pending: Array<{ url: string; resolve: (r: Response) => void }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (url: string) =>
          new Promise<Response>((resolve) => {
            pending.push({ url, resolve });
          }),
      ),
    );
    renderPage();
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "a" } });
    await waitFor(() => expect(pending.some((p) => p.url.endsWith("q=a"))).toBe(true));
    fireEvent.change(box, { target: { value: "ab" } });
    await waitFor(() => expect(pending.some((p) => p.url.endsWith("q=ab"))).toBe(true));
    // the newest search answers first, then the stale one straggles in
    pending.find((p) => p.url.endsWith("q=ab"))!.resolve(respond([bench]));
    expect(await screen.findByText("Barbell Bench Press")).toBeInTheDocument();
    pending.find((p) => p.url.endsWith("q=a"))!.resolve(respond([squat]));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("1 exercise"));
    expect(screen.queryByText("Barbell Squat")).not.toBeInTheDocument();
    expect(screen.getByText("Barbell Bench Press")).toBeInTheDocument();
  });
});
