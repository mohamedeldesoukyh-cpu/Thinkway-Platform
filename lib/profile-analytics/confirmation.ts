import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

type Confirmation = { id: string; actor: string; account: string; identifier: string; platformId: string; environment: string; expires: number; period: string; baseSnapshot: string | null; maxUnits: 0 | 1 };
type Binding = Omit<Confirmation, "id" | "expires" | "period" | "baseSnapshot" | "maxUnits">;

function secret() {
  const value = process.env.PHYLLO_CONFIRMATION_SECRET ?? "";
  return value.length >= 32 ? value : null;
}

export function signConfirmation(binding: Binding, period: string, baseSnapshot: string | null, maxUnits: 0 | 1) {
  const key = secret();
  if (!key) return null;
  const token = Buffer.from(JSON.stringify({ ...binding, period, baseSnapshot, maxUnits, id: randomUUID(), expires: Date.now() + 300_000 })).toString("base64url");
  return token + "." + createHmac("sha256", key).update(token).digest("base64url");
}

export function verifyConfirmation(signed: unknown, binding: Binding): Confirmation | null {
  const key = secret();
  if (!key || typeof signed !== "string" || signed.length > 2048) return null;
  const [token, signature, extra] = signed.split(".");
  if (!token || !signature || extra !== undefined) return null;
  const expected = createHmac("sha256", key).update(token).digest();
  const received = Buffer.from(signature, "base64url");
  if (received.length !== expected.length || !timingSafeEqual(expected, received)) return null;
  try {
    const claim = JSON.parse(Buffer.from(token, "base64url").toString()) as Confirmation;
    return claim.expires > Date.now()
      && (claim.maxUnits === 0 || claim.maxUnits === 1)
      && (Object.keys(binding) as Array<keyof Binding>).every(key => binding[key] === claim[key]) ? claim : null;
  } catch {
    return null;
  }
}
