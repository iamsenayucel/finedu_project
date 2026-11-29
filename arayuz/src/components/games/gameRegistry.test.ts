import { describe, it, expect } from "vitest";
import { GAMES, GAME_OPTIONS, getGame } from "./gameRegistry";

// gameRegistry.ts frontend'in tek oyun kaydı: GameContainer (render) ve
// AdminPanel (seçim listesi) buradan türetilir. Backend kaydıyla
// (accounts/game_registry.py) kod kümesi eşitliği accounts/tests.py
// GameRegistryConsistencyTests'te doğrulanır.
describe("gameRegistry.ts — frontend game registry", () => {
  const codes = Object.keys(GAMES);

  it("is non-empty", () => {
    expect(codes.length).toBeGreaterThan(0);
  });

  it("every code is a snake_case identifier (matches Django CharField choice convention)", () => {
    for (const code of codes) {
      expect(code).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it("every game has a non-empty label and a lazy component", () => {
    for (const [code, game] of Object.entries(GAMES)) {
      expect(game.label.trim().length, code).toBeGreaterThan(0);
      // React.lazy() bir nesne döndürür ($$typeof = react.lazy).
      expect(game.component, code).toBeTruthy();
    }
  });

  it("GAME_OPTIONS (admin picker) mirrors GAMES in the same order, without duplicates", () => {
    expect(GAME_OPTIONS.map((o) => o.value)).toEqual(codes);
    expect(GAME_OPTIONS.map((o) => o.label)).toEqual(codes.map((c) => GAMES[c].label));
    expect(new Set(GAME_OPTIONS.map((o) => o.value)).size).toBe(GAME_OPTIONS.length);
  });

  it("getGame returns the registered entry and undefined for unknown codes", () => {
    expect(getGame("drag_drop_needs")).toBe(GAMES.drag_drop_needs);
    expect(getGame("stock_market")).toBeUndefined();
    expect(getGame("")).toBeUndefined();
    // Prototipten gelen anahtarlar oyun sayılmamalı.
    expect(getGame("toString")).toBeUndefined();
    expect(getGame("__proto__")).toBeUndefined();
  });
});
