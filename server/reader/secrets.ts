// Random tokens, digests and password hashing for the reader API.

export const encoder = new TextEncoder();

export const hex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(b))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");

const bytes = (s: string) =>
  new Uint8Array(s.match(/../g)!.map((x) => parseInt(x, 16)));

export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export const digest = async (s: string) =>
  hex(await crypto.subtle.digest("SHA-256", encoder.encode(s)));

/** Passwords are never stored, only a deliberately slow one-way scramble of them. */
export async function passwordHash(password: string, salt = token()) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: bytes(salt) },
    key,
    256,
  );
  return `pbkdf2-sha256$600000$${salt}$${hex(bits)}`;
}

export async function passwordMatches(password: string, encoded: string) {
  const parts = encoded.split("$");
  if (
    parts.length !== 4 ||
    parts[0] !== "pbkdf2-sha256" ||
    parts[1] !== "600000" ||
    !/^[0-9a-f]{64}$/.test(parts[2]) ||
    !/^[0-9a-f]{64}$/.test(parts[3])
  )
    return false;
  const result = await passwordHash(password, parts[2]);
  let diff = 0;
  for (let i = 0; i < result.length; i++)
    diff |= result.charCodeAt(i) ^ encoded.charCodeAt(i);
  return diff === 0;
}

export const dummy =
  "pbkdf2-sha256$600000$" + "0".repeat(64) + "$" + "0".repeat(64);
