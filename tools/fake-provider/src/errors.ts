// OpenAI-shaped error responses.
import type { ServerResponse } from "node:http";

const TYPES: Record<number, string> = {
  401: "invalid_request_error",
  404: "invalid_request_error",
  405: "invalid_request_error",
  429: "rate_limit_error",
};

function typeFor(status: number): string {
  return TYPES[status] ?? (status >= 500 ? "server_error" : "invalid_request_error");
}

export function sendError(
  res: ServerResponse,
  status: number,
  message: string,
  headers: Record<string, string> = {},
): void {
  const body = JSON.stringify({
    error: { message, type: typeFor(status), param: null, code: null },
  });
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

// The error a `status` model option asks for; 429 also gets retry-after.
export function sendConfiguredError(res: ServerResponse, status: number): void {
  const headers = status === 429 ? { "retry-after": "1" } : {};
  sendError(
    res,
    status,
    `Fake provider error ${status} (requested via the model string).`,
    headers,
  );
}
