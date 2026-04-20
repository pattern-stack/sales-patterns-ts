/**
 * IEncryptionKey — token-at-rest encryption protocol.
 *
 * Hoisted from `src/shared/crypto/encryption-key.port.ts`. Same shape; the
 * move consolidates all auth-subsystem primitives under one namespace so the
 * upstream extraction to `@pattern-stack/codegen` is a clean rename.
 *
 * Ciphertexts are opaque strings. Implementations embed whatever framing
 * (nonce, auth tag, key version) is needed to decrypt — callers must not
 * inspect the ciphertext format.
 */
export interface IEncryptionKey {
  /**
   * Encrypt plaintext. Output is a self-contained string that includes
   * any nonce + auth tag the impl needs for decryption. Safe to persist.
   */
  encrypt(plaintext: string): Promise<string>;

  /**
   * Decrypt a ciphertext produced by this impl. Throws on tamper (auth tag
   * mismatch) or malformed input.
   */
  decrypt(ciphertext: string): Promise<string>;
}

/** DI token for the active IEncryptionKey implementation. */
export const ENCRYPTION_KEY = Symbol.for('ENCRYPTION_KEY');
