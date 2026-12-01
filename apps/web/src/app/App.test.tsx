import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App Wave 0 foundation", () => {
  it("renders the Wave 0 foundation heading", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "APM Tools — Wave 0 Foundation" })).toBeTruthy();
  });
});
