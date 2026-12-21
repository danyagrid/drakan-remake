/**
 * Single-file builds carry export_vN.zip as base64 inside the page, because a page opened from phone
 * storage cannot fetch neighbouring files. Requests to EMBEDDED_BASE are answered from that archive.
 */
const EMBEDDED_BASE = 'https://embedded.invalid/';
const ELEMENT_ID = 'embedded-bundle';

interface ZipEntry {
  method: number;
  start: number;
  size: number;
}

const MIME: Record<string, string> = {
  json: 'application/json',
  glb: 'model/gltf-binary',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  webm: 'video/webm',
  png: 'image/png',
};

function readDirectory(data: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) {
    end -= 1;
  }
  if (end < 0) {
    throw new Error('Embedded game data is damaged.');
  }
  const entries = new Map<string, ZipEntry>();
  const text = new TextDecoder();
  let p = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n -= 1) {
    const nameLen = view.getUint16(p + 28, true);
    const local = view.getUint32(p + 42, true);
    entries.set(text.decode(data.subarray(p + 46, p + 46 + nameLen)), {
      method: view.getUint16(p + 10, true),
      size: view.getUint32(p + 20, true),
      start: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
    });
    p += 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return entries;
}

function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

/** Returns the asset base URL for single-file builds, or undefined for normal builds. */
export function installEmbeddedBundle(): string | undefined {
  const element = document.getElementById(ELEMENT_ID);
  if (!element) {
    return undefined;
  }
  const data = decodeBase64((element.textContent ?? '').trim());
  element.remove();
  const entries = readDirectory(data);
  const prefix = `${EMBEDDED_BASE}export/`;
  const networkFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(EMBEDDED_BASE)) {
      return networkFetch(input, init);
    }
    const name = url.startsWith(prefix) ? url.slice(prefix.length) : '';
    const entry = entries.get(name);
    if (!entry) {
      return new Response(null, { status: 404 });
    }
    const headers = { 'content-type': MIME[name.slice(name.lastIndexOf('.') + 1)] ?? 'application/octet-stream' };
    if (init?.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }
    const packed = new Blob([data.subarray(entry.start, entry.start + entry.size)]);
    const body = entry.method === 0
      ? packed.stream()
      : packed.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(await new Response(body).arrayBuffer(), { status: 200, headers });
  };
  return EMBEDDED_BASE;
}
