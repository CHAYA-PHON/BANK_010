/**
 * Cryptographic helpers for generating & hashing External AI Access Tokens
 * in the browser without storing raw secrets in Firestore.
 */

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateRawAIToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `fai_${hex}`;
}

export function maskAIToken(rawToken: string): string {
  if (rawToken.length <= 14) return rawToken;
  return `${rawToken.slice(0, 10)}...${rawToken.slice(-6)}`;
}
