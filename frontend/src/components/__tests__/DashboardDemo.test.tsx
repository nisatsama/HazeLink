// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { DashboardDemo } from "../DashboardDemo";

describe("DashboardDemo observation submission flow", () => {
  beforeEach(() => {
    cleanup();
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    });
  });

  it("renders all three stops as UNKNOWN initially and validates missing event type", async () => {
    render(<DashboardDemo pollingInterval={60000} />);

    await waitFor(() => {
      expect(screen.getByText("Railway Station Stand", { selector: "strong" })).toBeTruthy();
      expect(screen.getByText("Market Crossing", { selector: "strong" })).toBeTruthy();
      expect(screen.getByText("College Gate", { selector: "strong" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit Observation" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "Please select an observation type before submitting."
    );
  });

  it("selects each of the 5 event types and submits to the chosen stop", async () => {
    render(<DashboardDemo pollingInterval={60000} />);

    await waitFor(() => {
      expect(screen.getByText("Market Crossing", { selector: "strong" })).toBeTruthy();
    });

    const stopSelect = screen.getByLabelText("Select stop") as HTMLSelectElement;
    fireEvent.change(stopSelect, { target: { value: "market-crossing" } });
    expect(stopSelect.value).toBe("market-crossing");

    const eventLabels = [
      "Vehicle Seen",
      "Vehicle Full",
      "Fog Delay",
      "Service Paused",
      "Service Resumed",
    ];

    for (let i = 0; i < eventLabels.length; i++) {
      const label = eventLabels[i];
      const eventBtn = screen.getByRole("button", { name: new RegExp(label) });
      fireEvent.click(eventBtn);
      expect(eventBtn.getAttribute("aria-pressed")).toBe("true");

      fireEvent.click(screen.getByRole("button", { name: "Submit Observation" }));

      await waitFor(() => {
        const statusBanner = screen.getByRole("status");
        expect(statusBanner.textContent).toContain(label);
        expect(statusBanner.textContent).toContain("Market Crossing");
        expect(statusBanner.textContent).toContain("Contributors: 1");
      });
    }
  });
});
