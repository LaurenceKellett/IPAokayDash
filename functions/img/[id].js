/**
 * GET /img/:id         the photo, as uploaded to Notion
 * GET /img/:id?small   the small preview the camera saved inside it, about 10 KB
 *
 * Streams a cached beer photo out of R2 (env.DASH_IMAGES). Images are
 * populated during /api/sync — this route never talks to Notion.
 */
export async function onRequestGet({ env, params, request }) {
  const key = `beer/${params.id}`;

  if (new URL(request.url).searchParams.has('small')) {
    // The preview sits near the start of the file, so there is no need to read the rest.
    const head = await env.DASH_IMAGES.get(key, { range: { offset: 0, length: 65536 } });
    if (!head) return new Response('Not found', { status: 404 });
    const small = preview(new Uint8Array(await head.arrayBuffer()));
    if (small) return new Response(small, { headers: headers('image/jpeg') });
    // No preview inside: these are the older exports, which are already small.
  }

  const obj = await env.DASH_IMAGES.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(obj.body, { headers: headers(obj.httpMetadata?.contentType || 'image/jpeg') });
}

const headers = type => ({
  'Content-Type': type,
  'Cache-Control': 'public, max-age=31536000, immutable',
});

/** The JPEG held in a photo's EXIF data, or null. */
export function preview(bytes) {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (v.getUint16(0) !== 0xffd8) return null;
    for (let p = 2; v.getUint8(p) === 0xff; p += 2 + v.getUint16(p + 2)) {
      if (v.getUint8(p + 1) !== 0xe1 || v.getUint32(p + 4) !== 0x45786966) continue; // "Exif"
      const tiff = p + 10, le = v.getUint16(tiff) === 0x4949;
      const u16 = o => v.getUint16(tiff + o, le), u32 = o => v.getUint32(tiff + o, le);
      const tags = dir => {
        const found = {};
        for (let i = 0, n = u16(dir); i < n; i++) {
          const at = dir + 2 + i * 12;
          found[u16(at)] = u16(at + 2) === 3 ? u16(at + 8) : u32(at + 8);
        }
        return found;
      };
      const main = u32(4), next = u32(main + 2 + u16(main) * 12);
      if (!next) return null;
      const turn = tags(main)[0x0112] || 1, { 0x0201: start, 0x0202: length } = tags(next);
      const jpeg = bytes.subarray(tiff + start, tiff + start + length);
      if (!length || jpeg.length !== length || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
      // The preview does not say which way up it is, so pass on what the photo says.
      const exif = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 42, 0, 8, 0, 0, 0,
        1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0];
      const out = new Uint8Array(length + exif.length);
      out.set([0xff, 0xd8]); out.set(exif, 2); out.set(jpeg.subarray(2), 2 + exif.length);
      return out;
    }
  } catch { /* cut short or not laid out as expected: use the photo itself */ }
  return null;
}
