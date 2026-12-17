// Adaptive WebGL Performance Manager, Device Auto-Detection, Geometry Batching & FPS Monitor
window.createPerfManager = function (renderer) {
  const PRESETS = {
    ULTRA: {
      name: 'ULTRA',
      pixelRatioCap: 2.0,
      texSize: 1024,
      shadowMapSize: 2048,
      cubeMapSize: 256,
      vegScale: 1.0,
      particleScale: 1.0,
      maxActiveLights: 6,
      foliageShadows: true,
      physicsReach: 34,
      viewDist: 160,
    },
    HIGH: {
      name: 'HIGH',
      pixelRatioCap: 1.5,
      texSize: 512,
      shadowMapSize: 1024,
      cubeMapSize: 128,
      vegScale: 0.72,
      particleScale: 0.75,
      maxActiveLights: 4,
      foliageShadows: true,
      physicsReach: 24,
      viewDist: 135,
    },
    MEDIUM: {
      name: 'MEDIUM',
      pixelRatioCap: 1.0,
      texSize: 512,
      shadowMapSize: 512,
      cubeMapSize: 64,
      vegScale: 0.45,
      particleScale: 0.45,
      maxActiveLights: 2,
      foliageShadows: false,
      physicsReach: 16,
      viewDist: 105,
    },
    LOW: {
      name: 'LOW',
      pixelRatioCap: 0.8,
      texSize: 256,
      shadowMapSize: 0,
      cubeMapSize: 0,
      vegScale: 0.25,
      particleScale: 0.2,
      maxActiveLights: 1,
      foliageShadows: false,
      physicsReach: 10,
      viewDist: 80,
    },
  };

  const TIERS = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];

  function detectInitialTier() {
    const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const isMobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    const maxTex = renderer.capabilities.maxTextureSize || 4096;

    if (isMobileUA || isCoarse) {
      if (mem <= 3 || cores <= 4 || maxTex < 4096) return 'LOW';
      return 'MEDIUM';
    }
    if (cores <= 4 || mem <= 4) return 'MEDIUM';
    if (cores >= 8 && mem >= 8 && maxTex >= 4096) return 'HIGH';
    return 'HIGH';
  }

  let currentTier = detectInitialTier();
  let autoAdapt = true;
  let manualTier = 'AUTO';

  // Hysteresis FPS tracking
  let frameCount = 0;
  let windowTime = 0;
  let lastFps = 60;
  let lastFrameMs = 16.6;
  let lowWindows = 0;
  let highWindows = 0;
  const listeners = [];

  function getConfig() {
    return PRESETS[currentTier];
  }

  function getPixelRatio() {
    const cap = PRESETS[currentTier].pixelRatioCap;
    const dpr = window.devicePixelRatio || 1;
    if (currentTier === 'LOW') return Math.min(dpr, cap);
    return Math.min(dpr, cap);
  }

  function applyQuality(tier, fromAuto = false) {
    if (!PRESETS[tier] || tier === currentTier) return;
    currentTier = tier;
    renderer.setPixelRatio(getPixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    const cfg = PRESETS[tier];
    renderer.shadowMap.enabled = cfg.shadowMapSize > 0;
    for (const fn of listeners) fn(cfg, tier, fromAuto);
  }

  function setManualQuality(choice) {
    manualTier = choice;
    if (choice === 'AUTO') {
      autoAdapt = true;
      applyQuality(detectInitialTier(), false);
    } else {
      autoAdapt = false;
      applyQuality(choice, false);
    }
  }

  function onQualityChange(fn) {
    listeners.push(fn);
  }

  function recordFrame(dtSec, activeBodiesCount) {
    frameCount++;
    windowTime += dtSec;
    lastFrameMs = lastFrameMs * 0.9 + (dtSec * 1000) * 0.1;

    if (windowTime >= 2.2) {
      lastFps = Math.round(frameCount / windowTime);
      frameCount = 0;
      windowTime = 0;

      if (autoAdapt) {
        const idx = TIERS.indexOf(currentTier);
        if (lastFps < 28 && idx > 0) {
          lowWindows++;
          highWindows = 0;
          if (lowWindows >= 2) {
            lowWindows = 0;
            applyQuality(TIERS[idx - 1], true);
          }
        } else if (lastFps > 54 && idx < TIERS.length - 1) {
          highWindows++;
          lowWindows = 0;
          if (highWindows >= 4) {
            highWindows = 0;
            applyQuality(TIERS[idx + 1], true);
          }
        } else {
          lowWindows = 0;
          highWindows = 0;
        }
      }
    }

    const memMB = (performance && performance.memory)
      ? Math.round(performance.memory.usedJSHeapSize / 1048576)
      : null;

    return {
      fps: lastFps,
      frameMs: lastFrameMs.toFixed(1),
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      tier: currentTier,
      auto: autoAdapt,
      memMB,
      activeBodies: activeBodiesCount || 0,
    };
  }

  // Lightweight BufferGeometry merger for static architectural batching (reduces draw calls)
  function mergeGeometries(geos) {
    if (!geos.length) return null;
    let totalVerts = 0;
    let totalIdx = 0;
    let hasNormal = true;
    let hasUv = true;

    const prepared = geos.map(g => {
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
      if (!nonIdx.attributes.normal) hasNormal = false;
      if (!nonIdx.attributes.uv) hasUv = false;
      totalVerts += nonIdx.attributes.position.count;
      return nonIdx;
    });

    const positions = new Float32Array(totalVerts * 3);
    const normals = hasNormal ? new Float32Array(totalVerts * 3) : null;
    const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;

    let offset3 = 0;
    let offset2 = 0;
    for (const g of prepared) {
      const p = g.attributes.position.array;
      positions.set(p, offset3);
      if (normals && g.attributes.normal) normals.set(g.attributes.normal.array, offset3);
      if (uvs && g.attributes.uv) uvs.set(g.attributes.uv.array, offset2);
      offset3 += p.length;
      offset2 += g.attributes.position.count * 2;
      if (g !== geos[prepared.indexOf(g)]) g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (normals) merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    merged.computeBoundingSphere();
    return merged;
  }

  function disposeHierarchy(root) {
    if (!root) return;
    root.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          ['map', 'bumpMap', 'emissiveMap', 'envMap', 'roughnessMap'].forEach(k => {
            if (m[k] && typeof m[k].dispose === 'function' && !m[k].isCubeTexture) {
              // Shared textures are managed by texture pools; dispose only unique per-object maps if flagged
              if (m[k].userData && m[k].userData.owned) m[k].dispose();
            }
          });
          m.dispose();
        }
      }
    });
  }

  return {
    PRESETS,
    getConfig,
    getTier: () => currentTier,
    isAuto: () => autoAdapt,
    getManualChoice: () => manualTier,
    getPixelRatio,
    setManualQuality,
    onQualityChange,
    recordFrame,
    mergeGeometries,
    disposeHierarchy,
  };
};
