import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export class SecretCipher {
  private readonly key: Buffer;

  constructor(keyMaterial: Buffer) {
    if (keyMaterial.length !== 32) {
      throw new Error("Encryption key must be exactly 32 bytes");
    }
    this.key = keyMaterial;
  }

  static fromConfig(dataDir: string, explicitKey?: string): SecretCipher {
    if (explicitKey && explicitKey.trim().length > 0) {
      const key = crypto.createHash("sha256").update(explicitKey.trim(), "utf8").digest();
      return new SecretCipher(key);
    }

    fs.mkdirSync(dataDir, { recursive: true });
    const keyFile = path.join(dataDir, ".master.key");
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, "utf8").trim();
      const buf = Buffer.from(hex, "hex");
      if (buf.length === 32) {
        return new SecretCipher(buf);
      }
    }

    const generated = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, generated.toString("hex"), { mode: 0o600 });
    return new SecretCipher(generated);
  }

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
  }

  decrypt(payload: string): string {
    const parts = payload.split(":");
    if (parts.length !== 4 || parts[0] !== "v1") {
      throw new Error("Unsupported encrypted secret format");
    }
    const [, ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      this.key,
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  }
}

export function maskSecret(secret: string): string {
  if (!secret) return "";
  if (secret.length <= 8) {
    return "••••••••";
  }
  return `${secret.slice(0, 4)}••••••••${secret.slice(-4)}`;
}
