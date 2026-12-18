import { webcrypto } from "node:crypto";

const subject = process.argv[2];
if (!subject || !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/.test(subject)) {
  throw new Error("Usage: node scripts/gen-vapid.mjs mailto:address@example.com");
}
const { privateKey, publicKey } = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const { d } = await webcrypto.subtle.exportKey("jwk", privateKey);
const publicBytes = await webcrypto.subtle.exportKey("raw", publicKey);
process.stdout.write(JSON.stringify({
  VAPID_PUBLIC_KEY: Buffer.from(publicBytes).toString("base64url"),
  VAPID_PRIVATE_KEY: d,
  VAPID_SUBJECT: subject,
}, null, 2) + "\n");
