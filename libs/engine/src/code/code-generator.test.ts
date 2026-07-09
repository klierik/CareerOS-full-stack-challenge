import { describe, it, expect } from "vitest";
import { createCodeGenerator } from "./code-generator";

describe("createCodeGenerator", () => {
  it("generates a code of the default length (7)", () => {
    const gen = createCodeGenerator();
    expect(gen.generate()).toHaveLength(7);
  });

  it("respects a custom length", () => {
    const gen = createCodeGenerator({ length: 10 });
    expect(gen.generate()).toHaveLength(10);
  });

  it("only uses characters from the configured alphabet", () => {
    const gen = createCodeGenerator({ alphabet: "abc", length: 20 });
    expect(gen.generate()).toMatch(/^[abc]{20}$/);
  });

  it("produces distinct codes across many calls (no tiny keyspace)", () => {
    const gen = createCodeGenerator();
    const codes = new Set(Array.from({ length: 1000 }, () => gen.generate()));
    expect(codes.size).toBe(1000);
  });
});
