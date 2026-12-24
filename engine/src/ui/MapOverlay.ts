import type { IAssetProvider } from '../assets/IAssetProvider';
import type { ObjectiveItem } from '../core/types';

export interface MapWorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type MapBoundsInput =
  | Readonly<MapWorldBounds>
  | readonly [readonly [number, number, number], readonly [number, number, number]];

export interface QuestPicture {
  sheet: string;
  source: [number, number];
  size: [number, number];
  at: [number, number];
}

export interface MapOverlayHandle {
  readonly element: HTMLDivElement;
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): boolean;
  setLevel(levelId: string, displayName?: string): void;
  unloadLevel(): void;
  setObjectives(objectives: readonly ObjectiveItem[]): void;
  /** The original quest pictures: a cut-out of a sheet at a place of the 640 x 480 map. */
  setQuestPictures(list: readonly QuestPicture[]): void;
  updatePlayerPos(
    x: number,
    z: number,
    worldBounds: MapBoundsInput,
    facingYawRad?: number,
  ): void;
  dispose(): void;
}

function formatLevelTitle(levelId: string): string {
  return levelId
    .replace(/_/g, ' ')
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

/**
 * Zero-innerHTML toggleable medieval parchment map & objectives overlay (`M` key).
 * Lazily fetches `menu/maps/<level_id>.png` only when opened and revokes its blob URL
 * cleanly on level change / `unloadLevel()` for on-demand folder-based releases.
 */
export function createMapOverlay(
  parent: HTMLElement,
  assets: IAssetProvider,
): MapOverlayHandle {
  const element = document.createElement('div');
  element.className = 'map-overlay hidden';
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-modal', 'false');
  element.setAttribute('aria-label', 'Parchment Map and Objectives');

  const folio = document.createElement('div');
  folio.className = 'map-folio';

  const header = document.createElement('div');
  header.className = 'map-header';
  const titleWrap = document.createElement('div');
  titleWrap.className = 'map-title-wrap';
  const subtitle = document.createElement('span');
  subtitle.className = 'map-subtitle';
  subtitle.textContent = 'REALM CHART';
  const titleEl = document.createElement('h2');
  titleEl.className = 'map-title';
  titleEl.textContent = 'Uncharted Realm';
  titleWrap.append(subtitle, titleEl);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'map-close-btn';
  closeBtn.setAttribute('aria-label', 'Close map');
  closeBtn.textContent = '×';
  header.append(titleWrap, closeBtn);

  const body = document.createElement('div');
  body.className = 'map-body';

  const canvasFrame = document.createElement('div');
  canvasFrame.className = 'map-canvas-frame';

  const artImg = document.createElement('img');
  artImg.className = 'map-art hidden';
  artImg.alt = '';

  const questCanvas = document.createElement('canvas');
  questCanvas.className = 'map-art';
  questCanvas.width = 640;
  questCanvas.height = 480;
  let questSeq = 0;

  const fallbackEl = document.createElement('div');
  fallbackEl.className = 'map-parchment-fallback';
  const rose = document.createElement('div');
  rose.className = 'map-compass-rose';
  rose.setAttribute('aria-hidden', 'true');
  const roseN = document.createElement('span');
  roseN.className = 'rose-n';
  roseN.textContent = 'N';
  const roseCore = document.createElement('i');
  rose.append(roseN, roseCore);
  const fallbackTitle = document.createElement('strong');
  fallbackTitle.className = 'map-fallback-title';
  fallbackTitle.textContent = 'Uncharted Territory';
  const fallbackNote = document.createElement('span');
  fallbackNote.className = 'map-fallback-note';
  fallbackNote.textContent = 'No chart found for this realm';
  fallbackEl.append(rose, fallbackTitle, fallbackNote);

  const compassLabels = document.createElement('div');
  compassLabels.className = 'map-compass-labels';
  compassLabels.setAttribute('aria-hidden', 'true');
  for (const [cls, txt] of [
    ['n', 'N'],
    ['e', 'E'],
    ['s', 'S'],
    ['w', 'W'],
  ] as const) {
    const dir = document.createElement('span');
    dir.className = `map-dir map-dir-${cls}`;
    dir.textContent = txt;
    compassLabels.appendChild(dir);
  }

  const markerEl = document.createElement('div');
  markerEl.className = 'map-player-marker hidden';
  markerEl.setAttribute('aria-hidden', 'true');
  const markerPulse = document.createElement('span');
  markerPulse.className = 'map-player-pulse';
  const markerArrow = document.createElement('span');
  markerArrow.className = 'map-player-arrow';
  const markerDot = document.createElement('span');
  markerDot.className = 'map-player-dot';
  markerEl.append(markerPulse, markerArrow, markerDot);

  const coordsEl = document.createElement('span');
  coordsEl.className = 'map-coords hidden';

  canvasFrame.append(artImg, fallbackEl, questCanvas, compassLabels, markerEl, coordsEl);

  const objPane = document.createElement('div');
  objPane.className = 'map-objectives-pane';
  const objHead = document.createElement('div');
  objHead.className = 'map-objectives-head';
  const objHeading = document.createElement('h3');
  objHeading.textContent = 'OBJECTIVES';
  const objCountEl = document.createElement('span');
  objCountEl.className = 'map-objectives-count';
  objCountEl.textContent = '0 / 0';
  objHead.append(objHeading, objCountEl);

  const objListEl = document.createElement('ul');
  objListEl.className = 'map-objectives-list';
  const objEmpty = document.createElement('li');
  objEmpty.className = 'map-objective-empty';
  objEmpty.textContent = 'Explore the realm to uncover objectives.';
  objListEl.appendChild(objEmpty);
  objPane.append(objHead, objListEl);

  body.append(canvasFrame, objPane);

  const footer = document.createElement('div');
  footer.className = 'map-footer';
  const footerText = document.createElement('span');
  footerText.textContent = 'Press M or Esc to close';
  footer.appendChild(footerText);

  folio.append(header, body, footer);
  element.appendChild(folio);
  parent.appendChild(element);

  let openState = false;
  let disposed = false;
  let activeLevelId = '';
  let loadedLevelId = '';
  let currentBlobUrl: string | null = null;
  let requestSeq = 0;

  // Cached marker values for zero idle DOM writes.
  let lastMarkerVisible = false;
  let lastLeftPct = -1;
  let lastTopPct = -1;
  let lastYawDeg = -9999;
  let lastCoordX = Number.NaN;
  let lastCoordZ = Number.NaN;

  const revokeArtwork = (): void => {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = null;
    }
    artImg.removeAttribute('src');
    artImg.classList.add('hidden');
    fallbackEl.classList.remove('hidden');
    loadedLevelId = '';
  };

  const ensureMapLoaded = async (): Promise<void> => {
    if (disposed || !activeLevelId || loadedLevelId === activeLevelId) {
      return;
    }
    const levelToLoad = activeLevelId;
    const seq = ++requestSeq;
    const path = `menu/maps/${levelToLoad}.png`;
    try {
      const url = await assets.resolveUrl(path);
      if (disposed || seq !== requestSeq) {
        return;
      }
      if (!url) {
        loadedLevelId = levelToLoad;
        revokeArtwork();
        return;
      }
      const response = await fetch(url);
      if (disposed || seq !== requestSeq) {
        return;
      }
      if (!response.ok) {
        loadedLevelId = levelToLoad;
        revokeArtwork();
        return;
      }
      const blob = await response.blob();
      if (disposed || seq !== requestSeq) {
        return;
      }
      revokeArtwork();
      currentBlobUrl = URL.createObjectURL(blob);
      artImg.src = currentBlobUrl;
      artImg.classList.remove('hidden');
      fallbackEl.classList.add('hidden');
      loadedLevelId = levelToLoad;
    } catch {
      if (!disposed && seq === requestSeq) {
        loadedLevelId = levelToLoad;
        revokeArtwork();
      }
    }
  };

  const close = (): void => {
    if (!openState) {
      return;
    }
    openState = false;
    element.classList.add('hidden');
  };

  const open = (): void => {
    if (disposed) {
      return;
    }
    openState = true;
    element.classList.remove('hidden');
    if (activeLevelId && loadedLevelId !== activeLevelId) {
      void ensureMapLoaded();
    }
  };

  const toggle = (): boolean => {
    if (openState) {
      close();
    } else {
      open();
    }
    return openState;
  };

  const setLevel = (levelId: string, displayName?: string): void => {
    if (disposed) {
      return;
    }
    const nextTitle = (displayName && displayName.trim()) || formatLevelTitle(levelId || 'realm');
    titleEl.textContent = nextTitle;
    fallbackTitle.textContent = nextTitle;

    if (levelId !== activeLevelId) {
      requestSeq += 1;
      activeLevelId = levelId;
      revokeArtwork();
      lastMarkerVisible = false;
      lastLeftPct = -1;
      lastTopPct = -1;
      lastYawDeg = -9999;
      lastCoordX = Number.NaN;
      lastCoordZ = Number.NaN;
      markerEl.classList.add('hidden');
      coordsEl.classList.add('hidden');
    }

    if (openState && activeLevelId && loadedLevelId !== activeLevelId) {
      void ensureMapLoaded();
    }
  };

  const unloadLevel = (): void => {
    requestSeq += 1;
    activeLevelId = '';
    revokeArtwork();
    lastMarkerVisible = false;
    lastLeftPct = -1;
    lastTopPct = -1;
    lastYawDeg = -9999;
    lastCoordX = Number.NaN;
    lastCoordZ = Number.NaN;
    markerEl.classList.add('hidden');
    coordsEl.classList.add('hidden');
  };

  const setObjectives = (objectives: readonly ObjectiveItem[]): void => {
    if (disposed) {
      return;
    }
    objListEl.replaceChildren();
    if (objectives.length === 0) {
      objCountEl.textContent = '0 / 0';
      const empty = document.createElement('li');
      empty.className = 'map-objective-empty';
      empty.textContent = 'Explore the realm to uncover objectives.';
      objListEl.appendChild(empty);
      return;
    }

    let doneCount = 0;
    for (let i = 0; i < objectives.length; i += 1) {
      const obj = objectives[i];
      if (obj.completed) {
        doneCount += 1;
      }
      const li = document.createElement('li');
      li.className = obj.completed ? 'map-objective done' : 'map-objective';

      const mark = document.createElement('span');
      mark.className = 'map-objective-mark';
      mark.textContent = obj.completed ? '✓' : '◆';

      const text = document.createElement('span');
      text.className = 'map-objective-text';
      text.textContent =
        obj.target !== undefined
          ? `${obj.label} (${obj.current ?? 0}/${obj.target})`
          : obj.label;

      li.append(mark, text);
      objListEl.appendChild(li);
    }
    objCountEl.textContent = `${doneCount} / ${objectives.length}`;
  };

  const setQuestPictures = (list: readonly QuestPicture[]): void => {
    const seq = ++questSeq;
    const ctx = questCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 640, 480);
    const sheets = new Map<string, Promise<ImageBitmap | null>>();
    const load = async (path: string): Promise<ImageBitmap | null> => {
      try {
        const url = await assets.resolveUrl(path);
        return url ? await createImageBitmap(await (await fetch(url)).blob()) : null;
      } catch {
        return null;
      }
    };
    for (const q of list) {
      const wait = sheets.get(q.sheet) ?? load(q.sheet);
      sheets.set(q.sheet, wait);
      void wait.then((img) => {
        if (!img || disposed || seq !== questSeq) return;
        const w = Math.min(q.size[0], img.width - q.source[0]);
        const h = Math.min(q.size[1], img.height - q.source[1]);
        if (w > 0 && h > 0) ctx.drawImage(img, q.source[0], q.source[1], w, h, q.at[0], q.at[1], w, h);
      });
    }
  };

  const updatePlayerPos = (
    x: number,
    z: number,
    worldBounds: MapBoundsInput,
    facingYawRad?: number,
  ): void => {
    if (disposed || !Number.isFinite(x) || !Number.isFinite(z)) {
      return;
    }

    let minX = 0;
    let maxX = 1;
    let minZ = 0;
    let maxZ = 1;
    if (Array.isArray(worldBounds)) {
      minX = worldBounds[0][0];
      maxX = worldBounds[1][0];
      minZ = worldBounds[0][2];
      maxZ = worldBounds[1][2];
    } else {
      const b = worldBounds as Readonly<MapWorldBounds>;
      minX = b.minX;
      maxX = b.maxX;
      minZ = b.minZ;
      maxZ = b.maxZ;
    }

    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    if (!(spanX > 0.01) || !(spanZ > 0.01)) {
      return;
    }

    const u = Math.max(0.04, Math.min(0.96, (x - minX) / spanX));
    const v = Math.max(0.04, Math.min(0.96, (z - minZ) / spanZ));
    const leftPct = Math.round(u * 1000) / 10;
    const topPct = Math.round(v * 1000) / 10;

    if (!lastMarkerVisible) {
      lastMarkerVisible = true;
      markerEl.classList.remove('hidden');
      coordsEl.classList.remove('hidden');
    }
    if (leftPct !== lastLeftPct) {
      lastLeftPct = leftPct;
      markerEl.style.left = `${leftPct}%`;
    }
    if (topPct !== lastTopPct) {
      lastTopPct = topPct;
      markerEl.style.top = `${topPct}%`;
    }

    if (facingYawRad !== undefined && Number.isFinite(facingYawRad)) {
      const deg = Math.round((-facingYawRad * 180) / Math.PI);
      if (deg !== lastYawDeg) {
        lastYawDeg = deg;
        markerArrow.style.transform = `rotate(${deg}deg)`;
        markerArrow.classList.remove('hidden');
      }
    } else if (lastYawDeg !== -9999) {
      lastYawDeg = -9999;
      markerArrow.classList.add('hidden');
    }

    const rx = Math.round(x);
    const rz = Math.round(z);
    if (rx !== lastCoordX || rz !== lastCoordZ) {
      lastCoordX = rx;
      lastCoordZ = rz;
      coordsEl.textContent = `X ${rx} · Z ${rz}`;
    }
  };

  const onBackdropClick = (): void => close();
  const onFolioClick = (e: MouseEvent): void => e.stopPropagation();
  const onCloseClick = (): void => close();

  element.addEventListener('click', onBackdropClick);
  folio.addEventListener('click', onFolioClick);
  closeBtn.addEventListener('click', onCloseClick);

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    element.removeEventListener('click', onBackdropClick);
    folio.removeEventListener('click', onFolioClick);
    closeBtn.removeEventListener('click', onCloseClick);
    unloadLevel();
    element.remove();
  };

  return {
    element,
    isOpen: () => openState,
    open,
    close,
    toggle,
    setLevel,
    unloadLevel,
    setObjectives,
    setQuestPictures,
    updatePlayerPos,
    dispose,
  };
}
