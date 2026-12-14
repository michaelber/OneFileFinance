import { describe, it, expect } from 'vitest';
import { decryptData, encryptData, generateSaltHex, hashPassword } from '../crypto';

describe('crypto', () => {
  it('generates 32-char random hex salts', () => {
    const salt1 = generateSaltHex();
    const salt2 = generateSaltHex();
    expect(salt1).toMatch(/^[0-9a-f]{32}$/);
    expect(salt2).toMatch(/^[0-9a-f]{32}$/);
    expect(salt1).not.toBe(salt2);
  });

  it('hashes passwords deterministically with PBKDF2', async () => {
    const salt = generateSaltHex();
    const h1 = await hashPassword('secret-pass', salt);
    const h2 = await hashPassword('secret-pass', salt);
    const h3 = await hashPassword('different-pass', salt);

    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('encrypts and decrypts payloads including unicode and larger strings', async () => {
    const payload = JSON.stringify({ note: 'Bücher & € 123.45 🚀', items: 'x'.repeat(25000) });
    const encrypted = await encryptData(payload, 'correct-horse-battery-staple');

    expect(encrypted.startsWith('OFF_ENC::')).toBe(true);
    const decrypted = await decryptData(encrypted, 'correct-horse-battery-staple');
    expect(decrypted).toBe(payload);
  });

  it('fails verification when password is wrong or header is missing', async () => {
    const encrypted = await encryptData('hello', 'pass-1');
    await expect(decryptData(encrypted, 'wrong-pass')).rejects.toThrow('VERIFICATION_FAILED');
    await expect(decryptData('plain-json', 'pass-1')).rejects.toThrow('Not an encrypted file format');
  });
});
