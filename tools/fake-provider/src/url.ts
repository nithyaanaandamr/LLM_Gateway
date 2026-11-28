// Base URL for a listening server; IPv6 hosts need brackets.
export function baseUrl(host: string, port: number): string {
  const authority = host.includes(":") ? `[${host}]` : host;
  return `http://${authority}:${port}`;
}
