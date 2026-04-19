import { describe, expect, it } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { EnvEncryptionKey } from '../env-encryption-key';

function fixtureKey(): string {
  return randomBytes(32).toString('base64');
}

describe('EnvEncryptionKey', () => {
  it('roundtrips plaintext through encrypt → decrypt', async () => {
    const key = new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: fixtureKey() } });
    const plain = 'sf-access-token-00Dxx!yyy';
    const ct = await key.encrypt(plain);
    expect(ct).not.toBe(plain);
    expect(await key.decrypt(ct)).toBe(plain);
  });

  it('produces different ciphertexts for the same plaintext (nonce randomness)', async () => {
    const key = new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: fixtureKey() } });
    const ct1 = await key.encrypt('same-input');
    const ct2 = await key.encrypt('same-input');
    expect(ct1).not.toBe(ct2);
    // But both decrypt back to the same thing
    expect(await key.decrypt(ct1)).toBe('same-input');
    expect(await key.decrypt(ct2)).toBe('same-input');
  });

  it('rejects tampered ciphertext via auth tag', async () => {
    const key = new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: fixtureKey() } });
    const ct = await key.encrypt('protected');
    // Flip a byte in the middle to simulate tampering
    const buf = Buffer.from(ct, 'base64');
    buf[20] = buf[20] ^ 0xff;
    const tampered = buf.toString('base64');
    await expect(key.decrypt(tampered)).rejects.toThrow();
  });

  it('rejects ciphertext shorter than nonce+tag framing', async () => {
    const key = new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: fixtureKey() } });
    await expect(key.decrypt(Buffer.from('short').toString('base64'))).rejects.toThrow(
      /too short/,
    );
  });

  it('rejects decryption with a different key', async () => {
    const ct = await new EnvEncryptionKey({
      env: { TOKEN_ENCRYPTION_KEY: fixtureKey() },
    }).encrypt('secret');
    const other = new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: fixtureKey() } });
    await expect(other.decrypt(ct)).rejects.toThrow();
  });

  it('throws at construction when TOKEN_ENCRYPTION_KEY is missing', () => {
    expect(() => new EnvEncryptionKey({ env: {} })).toThrow(
      /TOKEN_ENCRYPTION_KEY is not set/,
    );
  });

  it('throws when key decodes to wrong length', () => {
    const shortKey = Buffer.from('only 16 bytes 00').toString('base64');
    expect(
      () => new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: shortKey } }),
    ).toThrow(/32 bytes/);
  });

  it('handles empty string plaintext', async () => {
    const key = new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: fixtureKey() } });
    const ct = await key.encrypt('');
    expect(await key.decrypt(ct)).toBe('');
  });

  it('handles UTF-8 plaintext including non-ASCII', async () => {
    const key = new EnvEncryptionKey({ env: { TOKEN_ENCRYPTION_KEY: fixtureKey() } });
    const plain = 'héllo 🌍 refresh-token';
    expect(await key.decrypt(await key.encrypt(plain))).toBe(plain);
  });
});
