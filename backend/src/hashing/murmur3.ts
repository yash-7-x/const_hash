/**
 * Deterministic MurmurHash3 x86 32-bit.
 * FNV-1a clusters badly for sequential vnode labels such as "alpha#vn0" / "alpha#vn1".
 * MurmurHash3 avalanches those inputs across the 32-bit ring, which is required
 * for a usable consistent-hashing demonstration.
 */
export const RING_SIZE = 2 ** 32;

export type Hasher = (input: string) => number;

const encoder = new TextEncoder();

export function murmur3_32(input: string, seed = 0): number {
  const data = encoder.encode(input);
  const length = data.length;
  let h1 = seed >>> 0;
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  const blockCount = Math.floor(length / 4);

  for (let i = 0; i < blockCount; i += 1) {
    const offset = i * 4;
    let k1 =
      (data[offset] ?? 0) |
      ((data[offset + 1] ?? 0) << 8) |
      ((data[offset + 2] ?? 0) << 16) |
      ((data[offset + 3] ?? 0) << 24);

    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);

    h1 ^= k1;
    h1 = (h1 << 13) | (h1 >>> 19);
    h1 = (Math.imul(h1, 5) + 0xe6546b64) >>> 0;
  }

  const tail = blockCount * 4;
  let k1 = 0;
  switch (length & 3) {
    case 3:
      k1 ^= (data[tail + 2] ?? 0) << 16;
      k1 ^= (data[tail + 1] ?? 0) << 8;
      k1 ^= data[tail] ?? 0;
      break;
    case 2:
      k1 ^= (data[tail + 1] ?? 0) << 8;
      k1 ^= data[tail] ?? 0;
      break;
    case 1:
      k1 ^= data[tail] ?? 0;
      break;
    default:
      break;
  }

  if ((length & 3) !== 0) {
    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);
    h1 ^= k1;
  }

  h1 ^= length;
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;
  return h1 >>> 0;
}
