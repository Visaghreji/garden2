// Optimized Procedural PBR Textures for the Kerala-style Luxury Residence (adaptive resolution + mipmaps)
window.createHouseTextures = function (renderer, baseSize = 512) {
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const texSize = Math.max(256, Math.min(1024, baseSize));
  const scaleFactor = texSize / 512;
  const createdTextures = [];

  function makeCanvas(draw, customSize = texSize) {
    const c = document.createElement('canvas');
    c.width = c.height = customSize;
    const g = c.getContext('2d');
    g.save();
    g.scale(customSize / 512, customSize / 512);
    draw(g, 512);
    g.restore();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = THREE.sRGBEncoding;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = maxAniso;
    createdTextures.push(t);
    return t;
  }

  // 1. Terracotta Mangalore clay roof tiles (albedo + bump)
  const roofTileMap = makeCanvas((g, s) => {
    g.fillStyle = '#8b4328';
    g.fillRect(0, 0, s, s);
    const cols = 12, rows = 10;
    const cw = s / cols, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw, y = r * rh;
        const shade = (Math.sin(c * 7.3 + r * 13.1) * 0.5 + 0.5) * 18 - 9;
        const grad = g.createLinearGradient(x, y, x + cw, y + rh);
        grad.addColorStop(0, `rgb(${168 + shade}, ${82 + shade * 0.5}, ${48 + shade * 0.3})`);
        grad.addColorStop(0.55, `rgb(${144 + shade}, ${68 + shade * 0.4}, ${38 + shade * 0.25})`);
        grad.addColorStop(1, `rgb(${108 + shade}, ${48 + shade * 0.3}, ${26 + shade * 0.2})`);
        g.fillStyle = grad;
        g.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        g.fillStyle = 'rgba(255, 200, 160, 0.14)';
        g.fillRect(x + 3, y + 2, cw * 0.25, rh - 4);
        g.fillStyle = 'rgba(25, 8, 2, 0.35)';
        g.fillRect(x, y + rh - 4, cw, 4);
      }
    }
  });
  roofTileMap.repeat.set(4, 3);

  const roofTileBump = makeCanvas((g, s) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, s, s);
    const cols = 12, rows = 10, cw = s / cols, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw, y = r * rh;
        const grad = g.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, '#444');
        grad.addColorStop(0.5, '#e8e8e8');
        grad.addColorStop(1, '#444');
        g.fillStyle = grad;
        g.fillRect(x, y, cw, rh - 3);
        g.fillStyle = '#181818';
        g.fillRect(x, y + rh - 4, cw, 4);
      }
    }
  });
  roofTileBump.repeat.set(4, 3);

  // 2. Cream / off-white Kerala exterior plaster with subtle horizontal reveal grooves
  const stuccoMap = makeCanvas((g, s) => {
    g.fillStyle = '#efe7d6';
    g.fillRect(0, 0, s, s);
    const dots = Math.round(2400 * scaleFactor);
    for (let i = 0; i < dots; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,252,245,0.22)' : 'rgba(182,168,144,0.16)';
      g.fillRect(Math.random() * s, Math.random() * s, 2.5, 2.5);
    }
    for (let y = 64; y < s; y += 128) {
      g.fillStyle = 'rgba(128, 114, 92, 0.25)';
      g.fillRect(0, y, s, 3);
      g.fillStyle = 'rgba(255, 255, 255, 0.35)';
      g.fillRect(0, y + 3, s, 2);
    }
  });
  stuccoMap.repeat.set(2, 2);

  // 3. Dark polished Kerala teak / rosewood texture
  const woodMap = makeCanvas((g, s) => {
    g.fillStyle = '#3b2214';
    g.fillRect(0, 0, s, s);
    const streaks = Math.round(140 * scaleFactor);
    for (let i = 0; i < streaks; i++) {
      const y = Math.random() * s;
      g.strokeStyle = i % 3 ? 'rgba(22, 10, 4, 0.35)' : 'rgba(104, 62, 32, 0.28)';
      g.lineWidth = 1 + Math.random() * 3;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.33, y + (Math.random() - 0.5) * 14, s * 0.66, y + (Math.random() - 0.5) * 14, s, y);
      g.stroke();
    }
  });

  // 4. Warm teak plank flooring
  const woodFloorMap = makeCanvas((g, s) => {
    g.fillStyle = '#6c4427';
    g.fillRect(0, 0, s, s);
    const planks = 8, ph = s / planks;
    for (let r = 0; r < planks; r++) {
      const y = r * ph;
      const offset = (r % 2) * (s * 0.5);
      for (let k = -1; k < 2; k++) {
        const px = k * s + offset;
        const shade = ((r * 17 + k * 31) % 24) - 12;
        g.fillStyle = `rgb(${112 + shade}, ${72 + shade * 0.6}, ${42 + shade * 0.4})`;
        g.fillRect(px + 1, y + 1, s - 2, ph - 2);
      }
      g.fillStyle = 'rgba(24, 12, 5, 0.5)';
      g.fillRect(0, y, s, 2);
    }
  });
  woodFloorMap.repeat.set(3, 3);

  // 5. Cream Italian marble tile
  const marbleMap = makeCanvas((g, s) => {
    g.fillStyle = '#e7dfd0';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 36; i++) {
      g.strokeStyle = i % 3 ? 'rgba(182, 168, 146, 0.25)' : 'rgba(255, 252, 245, 0.4)';
      g.lineWidth = 1 + Math.random() * 2.5;
      g.beginPath();
      let x = Math.random() * s, y = Math.random() * s;
      g.moveTo(x, y);
      for (let p = 0; p < 5; p++) {
        x += (Math.random() - 0.3) * 90;
        y += (Math.random() - 0.3) * 90;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.strokeStyle = 'rgba(155, 144, 126, 0.35)';
    g.lineWidth = 2;
    for (let k = 0; k <= s; k += s / 2) {
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.stroke();
      g.beginPath(); g.moveTo(0, k); g.lineTo(s, k); g.stroke();
    }
  });
  marbleMap.repeat.set(4, 4);

  // 6. Slate / ceramic bathroom & courtyard tile
  const bathTileMap = makeCanvas((g, s) => {
    g.fillStyle = '#cfd4cf';
    g.fillRect(0, 0, s, s);
    const n = 4, w = s / n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const d = ((r * 7 + c * 11) % 14) - 7;
        g.fillStyle = `rgb(${208 + d}, ${212 + d}, ${206 + d})`;
        g.fillRect(c * w + 2, r * w + 2, w - 4, w - 4);
      }
    }
  }, Math.min(512, texSize));
  bathTileMap.repeat.set(3, 3);

  // 7. Driveway stone cobble texture
  const driveStoneMap = makeCanvas((g, s) => {
    g.fillStyle = '#5c584e';
    g.fillRect(0, 0, s, s);
    const cols = 6, rows = 8, cw = s / cols, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const v = ((r * 19 + c * 29) % 28) - 14;
        g.fillStyle = `rgb(${132 + v}, ${124 + v}, ${112 + v})`;
        g.fillRect(c * cw + off + 3, r * rh + 3, cw - 6, rh - 6);
      }
    }
  }, Math.min(512, texSize));
  driveStoneMap.repeat.set(4, 6);

  // 8. Decorative woven living-room rug
  const rugMap = makeCanvas((g, s) => {
    g.fillStyle = '#7c2b22';
    g.fillRect(0, 0, s, s);
    g.strokeStyle = '#d4aa62';
    g.lineWidth = 22;
    g.strokeRect(24, 24, s - 48, s - 48);
    g.strokeStyle = '#2d4732';
    g.lineWidth = 10;
    g.strokeRect(52, 52, s - 104, s - 104);
    g.fillStyle = 'rgba(222, 186, 114, 0.28)';
    for (let y = 84; y < s - 84; y += 36) {
      for (let x = 84; x < s - 84; x += 36) {
        g.beginPath();
        g.moveTo(x + 12, y); g.lineTo(x + 24, y + 12);
        g.lineTo(x + 12, y + 24); g.lineTo(x, y + 12);
        g.closePath();
        g.fill();
      }
    }
  }, Math.min(512, texSize));

  return {
    roofTileMap,
    roofTileBump,
    stuccoMap,
    woodMap,
    woodFloorMap,
    marbleMap,
    bathTileMap,
    driveStoneMap,
    rugMap,
    dispose() {
      for (const t of createdTextures) t.dispose();
    }
  };
};
