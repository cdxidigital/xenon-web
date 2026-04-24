/**
 * Web Crypto helpers for Xenon Messenger E2E encryption.
 * - Each user has an RSA-OAEP-SHA256 2048-bit keypair.
 * - Messages are hybrid-encrypted: a random AES-256-GCM session key encrypts the plaintext,
 *   then the AES key is encrypted with each recipient's RSA public key.
 * - Private key is stored in localStorage as PKCS8 base64. It never leaves the client.
 */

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

export async function generateKeypair() {
  const pair = await crypto.subtle.generateKey(
    { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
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
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

/** Encrypt plaintext string for a set of recipients.
 * @param {string} plaintext
 * @param {Array<{id: string, public_key: string}>} recipients
 * @returns {{ciphertext: string, iv: string, encrypted_keys: Object<string,string>}}
 */
export async function encryptForRecipients(plaintext, recipients) {
  const aesKey = await randomAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ptBytes = new TextEncoder().encode(plaintext);
  const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, ptBytes);
  const rawAes = await crypto.subtle.exportKey("raw", aesKey);
  const encrypted_keys = {};
  for (const r of recipients) {
    try {
      const pub = await importPublicKey(r.public_key);
      const wrapped = await crypto.subtle.encrypt(RSA_ALGO, pub, rawAes);
      encrypted_keys[r.id] = b64.enc(wrapped);
    } catch (e) {
      console.error("Failed to wrap key for", r.id, e);
      encrypted_keys[r.id] = "";
    }
  }
  return {
    ciphertext: b64.enc(ctBuf),
    iv: b64.enc(iv.buffer),
    encrypted_keys,
  };
}

/** Encrypt a binary blob (already bytes) for recipients. Returns the same structure. */
export async function encryptBytesForRecipients(bytes, recipients) {
  const aesKey = await randomAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, bytes);
  const rawAes = await crypto.subtle.exportKey("raw", aesKey);
  const encrypted_keys = {};
  for (const r of recipients) {
    const pub = await importPublicKey(r.public_key);
    const wrapped = await crypto.subtle.encrypt(RSA_ALGO, pub, rawAes);
    encrypted_keys[r.id] = b64.enc(wrapped);
  }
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
 * Safety number: a stable 60-digit code that is identical on both sides of a DM
 * when neither party has been tampered with. Computed as SHA-256 over the two
 * public keys sorted lexicographically, rendered as 12 groups of 5 digits.
 */
export async function conversationSafetyNumber(pub1B64, pub2B64) {
  const [a, b] = [pub1B64, pub2B64].sort();
  const concat = new Uint8Array([...b64.dec(a), ...b64.dec(b)]);
  let hash = await crypto.subtle.digest("SHA-256", concat);
  // Stretch: iterate SHA-256 a few times for standardness
  for (let i = 0; i < 4; i++) hash = await crypto.subtle.digest("SHA-256", hash);
  const bytes = new Uint8Array(hash);
  // Convert every 4 bytes into a 5-digit decimal group
  const groups = [];
  for (let i = 0; i < 12; i++) {
    const slice = bytes.slice(i * 2, i * 2 + 4); // 4 bytes per group
    const n =
      (slice[0] << 24) | (slice[1] << 16) | (slice[2] << 8) | (slice[3] || 0);
    const five = (n >>> 0) % 100000;
    groups.push(String(five).padStart(5, "0"));
  }
  return groups.join(" ");
}
