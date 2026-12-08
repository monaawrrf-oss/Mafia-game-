import * as THREE from 'three';

export function createCobbleTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3d404d';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 8;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + offset + 2;
      const y = r * cellH + 2;
      const w = cellW - 4;
      const h = cellH - 4;
      const shade = 74 + ((r * 13 + c * 29) % 28);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 10})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 20, 28, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createWoodPlankTexture(maxAniso: number, baseHex = '#6c4930'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 8; i++) {
    const y = (i * size) / 8;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, y, size, size / 8);
    ctx.fillStyle = 'rgba(25,14,6,0.4)';
    ctx.fillRect(0, y, size, 2);
  }

  for (let g = 0; g < 60; g++) {
    ctx.fillStyle = 'rgba(30, 18, 8, 0.14)';
    ctx.fillRect((g * 37) % size, (g * 53) % size, 32, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createGrassGroundTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#223328';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const r = 3 + (i % 5);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(46, 72, 54, 0.35)'
        : i % 2 === 0
        ? 'rgba(26, 40, 31, 0.35)'
        : 'rgba(58, 86, 65, 0.25)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createSignTexture(
  titleText: string,
  subtitleText: string,
  alive: boolean,
  isSelf: boolean,
  maxAniso: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // Rich carved oak plaque background
  ctx.fillStyle = alive ? (isSelf ? '#2a2216' : '#1e1918') : '#141318';
  ctx.fillRect(0, 0, 512, 192);

  // Brass / iron outer frame
  ctx.strokeStyle = isSelf ? '#e3b25a' : alive ? '#9c7848' : '#524f5a';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 472, 152);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Resident name
  ctx.fillStyle = alive ? '#f7f1e3' : '#7b7885';
  ctx.font = 'bold 54px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(titleText.slice(0, 16), 256, 78);

  // Subtitle (House number / status)
  ctx.fillStyle = isSelf ? '#f0c065' : alive ? '#b9a68a' : '#a84747';
  ctx.font = '600 28px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(subtitleText, 256, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createNameplateTexture(
  name: string,
  badge: string,
  alive: boolean,
  teamColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 320, 96);

  ctx.fillStyle = alive ? 'rgba(13, 16, 28, 0.86)' : 'rgba(30, 14, 18, 0.86)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 304, 80, 14);
  ctx.fill();

  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = alive ? '#f8f4ea' : '#b89494';
  ctx.font = 'bold 30px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(name.slice(0, 14), 160, badge ? 36 : 48);

  if (badge) {
    ctx.fillStyle = teamColor;
    ctx.font = '600 20px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(badge, 160, 68);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
