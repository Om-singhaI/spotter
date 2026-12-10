import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import { fakeSession, state } from "../test/fakeSupabase";
import { mockApi } from "../test/mockApi";

const me = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  display_name: "Ana",
  weight_unit: "lb",
  share_numbers: false,
  email: "ana@example.com",
};

function renderAccount() {
  state.session = fakeSession();
  return render(
    <MemoryRouter initialEntries={["/account"]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("Account units", () => {
  it("marks the unit the profile has", async () => {
    mockApi({ "GET /me": () => me });
    renderAccount();
    const units = await screen.findByRole("group", { name: "Units" });
    expect(units).toBeInTheDocument();
    expect(pressed("Pounds")).toBe("true");
    expect(pressed("Kilograms")).toBe("false");
  });

  it("saves a switch to kilograms and still shows it after a reload", async () => {
    let saved = "lb";
    const sent: unknown[] = [];
    const { fetchMock } = mockApi({
      "GET /me": () => ({ ...me, weight_unit: saved }),
      "PATCH /me": (body) => {
        sent.push(body);
        saved = (body as { weight_unit: string }).weight_unit;
        return { ...me, weight_unit: saved };
      },
    });
    const first = renderAccount();
    fireEvent.click(await screen.findByRole("button", { name: "Kilograms" }));
    await waitFor(() => expect(pressed("Kilograms")).toBe("true"));
    expect(pressed("Pounds")).toBe("false");
    // exactly the one field the API accepts
    expect(sent).toEqual([{ weight_unit: "kg" }]);
    // it carries the session token and says it is JSON; the API refuses a save without either
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(patch?.[1]?.headers).toEqual({
      Authorization: "Bearer fake-access-token",
      "Content-Type": "application/json",
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    first.unmount();
    renderAccount();
    await screen.findByRole("group", { name: "Units" });
    expect(pressed("Kilograms")).toBe("true");
  });

  it("keeps the old unit and says so when the save fails", async () => {
    mockApi({
      "GET /me": () => me,
      "PATCH /me": () => {
        throw new Error("down");
      },
    });
    renderAccount();
    fireEvent.click(await screen.findByRole("button", { name: "Kilograms" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save your units. Try again.",
    );
    expect(pressed("Pounds")).toBe("true");
    expect(pressed("Kilograms")).toBe("false");
    // the buttons come back so the lifter can try again
    expect(screen.getByRole("button", { name: "Kilograms" })).toBeEnabled();
  });

  it("drops the error line and saves when the lifter tries again", async () => {
    let down = true;
    mockApi({
      "GET /me": () => me,
      "PATCH /me": (body) => {
        if (down) throw new Error("down");
        return { ...me, ...(body as object) };
      },
    });
    renderAccount();
    const kilograms = await screen.findByRole("button", { name: "Kilograms" });
    fireEvent.click(kilograms);
    await screen.findByRole("alert");
    down = false;
    fireEvent.click(kilograms);
    // the old error goes as soon as the next try starts
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() => expect(pressed("Kilograms")).toBe("true"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("locks both chips while a save is on its way", async () => {
    mockApi({ "GET /me": () => me, "PATCH /me": (body) => ({ ...me, ...(body as object) }) });
    renderAccount();
    const kilograms = await screen.findByRole("button", { name: "Kilograms" });
    const pounds = screen.getByRole("button", { name: "Pounds" });
    fireEvent.click(kilograms);
    expect(kilograms).toBeDisabled();
    expect(pounds).toBeDisabled();
    await waitFor(() => expect(pressed("Kilograms")).toBe("true"));
    expect(kilograms).toBeEnabled();
    expect(pounds).toBeEnabled();
  });

  it("sends nothing when the current unit is tapped", async () => {
    const sent: unknown[] = [];
    mockApi({
      "GET /me": () => me,
      "PATCH /me": (body) => {
        sent.push(body);
        return { ...me, ...(body as object) };
      },
    });
    renderAccount();
    fireEvent.click(await screen.findByRole("button", { name: "Pounds" }));
    // A request only leaves a moment after its tap, so looking right away would always find
    // none. Let a real save go out and come back, then see that it was the only one.
    fireEvent.click(screen.getByRole("button", { name: "Kilograms" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent).toEqual([{ weight_unit: "kg" }]);
    await waitFor(() => expect(pressed("Kilograms")).toBe("true"));
  });

  it("says a switch leaves logged lifts alone", async () => {
    mockApi({ "GET /me": () => me });
    renderAccount();
    expect(
      await screen.findByText("Changes how weights are shown. What you logged stays the same."),
    ).toBeInTheDocument();
  });
});
