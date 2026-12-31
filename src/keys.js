// Unlock key generation.
// Format: MM-XXXX-XXXX-XXXX-XXXX — 16 chars drawn from a 31-symbol
// alphabet with ambiguous characters removed (no I, L, O, 0, 1).
// Entropy: 16 * log2(31) ≈ 79 bits — unguessable at any realistic rate.

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateUnlockKey() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const groups = [];
  for (let g = 0; g < 4; g++) {
    let s = '';
    for (let i = 0; i < 4; i++) {
      s += ALPHABET[bytes[g * 4 + i] % ALPHABET.length];
    }
    groups.push(s);
  }
  return 'MM-' + groups.join('-');
}

export function isValidKeyFormat(k) {
  return /^MM-[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(String(k || ''));
}
