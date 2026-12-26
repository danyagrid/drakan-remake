import type { IAssetProvider } from '../assets/IAssetProvider';
import './retro.css';

/** Original HUD pictures from dragon.rrc, exported by pipeline/exporter/menu.py, and the CSS variable each one fills. */
const PICTURES: ReadonlyArray<[variable: string, path: string]> = [
  ['--retro-claw', 'menu/icons/1021.png'],
  ['--retro-red', 'menu/icons/1015.png'],
];
/** Pictures the interface can do without. */
const EXTRAS: ReadonlyArray<[variable: string, path: string]> = [['--retro-mark', 'menu/misc/1031.png']];

/**
 * Switches the in-game interface to the retro look of the main menu (body.retro, see retro.css) when the bundle has
 * the original HUD pictures. Pictures become blob URLs, so this also works in builds that carry the bundle inside the page.
 */
export async function applyRetroHud(assets: IAssetProvider): Promise<boolean> {
  // One failed request must not leave the plain red ball for the whole game (owner, 25 Dec 2026: "looks downgraded").
  for (const wait of [0, 500, 1500, 4500, 17000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (await loadPictures(assets)) return true;
  }
  return false;
}

async function loadPictures(assets: IAssetProvider): Promise<boolean> {
  const urls: Array<[string, string]> = [];
  for (const [variable, path] of PICTURES) {
    const url = await assets.resolveUrl(path);
    const response = url ? await fetch(url).catch(() => null) : null;
    if (!response?.ok) {
      return false;
    }
    const blob = await response.blob();
    urls.push([variable, URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'image/png' }))]);
  }
  for (const [variable, url] of urls) {
    document.body.style.setProperty(variable, `url("${url}")`);
  }
  document.body.classList.add('retro');
  for (const [variable, path] of EXTRAS) {
    const url = await assets.resolveUrl(path), response = url ? await fetch(url).catch(() => null) : null;
    if (response?.ok) document.body.style.setProperty(variable, `url("${URL.createObjectURL(new Blob([await response.blob()], { type: 'image/png' }))}")`);
  }
  return true;
}
