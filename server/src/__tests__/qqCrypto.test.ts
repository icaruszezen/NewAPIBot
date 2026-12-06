import { describe, expect, it } from "vitest";
import {
  deriveQQEd25519KeyPair,
  signQQCallbackValidation,
  signQQWebhookPayload,
  verifyQQWebhookSignature,
} from "../qq/crypto.js";

describe("QQ Bot API v2 Ed25519 Crypto", () => {
  it("matches official QQ docs test vector for OpCode 13 callback validation", () => {
    // From https://bot.q.qq.com/wiki/develop/api-v2/dev-prepare/event-emit/webhook.html
    const secret = "DG5g3B4j9X2KOErG";
    const plainToken = "Arq0D5A61EgUu4OxUvOp";
    const eventTs = "1725442341";

    const result = signQQCallbackValidation(secret, eventTs, plainToken);
    expect(result.plain_token).toBe(plainToken);
    expect(result.signature).toBe(
      "87befc99c42c651b3aac0278e71ada338433ae26fcb24307bdc5ad38c1adc2d01bcfcadc0842edac85e85205028a1132afe09280305f13aa6909ffc2d652c706",
    );
  });

  it("matches official QQ docs test vector for Ed25519 key derivation and signature verification", () => {
    // From https://bot.q.qq.com/wiki/develop/api-v2/dev-prepare/interface-framework/sign.html
    const secret = "naOC0ocQE3shWLAfffVLB1rhYPG7";
    const { publicKeyHex } = deriveQQEd25519KeyPair(secret);
    const expectedPubBytes = Buffer.from([
      215, 195, 98, 254, 120, 174, 248, 31, 242, 50, 135, 180, 147, 98, 139, 93, 176, 42, 60, 79,
      227, 11, 33, 94, 77, 25, 96, 155, 93, 118, 103, 58,
    ]);
    expect(publicKeyHex).toBe(expectedPubBytes.toString("hex"));

    const body = '{\n  "op": 0,\n  "d": {},\n  "t": "GATEWAY_EVENT_NAME"\n}';
    const timestamp = "1725442341";
    const expectedSig =
      "865ad13a61752ca65e26bde6676459cd36cf1be609375b37bd62af366e1dc25a8dc789ba7f14e017ada3d554c671a911bfdf075ba54835b23391d509579ed002";

    expect(signQQWebhookPayload(secret, timestamp, body)).toBe(expectedSig);
    expect(verifyQQWebhookSignature(secret, timestamp, Buffer.from(body, "utf8"), expectedSig)).toBe(
      true,
    );
  });

  it("rejects tampered body, wrong timestamp, wrong secret, or malformed signatures", () => {
    const secret = "MyQQBotSecret123456";
    const timestamp = "1730000000";
    const rawBody = Buffer.from('{"op":0,"t":"C2C_MESSAGE_CREATE","d":{"content":"hi"}}', "utf8");
    const sig = signQQWebhookPayload(secret, timestamp, rawBody);

    expect(verifyQQWebhookSignature(secret, timestamp, rawBody, sig)).toBe(true);
    expect(verifyQQWebhookSignature(secret, "1730000001", rawBody, sig)).toBe(false);
    expect(
      verifyQQWebhookSignature(
        secret,
        timestamp,
        Buffer.from('{"op":0,"t":"C2C_MESSAGE_CREATE","d":{"content":"tampered"}}', "utf8"),
        sig,
      ),
    ).toBe(false);
    expect(verifyQQWebhookSignature("WrongSecret999999", timestamp, rawBody, sig)).toBe(false);
    expect(verifyQQWebhookSignature(secret, timestamp, rawBody, "not-hex")).toBe(false);
    expect(verifyQQWebhookSignature(secret, undefined, rawBody, sig)).toBe(false);
  });
});
