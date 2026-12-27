import type { IAssetProvider } from '../assets/IAssetProvider';
import './retro.css';

/** Original HUD pictures from dragon.rrc, exported by pipeline/exporter/menu.py. */
const CLAW = 'menu/icons/1021.png';
const RED = 'menu/icons/1015.png';
/** Pictures the interface can do without. */
const MARK = 'menu/misc/1031.png';

/**
 * Switches the in-game interface to the retro look of the main menu (body.retro, see retro.css) when the bundle has the original HUD pictures.
 * The pictures are painted on canvases, like everything else of the game. (Until 27 Dec 2026 they were backgrounds in the style sheet, from blob addresses:
 * in the owner's Firefox the claw and the red stayed away, only the dark disc and the number were left: "the health bar is still invisible".)
 */
export async function applyRetroHud(assets: IAssetProvider): Promise<boolean> {
  // One failed request must not leave the plain red ball for the whole game (owner, 25 Dec 2026: "looks downgraded").
  for (const wait of [0, 500, 1500, 4500, 17000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (await paintGlobe(assets)) {
      void paintMark(assets);
      return true;
    }
  }
  return false;
}

async function picture(assets: IAssetProvider, path: string): Promise<ImageBitmap | null> {
  const url = await assets.resolveUrl(path);
  const response = url ? await fetch(url).catch(() => null) : null;
  if (!response?.ok) return null;
  const blob = await response.blob();
  return createImageBitmap(blob.type ? blob : new Blob([blob], { type: 'image/png' })).catch(() => null);
}

function canvas(className: string, width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.className = className;
  c.width = width;
  c.height = height;
  return [c, c.getContext('2d')];
}

/** The original's own rule (dragon.rfl 0x10133300 to 0x10133700), at double size; where the parts lie: retro.css. */
async function paintGlobe(assets: IAssetProvider): Promise<boolean> {
  const orb = document.querySelector('.hud-health-orb');
  const fill = document.querySelector('.hud-health-orb-fill');
  const [claw, red] = await Promise.all([picture(assets, CLAW), picture(assets, RED)]);
  if (!orb || !fill || !claw || !red) return false;
  const [top, over] = canvas('hud-orb-claw', 192, 180);
  const [ball, liquid] = canvas('hud-orb-red', 138, 124);
  if (!over || !liquid) return false;
  over.shadowColor = 'rgba(0, 0, 0, 0.8)';
  over.shadowBlur = 10;
  over.shadowOffsetY = 3;
  over.drawImage(claw, 0, 130, 96, 90, 0, 0, 192, 180);
  // The red ball lies in two halves at the picture's edges.
  liquid.drawImage(red, 94, 65, 34, 62, 0, 0, 68, 124);
  liquid.drawImage(red, 0, 0, 35, 62, 68, 0, 70, 124);
  orb.append(top);
  fill.append(ball);
  document.body.classList.add('retro');
  return true;
}

async function paintMark(assets: IAssetProvider): Promise<void> {
  const mark = document.querySelector<HTMLCanvasElement>('canvas.arokh-mark');
  const image = mark && (await picture(assets, MARK));
  if (!mark || !image) return;
  mark.width = image.width;
  mark.height = image.height;
  mark.getContext('2d')?.drawImage(image, 0, 0);
}
