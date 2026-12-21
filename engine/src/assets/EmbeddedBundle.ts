/**
 * Release builds without a server. Two forms, both answered on EMBEDDED_BASE so the asset provider stays the same:
 * - single page: export_vN.zip as base64 inside the page (element #embedded-bundle);
 * - release folder: data packs (pipeline/android/make_packs.py). data/index.js says which pack holds each file;
 *   a pack (a zip as base64 in a <script> file) is loaded by a script tag the first time one of its files is asked
 *   for. Script tags work from file://, in the Android app's assets and over HTTP, where fetch() of neighbouring
 *   files does not. The shared pack stays; of the level packs only the last MAX_LEVEL_PACKS used are kept.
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

interface PackIndex {
  format: number;
  packs: Record<string, { src: string; bytes: number; files: number }>;
  files: Record<string, string>;
}

interface LoadedPack {
  data: Uint8Array<ArrayBuffer>;
  entries: Map<string, ZipEntry>;
}

type PackWindow = Window & {
  __drakanPackIndex?: PackIndex;
  __drakanPack?: (name: string, base64: string) => void;
};

const MAX_LEVEL_PACKS = 2;

function mimeOf(name: string): Record<string, string> {
  return { 'content-type': MIME[name.slice(name.lastIndexOf('.') + 1)] ?? 'application/octet-stream' };
}

async function answer(data: Uint8Array<ArrayBuffer>, entry: ZipEntry, name: string): Promise<Response> {
  const packed = new Blob([data.subarray(entry.start, entry.start + entry.size)]);
  const body = entry.method === 0
    ? packed.stream()
    : packed.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(await new Response(body).arrayBuffer(), { status: 200, headers: mimeOf(name) });
}

function installPackedBundle(index: PackIndex): string {
  const win = window as PackWindow;
  const loaded = new Map<string, LoadedPack>();
  const loading = new Map<string, Promise<LoadedPack | null>>();
  const waiting = new Map<string, (pack: LoadedPack) => void>();
  const scripts = new Map<string, HTMLScriptElement>();
  const recent: string[] = []; // level packs, least recently used first

  win.__drakanPack = (name: string, base64: string): void => {
    const data = decodeBase64(base64);
    const pack = { data, entries: readDirectory(data) };
    loaded.set(name, pack);
    waiting.get(name)?.(pack);
    waiting.delete(name);
  };

  const use = (name: string): void => {
    if (name === 'shared') {
      return;
    }
    const at = recent.indexOf(name);
    if (at >= 0) {
      recent.splice(at, 1);
    }
    recent.push(name);
    while (recent.length > MAX_LEVEL_PACKS) {
      const old = recent.shift() as string;
      loaded.delete(old); // its bytes go once nothing reads them any more
      scripts.get(old)?.remove();
      scripts.delete(old);
    }
  };

  const ensure = (name: string): Promise<LoadedPack | null> => {
    const ready = loaded.get(name);
    if (ready) {
      use(name);
      return Promise.resolve(ready);
    }
    const running = loading.get(name);
    if (running) {
      return running;
    }
    const info = index.packs[name];
    const promise = new Promise<LoadedPack | null>((resolve) => {
      if (!info) {
        resolve(null);
        return;
      }
      waiting.set(name, resolve);
      const script = document.createElement('script');
      script.src = info.src;
      script.onerror = () => {
        waiting.delete(name);
        resolve(null);
      };
      scripts.set(name, script);
      document.head.appendChild(script);
    }).then((pack) => {
      loading.delete(name);
      if (pack) {
        use(name);
      }
      return pack;
    });
    loading.set(name, promise);
    return promise;
  };

  const prefix = `${EMBEDDED_BASE}export/`;
  const networkFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(EMBEDDED_BASE)) {
      return networkFetch(input, init);
    }
    const name = url.startsWith(prefix) ? url.slice(prefix.length) : '';
    const packName = name ? index.files[name] : undefined;
    if (!packName) {
      return new Response(null, { status: 404 });
    }
    if (init?.method === 'HEAD') {
      return new Response(null, { status: 200, headers: mimeOf(name) });
    }
    const pack = await ensure(packName);
    const entry = pack?.entries.get(name);
    if (!pack || !entry) {
      return new Response(null, { status: 404 });
    }
    return answer(pack.data, entry, name);
  };
  return EMBEDDED_BASE;
}

/** Returns the asset base URL for release builds (single page or data packs), or undefined for normal builds. */
export function installEmbeddedBundle(): string | undefined {
  const index = (window as PackWindow).__drakanPackIndex;
  if (index && index.format === 1) {
    return installPackedBundle(index);
  }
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
    if (init?.method === 'HEAD') {
      return new Response(null, { status: 200, headers: mimeOf(name) });
    }
    return answer(data, entry, name);
  };
  return EMBEDDED_BASE;
}
