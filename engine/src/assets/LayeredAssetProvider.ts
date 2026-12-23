import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Texture, type Mesh } from 'three';
import type { AssetSourceInfo, ManifestData } from '../core/types';
import type { IAssetProvider } from './IAssetProvider';

const VALID_ASSET_PATH = /^[a-z0-9_/\-.]+$/;

export class LayeredAssetProvider implements IAssetProvider {
  private readonly baseUrl: string;
  private readonly layers: readonly string[];
  private readonly gltfLoader = new GLTFLoader();

  private readonly urlCache = new Map<string, string | null>();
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

  /** `bundle`: read everything from bundles/<name>/ and from nowhere else. */
  constructor(baseUrl: string = import.meta.env.BASE_URL ?? './', private readonly bundle: string | null = null) {
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    this.layers = bundle ? [`${this.baseUrl}bundles/${bundle}/`] : [
      `${this.baseUrl}overrides/`,
      `${this.baseUrl}export/`,
      `${this.baseUrl}export-mock/`,
    ];
  }

  async init(): Promise<void> {
    if (this.bundle) {
      const manifest = await this.tryFetchJson(`${this.layers[0]}manifest.json`);
      if (!manifest) throw new Error(`bundles/${this.bundle}/manifest.json is missing or not valid JSON.`);
      const version = typeof manifest.exportVersion === 'number' ? manifest.exportVersion : 1;
      this.sourceInfo = {
        mode: 'REAL EXPORT', // its own complete content: no stand-in geometry, no made-up objectives
        exportVersion: version,
        contractVersion: manifest.contractVersion ?? '1.3',
        label: `BUNDLE ${this.bundle}`,
      };
      this.jsonCache.set('manifest.json', manifest);
      return;
    }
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

    for (let i = 0; i < this.layers.length; i += 1) {
      const candidate = `${this.layers[i]}${normalized}`;
      if (await this.probeUrl(candidate)) {
        this.urlCache.set(normalized, candidate);
        return candidate;
      }
    }

    this.urlCache.set(normalized, null);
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
      const response = await fetch(url);
      if (!response.ok || this.isHtmlResponse(response)) {
        this.warnOnce(normalized, `Failed to load JSON asset (${response.status}): ${normalized}`);
        return null;
      }
      const data = (await response.json()) as T;
      this.jsonCache.set(normalized, data);
      return data;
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
        return await this.gltfLoader.loadAsync(url);
      } catch (err) {
        this.warnOnce(normalized, `Failed to load GLB "${normalized}": ${String(err)}`);
        return null;
      }
    })();

    this.gltfCache.set(normalized, promise);
    return promise;
  }

  /** Frees the geometry, materials and textures of a model nothing shows any more. It loads again when asked for. */
  async releaseGltf(relativePath: string): Promise<void> {
    const normalized = this.normalizePath(relativePath);
    const cached = this.gltfCache.get(normalized);
    if (!cached) return;
    this.gltfCache.delete(normalized);
    const gltf = await cached;
    gltf?.scene.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
        material.dispose();
      }
    });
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
        const response = await fetch(url);
        if (!response.ok || this.isHtmlResponse(response)) {
          this.warnOnce(normalized, `Failed to fetch audio "${normalized}" (${response.status}).`);
          return null;
        }
        const arrayBuffer = await response.arrayBuffer();
        return await audioContext.decodeAudioData(arrayBuffer);
      } catch (err) {
        this.warnOnce(normalized, `Failed to decode audio "${normalized}": ${String(err)}`);
        return null;
      }
    })();

    this.audioCache.set(normalized, promise);
    return promise;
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
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok || this.isHtmlResponse(response)) {
        return null;
      }
      return (await response.json()) as Partial<ManifestData>;
    } catch {
      return null;
    }
  }

  private async probeUrl(url: string): Promise<boolean> {
    try {
      let response = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
      if (response.status === 405) {
        response = await fetch(url, { method: 'GET', cache: 'no-cache' });
      }
      return response.ok && !this.isHtmlResponse(response);
    } catch {
      return false;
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
