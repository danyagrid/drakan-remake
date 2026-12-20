import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetSourceInfo } from '../core/types';

export interface IAssetProvider {
  init(): Promise<void>;
  getSourceInfo(): AssetSourceInfo;
  normalizePath(path: string): string;
  resolveUrl(relativePath: string): Promise<string | null>;
  exists(relativePath: string): Promise<boolean>;
  loadJson<T>(relativePath: string): Promise<T | null>;
  loadGltf(relativePath: string): Promise<GLTF | null>;
  loadAudioBuffer(relativePath: string, audioContext: AudioContext): Promise<AudioBuffer | null>;
  dispose(): void;
}
