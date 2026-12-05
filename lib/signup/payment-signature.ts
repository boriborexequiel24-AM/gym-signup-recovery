import { createHmac, timingSafeEqual } from "node:crypto";

// The payment provider signs every webhook with a shared secret, so nobody can
// fake a "payment succeeded" call. Stripe does the same with its own header;
// this demo uses a plain HMAC of the body.

export function signBody(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

export function hasValidSignature(body: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = Buffer.from(signBody(body, secret), "hex");
  const given = Buffer.from(signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
