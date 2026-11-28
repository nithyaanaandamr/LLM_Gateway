import { describe, expect, it } from "vitest";
import { baseUrl } from "./url.ts";

describe("baseUrl", () => {
  it("leaves IPv4 and names as they are", () => {
    expect(baseUrl("127.0.0.1", 4010)).toBe("http://127.0.0.1:4010");
    expect(baseUrl("localhost", 80)).toBe("http://localhost:80");
  });

  it("brackets IPv6 hosts into a valid URL", () => {
    expect(baseUrl("::1", 4010)).toBe("http://[::1]:4010");
    expect(new URL(baseUrl("::1", 4010)).port).toBe("4010");
  });
});
