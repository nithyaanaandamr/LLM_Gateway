import { describe, expect, it } from "vitest";
import { parsePort } from "./port.ts";

describe("parsePort", () => {
  it("defaults to 4010 when unset", () => {
    expect(parsePort(undefined)).toBe(4010);
  });

  it.each([
    ["1", 1],
    ["4010", 4010],
    ["0080", 80],
    ["65535", 65535],
  ])("accepts %s", (raw, expected) => {
    expect(parsePort(raw)).toBe(expected);
  });

  it.each(["", "  ", "0x10", "1e3", "+5", "1.5", "-1", "abc", " 80", "0", "65536", "70000"])(
    "rejects %j and names the value",
    (raw) => {
      expect(() => parsePort(raw)).toThrow(`"${raw}"`);
    },
  );
});
