import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GameContainer from "./GameContainer";

// Gerçek kayıt (gameRegistry.ts) kullanılıyor; yalnızca lazy yüklenen oyun
// modülü hafif bir taslakla değiştiriliyor.
vi.mock("./DragDropNeedsGame", () => ({
  default: ({ onComplete, onBack }: { onComplete: (s: number) => void; onBack?: () => void }) => (
    <div>
      <span>stub-drag-drop</span>
      <span>{onBack ? "has-back" : "no-back"}</span>
      <button onClick={() => onComplete(42)}>finish</button>
    </div>
  ),
}));

describe("GameContainer", () => {
  it("lazy-loads the component registered for the game code and wires its props", async () => {
    const onComplete = vi.fn();
    const onBack = vi.fn();
    render(<GameContainer gameCode="drag_drop_needs" onComplete={onComplete} onBack={onBack} />);

    expect(await screen.findByText("stub-drag-drop")).toBeInTheDocument();
    expect(screen.getByText("has-back")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "finish" }));
    expect(onComplete).toHaveBeenCalledWith(42);
  });

  it("shows the not-found message for an unregistered code", () => {
    render(<GameContainer gameCode="stock_market" onComplete={vi.fn()} />);
    expect(screen.getByText("Oyun Bulunamadı!")).toBeInTheDocument();
    expect(screen.getByText(/"stock_market"/)).toBeInTheDocument();
  });
});
