// Request checks and JSON responses shared by the reader API.

/** One client per IPv4 address or IPv6 /64, the block a single connection usually holds. */
/** One home connection owns many IPv6 addresses, so limits count the shared first half. */
export function addressKey(address: string) {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head, tail] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap =
    tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(gap).fill("0"), ...right]
    .slice(0, 4)
    .map((part) => part.replace(/^0+(?=.)/, ""))
    .join(":");
}

/** The visitor address the web proxy forwards, if it looks like one. */
export const forwarded = (req: Request) => {
  const value = req.headers.get("x-reader-client-ip");
  return value && /^[0-9a-fA-F.:]{2,45}$/.test(value) ? value : null;
};

export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const fail = (status: number, message: string): never => {
  throw new Failure(status, message);
};

export const text = (x: unknown, max: number) =>
  typeof x === "string" && x.length <= max
    ? x
    : fail(400, "Check the supplied details.");

export const uuid = (x: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
