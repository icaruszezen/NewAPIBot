import crypto from "node:crypto";

// PKCS#8 DER prefix for a raw 32-byte Ed25519 private key seed (RFC 8410)
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

export interface QQEd25519KeyPair {
  seed: Buffer;
  privateKey: crypto.KeyObject;
  publicKey: crypto.KeyObject;
  publicKeyHex: string;
}

/**
 * Derives the Ed25519 keypair from QQ Bot AppSecret per official API v2 spec:
 * repeat secret until >= 32 bytes, then take first 32 bytes as Ed25519 seed.
 */
export function deriveQQEd25519KeyPair(botSecret: string): QQEd25519KeyPair {
  if (!botSecret) {
    throw new Error("Bot AppSecret cannot be empty");
  }

  let seedStr = botSecret;
  while (Buffer.byteLength(seedStr, "utf8") < 32) {
    seedStr += seedStr;
  }
  const seed = Buffer.from(seedStr, "utf8").subarray(0, 32);

  const privateKey = crypto.createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]),
    format: "der",
    type: "pkcs8",
  });
  const publicKey = crypto.createPublicKey(privateKey);
  const spki = publicKey.export({ format: "der", type: "spki" });
  const publicKeyRaw = spki.subarray(spki.length - 32);

  return {
    seed,
    privateKey,
    publicKey,
    publicKeyHex: publicKeyRaw.toString("hex"),
  };
}

/**
 * Computes response signature for QQ Webhook callback URL validation (OpCode 13):
 * signature = hex(ed25519.Sign(privateKey, event_ts + plain_token))
 */
export function signQQCallbackValidation(
  botSecret: string,
  eventTs: string,
  plainToken: string,
): { plain_token: string; signature: string } {
  const { privateKey } = deriveQQEd25519KeyPair(botSecret);
  const msg = Buffer.concat([Buffer.from(eventTs, "utf8"), Buffer.from(plainToken, "utf8")]);
  const signature = crypto.sign(null, msg, privateKey).toString("hex");
  return {
    plain_token: plainToken,
    signature,
  };
}

/**
 * Signs an arbitrary webhook payload using the QQ Bot Ed25519 scheme
 * (used for admin self-test diagnostics and unit tests).
 */
export function signQQWebhookPayload(
  botSecret: string,
  timestamp: string,
  rawBody: Buffer | string,
): string {
  const { privateKey } = deriveQQEd25519KeyPair(botSecret);
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
  const msg = Buffer.concat([Buffer.from(timestamp, "utf8"), bodyBuf]);
  return crypto.sign(null, msg, privateKey).toString("hex");
}

/**
 * Verifies X-Signature-Ed25519 & X-Signature-Timestamp headers on incoming
 * QQ Bot Webhook requests per official API v2 security specification.
 */
export function verifyQQWebhookSignature(
  botSecret: string,
  timestamp: string | undefined,
  rawBody: Buffer,
  signatureHex: string | undefined,
): boolean {
  if (!timestamp || !signatureHex) {
    return false;
  }

  if (!/^[0-9a-fA-F]{128}$/.test(signatureHex)) {
    return false;
  }

  const sig = Buffer.from(signatureHex, "hex");
  if (sig.length !== 64 || (sig[63] & 224) !== 0) {
    return false;
  }

  try {
    const { publicKey } = deriveQQEd25519KeyPair(botSecret);
    const msg = Buffer.concat([Buffer.from(timestamp, "utf8"), rawBody]);
    return crypto.verify(null, msg, publicKey, sig);
  } catch {
    return false;
  }
}
