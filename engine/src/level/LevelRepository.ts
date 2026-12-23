import type { LayeredAssetProvider } from '../assets/LayeredAssetProvider';
import type { LevelData } from '../core/types';
import schema from './level.schema.json';
import { formatDiagnostic, hasErrors, validateArrival, validateLevel, type Diagnostic, type Schema } from './validateLevel';

/** A stage that cannot be loaded; `diagnostics` says why. The running stage is untouched when this is thrown. */
export class LevelLoadError extends Error {
  constructor(
    readonly levelId: string,
    readonly diagnostics: readonly Diagnostic[],
  ) {
    const first = diagnostics.find((d) => d.severity === 'error');
    super(`Stage "${levelId}" cannot be loaded: ${first ? `${first.path}: ${first.message}` : 'unknown error'}`);
    this.name = 'LevelLoadError';
  }
}

type Portal = { id: string; params: Record<string, unknown> };

/** Reads and checks stage definitions, before anything of the running stage is taken down. */
export class LevelRepository {
  private levelIds: readonly string[] = [];

  constructor(private readonly assets: LayeredAssetProvider) {}

  setLevelIds(ids: readonly string[]): void {
    this.levelIds = ids;
  }

  static path(levelId: string): string {
    return `levels/${levelId}/level.json`;
  }

  /** The checked definition with its geometry loaded; throws LevelLoadError. `via`: the exit she comes through. */
  async prepare(levelId: string, via?: { portal: Portal; from: string }): Promise<LevelData> {
    const file = LevelRepository.path(levelId);
    const read = await this.read(levelId);
    const found = read.diagnostics;
    if (!hasErrors(found)) {
      found.push(...validateLevel(read.data, schema as unknown as Schema, { folder: levelId, levelIds: this.levelIds }));
    }
    const level = read.data as LevelData;
    if (!hasErrors(found)) {
      if (via) found.push(...validateArrival(via.portal, via.from, level));
      found.push(...(await this.checkAssets(level)));
    }
    for (const d of found) {
      const line = `[Level] ${formatDiagnostic(file, d)}`;
      if (d.severity === 'error') console.error(line);
      else console.warn(line);
    }
    if (hasErrors(found)) throw new LevelLoadError(levelId, found);
    return level;
  }

  /** True when `target` is only an opening scene that leads back to `from` by itself: a short visit. */
  async isShortVisit(target: string, from: string): Promise<boolean> {
    const { data } = await this.read(target);
    const entities = (data as Partial<LevelData> | null)?.entities;
    return Array.isArray(entities) && entities.some(
      (e) => e?.type === 'zone_portal' && e.params?.afterIntro === true && e.params.targetLevel === from,
    );
  }

  /** Read anew each time, so every visit starts from the file and never from data an earlier visit changed. */
  private async read(levelId: string): Promise<{ data: unknown; diagnostics: Diagnostic[] }> {
    const error = (message: string) => ({ data: null, diagnostics: [{ severity: 'error' as const, path: '(file)', message }] });
    if (!/^[a-z0-9_]+$/.test(levelId)) return error(`"${levelId}" is not a stage id (a-z, 0-9, _)`);
    const url = await this.assets.resolveUrl(LevelRepository.path(levelId));
    if (!url) return error('is missing');
    let text: string;
    try {
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) return error(`could not be read (HTTP ${response.status})`);
      text = await response.text();
    } catch (err) {
      return error(`could not be read (${String(err)})`);
    }
    try {
      return { data: JSON.parse(text) as unknown, diagnostics: [] };
    } catch (err) {
      return error(`is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async checkAssets(level: LevelData): Promise<Diagnostic[]> {
    const out: Diagnostic[] = [];
    // The mock bundle has no geometry of its own: WorldManager builds a stand-in there.
    const severity = this.assets.getSourceInfo().mode === 'MOCK MODE' ? 'warning' : 'error';
    await Promise.all(level.chunks.map(async (chunk, i) => {
      if (!(await this.assets.loadGltf(chunk.mesh))) {
        out.push({ severity, path: `chunks[${i}].mesh`, message: `"${chunk.mesh}" is missing or not a readable GLB` });
      }
    }));
    await Promise.all((level.requiredAssets ?? []).map(async (path, i) => {
      if (!(await this.assets.exists(path))) {
        out.push({ severity: 'error', path: `requiredAssets[${i}]`, message: `"${path}" is missing` });
      }
    }));
    const users = new Map<string, string>();
    for (const e of level.entities) if (e.model && !users.has(e.model)) users.set(e.model, e.id);
    await Promise.all([...users].map(async ([model, id]) => {
      if (!(await this.assets.exists(model))) {
        out.push({ severity: 'warning', path: `${id}.model`, message: `"${model}" is missing: a placeholder is shown` });
      }
    }));
    return out;
  }
}
