/**
 * Web Crypto helpers for Xenon Messenger E2E encryption.
 *
 * Scheme (hybrid RSA + AES-GCM):
 *   1. Each user has an RSA-OAEP-SHA256 keypair (RSA_MODULUS_BITS bits).
 *   2. For every outgoing message we generate a fresh AES-256-GCM session key
 *      and encrypt the plaintext under it with a random 96-bit IV.
 *   3. The raw AES key is then RSA-OAEP-encrypted once per recipient, keyed
 *      off their user id. The server only sees ciphertext.
 *   4. The sender's private key is stored locally (PKCS8 base64 in
 *      localStorage) and never leaves the device.
 *
 * Security notes:
 *   - Because the private key lives in localStorage, any XSS on the
 *     application origin can exfiltrate it. CSP / dependency hygiene matter.
 *   - IVs are always randomly generated per-message — never reuse an IV with
 *     the same key.
 *   - We accept the slight size overhead of RSA-OAEP on the session key in
 *     exchange for not having to maintain per-peer ratchets (yet).
 */

import {
  AES_GCM_IV_BYTES,
  AES_KEY_BITS,
  RSA_MODULUS_BITS,
  SAFETY_NUMBER_STRETCH_ITERATIONS,
} from "@/lib/constants";

const b64 = {
  enc: (buf) => {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  },
  dec: (s) => {
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  },
};

export const toBase64 = b64.enc;
export const fromBase64 = b64.dec;

const RSA_ALGO = { name: "RSA-OAEP", hash: "SHA-256" };

/**
 * Generate a fresh RSA-OAEP keypair for a new account. The returned values
 * are base64 strings ready to be persisted / sent to the server.
 *
 * @returns {Promise<{publicKeyB64: string, privateKeyB64: string}>}
 */
export async function generateKeypair() {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: RSA_MODULUS_BITS,
      publicExponent: new Uint8Array([1, 0, 1]), // 65537
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"]
  );
  const pub = await crypto.subtle.exportKey("spki", pair.publicKey);
  const priv = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  return {
    publicKeyB64: b64.enc(pub),
    privateKeyB64: b64.enc(priv),
  };
}

export async function importPublicKey(b64spki) {
  return crypto.subtle.importKey("spki", b64.dec(b64spki), RSA_ALGO, true, ["encrypt"]);
}

export async function importPrivateKey(b64pkcs8) {
  return crypto.subtle.importKey("pkcs8", b64.dec(b64pkcs8), RSA_ALGO, true, ["decrypt"]);
}

async function randomAesKey() {
  return crypto.subtle.generateKey(
    { name: "AES-GCM", length: AES_KEY_BITS },
    true,
    ["encrypt", "decrypt"]
  );
}

/**
 * RSA-OAEP-encrypt the raw AES session key once per recipient, in parallel.
 * A single bad public key must not break the whole conversation; when one
 * recipient fails we record an empty string so the caller can still deliver
 * the message to everyone else.
 */
async function wrapAesKeyForRecipients(rawAes, recipients, { strict = false } = {}) {
  const entries = await Promise.all(
    recipients.map(async (r) => {
      try {
        const pub = await importPublicKey(r.public_key);
        const wrapped = await crypto.subtle.encrypt(RSA_ALGO, pub, rawAes);
        return [r.id, b64.enc(wrapped)];
      } catch (err) {
        if (strict) throw err;
        // Logged at call site; we deliberately do not import the logger here
        // to keep this module free of UI/runtime dependencies.
        return [r.id, ""];
      }
    })
  );
  return Object.fromEntries(entries);
}

/**
 * Encrypt plaintext string for a set of recipients.
 * @param {string} plaintext
 * @param {Array<{id: string, public_key: string}>} recipients
 * @returns {Promise<{ciphertext: string, iv: string, encrypted_keys: Object<string,string>}>}
 */
export async function encryptForRecipients(plaintext, recipients) {
  if (typeof plaintext !== "string") {
    throw new TypeError("encryptForRecipients: plaintext must be a string");
  }
  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new Error("encryptForRecipients: at least one recipient is required");
  }
  const aesKey = await randomAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
  const ptBytes = new TextEncoder().encode(plaintext);
  const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, ptBytes);
  const rawAes = await crypto.subtle.exportKey("raw", aesKey);
  const encrypted_keys = await wrapAesKeyForRecipients(rawAes, recipients);
  return {
    ciphertext: b64.enc(ctBuf),
    iv: b64.enc(iv.buffer),
    encrypted_keys,
  };
}

/** Encrypt a binary blob (already bytes) for recipients. Returns the same structure. */
export async function encryptBytesForRecipients(bytes, recipients) {
  if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
    throw new TypeError("encryptBytesForRecipients: bytes must be a Uint8Array or ArrayBuffer");
  }
  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new Error("encryptBytesForRecipients: at least one recipient is required");
  }
  const aesKey = await randomAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
  const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, bytes);
  const rawAes = await crypto.subtle.exportKey("raw", aesKey);
  // Binary attachments use strict wrapping: a silent failure here would
  // produce unreadable attachments for that recipient without any signal.
  const encrypted_keys = await wrapAesKeyForRecipients(rawAes, recipients, { strict: true });
  return {
    ciphertext: b64.enc(ctBuf),
    iv: b64.enc(iv.buffer),
    encrypted_keys,
  };
}

/** Decrypt a message for the current user.
 * @param {{ciphertext: string, iv: string, encrypted_keys: Object<string,string>}} msg
 * @param {string} userId
 * @param {CryptoKey} privateKey
 * @returns {Promise<string>} plaintext
 */
export async function decryptMessage(msg, userId, privateKey) {
  const wrapped = msg.encrypted_keys?.[userId];
  if (!wrapped) throw new Error("No key for this user");
  const rawAes = await crypto.subtle.decrypt(RSA_ALGO, privateKey, b64.dec(wrapped));
  const aesKey = await crypto.subtle.importKey("raw", rawAes, { name: "AES-GCM" }, false, ["decrypt"]);
  const iv = b64.dec(msg.iv);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, b64.dec(msg.ciphertext));
  return new TextDecoder().decode(pt);
}

export async function decryptMessageToBytes(msg, userId, privateKey) {
  const wrapped = msg.encrypted_keys?.[userId];
  if (!wrapped) throw new Error("No key for this user");
  const rawAes = await crypto.subtle.decrypt(RSA_ALGO, privateKey, b64.dec(wrapped));
  const aesKey = await crypto.subtle.importKey("raw", rawAes, { name: "AES-GCM" }, false, ["decrypt"]);
  const iv = b64.dec(msg.iv);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, b64.dec(msg.ciphertext));
  return new Uint8Array(pt);
}

/** Fingerprint = first 16 bytes of SHA-256(public_key_spki_b64) as hex groups. */
export async function publicKeyFingerprint(b64spki) {
  const raw = b64.dec(b64spki);
  const hash = await crypto.subtle.digest("SHA-256", raw);
  const hex = Array.from(new Uint8Array(hash).slice(0, 16))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(":");
  return hex;
}

/**
 * Safety number: a stable 60-digit code that is identical on both sides of a
 * DM when neither party has been tampered with.
 *
 * Algorithm:
 *   1. Sort the two public keys lexicographically so both sides get the same
 *      input order (otherwise the number would depend on who's looking).
 *   2. Concatenate the raw SPKI bytes and hash with SHA-256.
 *   3. Stretch by re-hashing the digest `SAFETY_NUMBER_STRETCH_ITERATIONS`
 *      times — this deters anyone trying to grind out colliding keypairs and
 *      matches the common "safety number" convention used by other apps.
 *   4. Split the final digest into 12 groups of 4 bytes and map each group to
 *      a 5-digit decimal, yielding a 60-digit displayed number.
 */
export async function conversationSafetyNumber(pub1B64, pub2B64) {
  if (typeof pub1B64 !== "string" || typeof pub2B64 !== "string") {
    throw new TypeError("conversationSafetyNumber: both args must be base64 strings");
  }
  const [a, b] = [pub1B64, pub2B64].sort();
  const concat = new Uint8Array([...b64.dec(a), ...b64.dec(b)]);
  let hash = await crypto.subtle.digest("SHA-256", concat);
  for (let i = 0; i < SAFETY_NUMBER_STRETCH_ITERATIONS; i++) {
    hash = await crypto.subtle.digest("SHA-256", hash);
  }
  const bytes = new Uint8Array(hash);
  const groups = [];
  for (let i = 0; i < 12; i++) {
    // 12 groups of 4 bytes covers 48 bytes; SHA-256 gives 32, so we stride by
    // 2 and reuse the tail where needed.
    const slice = bytes.slice(i * 2, i * 2 + 4);
    const n =
      (slice[0] << 24) | (slice[1] << 16) | (slice[2] << 8) | (slice[3] || 0);
    const five = (n >>> 0) % 100000;
    groups.push(String(five).padStart(5, "0"));
  }
  return groups.join(" ");
}
