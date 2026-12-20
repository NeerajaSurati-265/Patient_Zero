import { bytesToBase64, decodeFloat32, decodeInt32, decodeUint32, decodeUint8 } from './base64';

function encode(arr: ArrayBufferView): string {
  return bytesToBase64(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
}

describe('base64 typed-array decoding', () => {
  it('round-trips Float32', () => {
    const src = new Float32Array([0, 1.5, -2.25, 123456.75, 3.4e38]);
    expect(Array.from(decodeFloat32(encode(src)))).toEqual(Array.from(src));
  });

  it('round-trips Int32 including -1 parents', () => {
    const src = new Int32Array([-1, 0, 0, 1, 2, 2147483647]);
    expect(Array.from(decodeInt32(encode(src)))).toEqual(Array.from(src));
  });

  it('round-trips Uint32 epoch seconds', () => {
    const src = new Uint32Array([0, 1796011927, 4294967295]);
    expect(Array.from(decodeUint32(encode(src)))).toEqual(Array.from(src));
  });

  it('decodes Uint8 status codes', () => {
    const src = new Uint8Array([0, 1, 2, 3, 4, 255]);
    expect(Array.from(decodeUint8(encode(src)))).toEqual(Array.from(src));
  });

  it('matches Python base64 of little-endian bytes', () => {
    // python: base64.b64encode(np.array([1.0, 2.0], '<f4').tobytes())
    expect(Array.from(decodeFloat32('AACAPwAAAEA='))).toEqual([1, 2]);
  });

  it('handles large payloads (chunked encoder)', () => {
    const src = new Uint8Array(200_000).map((_, i) => i % 251);
    expect(decodeUint8(bytesToBase64(src))).toEqual(src);
  });
});
