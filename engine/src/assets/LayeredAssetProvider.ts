import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetSourceInfo, ManifestData } from '../core/types';
import type { IAssetProvider } from './IAssetProvider';

const MAX_UNANSWERED = 5;
const VALID_ASSET_PATH = /^[a-z0-9_/\-.]+$/;

/** Waits before a request that broke off is sent again (ms). One lost level.json left the loading screen up for good. */
const RETRY_AFTER = [250, 1000, 2500];

/** Runs `get` again while the connection fails (fetch then throws a TypeError); an answer such as "not there" is final. */
async function overBadLine<T>(get: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i += 1) {
    try {
      return await get();
    } catch (err) {
      if (!(err instanceof TypeError) || i >= RETRY_AFTER.length) throw err;
      await new Promise((done) => setTimeout(done, RETRY_AFTER[i]));
    }
  }
}

export class LayeredAssetProvider implements IAssetProvider {
  private readonly baseUrl: string;
  private readonly layers: readonly string[];
  private readonly gltfLoader = new GLTFLoader();

  private readonly urlCache = new Map<string, string | null>();
  /** Files that got no answer: how often so far, and when they may be asked for again. */
  private readonly unanswered = new Map<string, { times: number; next: number }>();
  private readonly jsonCache = new Map<string, unknown>();
  private readonly gltfCache = new Map<string, Promise<GLTF | null>>();
  private readonly audioCache = new Map<string, Promise<AudioBuffer | null>>();
  private readonly warnedMissing = new Set<string>();

  private sourceInfo: AssetSourceInfo = {
    mode: 'MOCK MODE',
    exportVersion: 0,
    contractVersion: '1.1',
    label: 'MOCK MODE',
  };

  constructor(baseUrl: string = import.meta.env.BASE_URL ?? './') {
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    this.layers = [
      `${this.baseUrl}overrides/`,
      `${this.baseUrl}export/`,
      `${this.baseUrl}export-mock/`,
    ];
  }

  async init(): Promise<void> {
    const exportManifest = await this.tryFetchJson(`${this.baseUrl}export/manifest.json`);
    if (exportManifest && typeof exportManifest.contractVersion === 'string') {
      const version = typeof exportManifest.exportVersion === 'number' ? exportManifest.exportVersion : 1;
      this.sourceInfo = {
        mode: 'REAL EXPORT',
        exportVersion: version,
        contractVersion: exportManifest.contractVersion,
        label: `REAL EXPORT v${version}`,
      };
      this.urlCache.set('manifest.json', `${this.baseUrl}export/manifest.json`);
      this.jsonCache.set('manifest.json', exportManifest);
      return;
    }

    const mockManifest = await this.tryFetchJson(`${this.baseUrl}export-mock/manifest.json`);
    if (mockManifest && typeof mockManifest.contractVersion === 'string') {
      const version = typeof mockManifest.exportVersion === 'number' ? mockManifest.exportVersion : 1;
      this.sourceInfo = {
        mode: 'MOCK MODE',
        exportVersion: version,
        contractVersion: mockManifest.contractVersion,
        label: 'MOCK MODE',
      };
      this.urlCache.set('manifest.json', `${this.baseUrl}export-mock/manifest.json`);
      this.jsonCache.set('manifest.json', mockManifest);
      return;
    }

    this.warnOnce('manifest.json', 'Neither /export/manifest.json nor /export-mock/manifest.json could be loaded.');
  }

  getSourceInfo(): AssetSourceInfo {
    return this.sourceInfo;
  }

  normalizePath(path: string): string {
    const cleaned = path.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    if (!cleaned || cleaned.includes('..') || !VALID_ASSET_PATH.test(cleaned)) {
      throw new Error(`Invalid asset path "${path}" (must be lowercase ASCII [a-z0-9_/-.] with no "..").`);
    }
    return cleaned;
  }

  async resolveUrl(relativePath: string): Promise<string | null> {
    const normalized = this.normalizePath(relativePath);
    if (this.urlCache.has(normalized)) {
      return this.urlCache.get(normalized) ?? null;
    }

    const failed = this.unanswered.get(normalized);
    if (failed && performance.now() < failed.next) return null;

    let unanswered = false;
    for (let i = 0; i < this.layers.length; i += 1) {
      const candidate = `${this.layers[i]}${normalized}`;
      const found = await this.probeUrl(candidate);
      if (found) {
        this.urlCache.set(normalized, candidate);
        return candidate;
      }
      if (found === null) unanswered = true;
    }

    // Only a real "not there" is remembered: a request that failed once (a busy or restarting server) is asked again.
    // Never without end: each time it waits longer, and after five times without an answer the file counts as missing.
    const times = (failed?.times ?? 0) + 1;
    if (!unanswered || times >= MAX_UNANSWERED) {
      this.unanswered.delete(normalized);
      this.urlCache.set(normalized, null);
    } else {
      this.unanswered.set(normalized, { times, next: performance.now() + 250 * 4 ** (times - 1) });
    }
    return null;
  }

  async exists(relativePath: string): Promise<boolean> {
    return (await this.resolveUrl(relativePath)) !== null;
  }

  async loadJson<T>(relativePath: string): Promise<T | null> {
    const normalized = this.normalizePath(relativePath);
    if (this.jsonCache.has(normalized)) {
      return this.jsonCache.get(normalized) as T;
    }

    const url = await this.resolveUrl(normalized);
    if (!url) {
      this.warnOnce(normalized, `Optional JSON asset missing: ${normalized}`);
      return null;
    }

    try {
      return await overBadLine(async () => {
        const response = await fetch(url);
        if (!response.ok || this.isHtmlResponse(response)) {
          this.warnOnce(normalized, `Failed to load JSON asset (${response.status}): ${normalized}`);
          return null;
        }
        const data = (await response.json()) as T;
        this.jsonCache.set(normalized, data);
        return data;
      });
    } catch (err) {
      this.warnOnce(normalized, `Error parsing JSON asset "${normalized}": ${String(err)}`);
      return null;
    }
  }

  loadGltf(relativePath: string): Promise<GLTF | null> {
    const normalized = this.normalizePath(relativePath);
    const cached = this.gltfCache.get(normalized);
    if (cached) {
      return cached;
    }

    const promise = (async (): Promise<GLTF | null> => {
      const url = await this.resolveUrl(normalized);
      if (!url) {
        this.warnOnce(normalized, `Optional GLB model missing: ${normalized}`);
        return null;
      }
      try {
        return await overBadLine(() => this.gltfLoader.loadAsync(url));
      } catch (err) {
        this.warnOnce(normalized, `Failed to load GLB "${normalized}": ${String(err)}`);
        return null;
      }
    })();

    this.gltfCache.set(normalized, promise);
    return promise;
  }

  loadAudioBuffer(relativePath: string, audioContext: AudioContext): Promise<AudioBuffer | null> {
    const normalized = this.normalizePath(relativePath);
    const cached = this.audioCache.get(normalized);
    if (cached) {
      return cached;
    }

    const promise = (async (): Promise<AudioBuffer | null> => {
      const url = await this.resolveUrl(normalized);
      if (!url) {
        this.warnOnce(normalized, `Optional audio asset missing: ${normalized}`);
        return null;
      }
      try {
        const arrayBuffer = await overBadLine(async () => {
          const response = await fetch(url);
          if (response.ok && !this.isHtmlResponse(response)) return response.arrayBuffer();
          this.warnOnce(normalized, `Failed to fetch audio "${normalized}" (${response.status}).`);
          return null;
        });
        return arrayBuffer && (await audioContext.decodeAudioData(arrayBuffer));
      } catch (err) {
        this.warnOnce(normalized, `Failed to decode audio "${normalized}": ${String(err)}`);
        return null;
      }
    })();

    this.audioCache.set(normalized, promise);
    return promise;
  }

  /**
   * Nothing was ever forgotten: after nine levels 433 MB of pictures lay in memory, and as much again on the graphics card.
   * Shared models stay (120 MB for all levels). Something freed here that is still drawn is uploaded again by three.js.
   */
  keepLevels(ids: readonly string[]): void {
    for (const [path, file] of this.gltfCache) {
      const level = /^levels\/([^/]+)\//.exec(path)?.[1];
      if (!level || ids.includes(level)) continue;
      this.gltfCache.delete(path);
      void file.then((gltf) => {
        gltf?.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry.dispose();
          for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
            for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
            m.dispose();
          }
        });
      });
    }
  }

  dispose(): void {
    this.urlCache.clear();
    this.jsonCache.clear();
    this.gltfCache.clear();
    this.audioCache.clear();
    this.warnedMissing.clear();
  }

  private async tryFetchJson(url: string): Promise<Partial<ManifestData> | null> {
    try {
      const response = await overBadLine(() => fetch(url, { cache: 'no-cache' }));
      if (!response.ok || this.isHtmlResponse(response)) {
        return null;
      }
      return (await response.json()) as Partial<ManifestData>;
    } catch {
      return null;
    }
  }

  /** True: it is there; false: it is not; null: no answer. */
  private async probeUrl(url: string): Promise<boolean | null> {
    try {
      let response = await overBadLine(() => fetch(url, { method: 'HEAD', cache: 'no-cache' }));
      if (response.status === 405) {
        response = await fetch(url, { method: 'GET', cache: 'no-cache' });
      }
      if (response.status >= 500) return null;
      return response.ok && !this.isHtmlResponse(response);
    } catch {
      return null;
    }
  }

  private isHtmlResponse(response: Response): boolean {
    const contentType = response.headers.get('content-type') ?? '';
    return contentType.toLowerCase().includes('text/html');
  }

  private warnOnce(key: string, message: string): void {
    if (this.warnedMissing.has(key)) {
      return;
    }
    this.warnedMissing.add(key);
    console.warn(`[Assets] ${message}`);
  }
}
