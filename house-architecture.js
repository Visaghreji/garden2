// Optimized Kerala-style Luxury Rainforest Residence:
// Static Geometry Batching, Light Pooling, Lazy Interior Loading & Floor-Based Culling
window.createKeralaHouse = function (scene, renderer, tex, options = {}) {
  const originX = options.x ?? -1;
  const originZ = options.z ?? -56;
  const envMap = options.envMap || null;
  const perf = options.perf || null;

  const houseGroup = new THREE.Group();
  houseGroup.position.set(originX, 0, originZ);
  scene.add(houseGroup);

  const exteriorGroup = new THREE.Group();
  const structureGroup = new THREE.Group();
  const groundInteriorGroup = new THREE.Group();
  const firstInteriorGroup = new THREE.Group();
  const towerInteriorGroup = new THREE.Group();
  const detailGroup = new THREE.Group();

  houseGroup.add(exteriorGroup, structureGroup, groundInteriorGroup, firstInteriorGroup, towerInteriorGroup, detailGroup);

  const colliders = [];
  const floorZones = [];
  const stairZones = [];
  const interactables = [];
  const animatables = [];
  const roomLights = [];
  const openWindows = [];

  // Shared PBR Materials
  const mStucco = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.stuccoMap, roughness: 0.86, metalness: 0.02 });
  const mTrim = new THREE.MeshStandardMaterial({ color: 0xebe2d0, roughness: 0.72 });
  const mPillar = new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.55 });
  const mWood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.woodMap, roughness: 0.42, metalness: 0.06 });
  const mWoodMatte = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.woodMap, roughness: 0.68 });
  const mRoof = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: tex.roofTileMap, bumpMap: tex.roofTileBump, bumpScale: 0.04,
    roughness: 0.72, side: THREE.DoubleSide
  });
  const mRoofUnder = new THREE.MeshStandardMaterial({ color: 0x452818, roughness: 0.85, side: THREE.DoubleSide });
  const mMarble = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: tex.marbleMap, roughness: 0.25, metalness: 0.05, envMap, envMapIntensity: 0.32
  });
  const mWoodFloor = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: tex.woodFloorMap, roughness: 0.38, metalness: 0.04, envMap, envMapIntensity: 0.18
  });
  const mBathTile = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.bathTileMap, roughness: 0.3, metalness: 0.05 });
  const mDrive = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.driveStoneMap, roughness: 0.88 });
  const mPlinth = new THREE.MeshStandardMaterial({ color: 0xd8cfbe, roughness: 0.85 });
  const mGlass = new THREE.MeshPhysicalMaterial({
    color: 0xd8eef5, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.1,
    envMap, envMapIntensity: 0.75, side: THREE.DoubleSide
  });
  const mGold = new THREE.MeshStandardMaterial({ color: 0xd4ad5a, roughness: 0.3, metalness: 0.82 });
  const mChrome = new THREE.MeshStandardMaterial({ color: 0xdde4e8, roughness: 0.2, metalness: 0.85, envMap });
  const mFabricCream = new THREE.MeshStandardMaterial({ color: 0xdfd5c3, roughness: 0.9 });
  const mFabricSage = new THREE.MeshStandardMaterial({ color: 0x5c7356, roughness: 0.88 });
  const mFabricTerracotta = new THREE.MeshStandardMaterial({ color: 0x9b4832, roughness: 0.88 });
  const mGranite = new THREE.MeshStandardMaterial({ color: 0x222526, roughness: 0.25, metalness: 0.15 });
  const mCurtain = new THREE.MeshStandardMaterial({
    color: 0xeae0cd, roughness: 0.88, side: THREE.DoubleSide, transparent: true, opacity: 0.92
  });

  // Shared reusable unit BoxGeometry for dynamic meshes
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

  // Static Geometry Batcher (merges static boxes & roof slopes per material & target group)
  const batchBuckets = new Map(); // key: group.uuid + '|' + mat.uuid -> { group, mat, cast, geos: [] }
  const _m4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _pos = new THREE.Vector3();
  const _scl = new THREE.Vector3();

  function queueStaticGeo(geo, mat, parent = exteriorGroup, cast = true) {
    if (!perf || !perf.mergeGeometries) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }
    const key = parent.uuid + '|' + mat.uuid + '|' + (cast ? '1' : '0');
    let bucket = batchBuckets.get(key);
    if (!bucket) {
      bucket = { group: parent, mat, cast, geos: [] };
      batchBuckets.set(key, bucket);
    }
    bucket.geos.push(geo);
    return null;
  }

  function queueStaticBox(w, h, d, mat, x, y, z, parent = exteriorGroup, cast = true, rx = 0, ry = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx || ry || rz) {
      _e.set(rx, ry, rz);
      _q.setFromEuler(_e);
      _pos.set(x, y, z);
      _scl.set(1, 1, 1);
      _m4.compose(_pos, _q, _scl);
      g.applyMatrix4(_m4);
    } else {
      g.translate(x, y, z);
    }
    return queueStaticGeo(g, mat, parent, cast);
  }

  function flushStaticBatches() {
    if (!perf || !perf.mergeGeometries) return;
    for (const bucket of batchBuckets.values()) {
      if (!bucket.geos.length) continue;
      const merged = perf.mergeGeometries(bucket.geos);
      for (const g of bucket.geos) g.dispose();
      if (merged) {
        const mesh = new THREE.Mesh(merged, bucket.mat);
        mesh.castShadow = bucket.cast;
        mesh.receiveShadow = true;
        bucket.group.add(mesh);
      }
    }
    batchBuckets.clear();
  }

  function box(w, h, d, mat, x, y, z, parent = houseGroup, cast = true) {
    const m = new THREE.Mesh(unitBoxGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function addCollider(lxMin, lxMax, lyMin, lyMax, lzMin, lzMax, enabled = true) {
    const c = {
      minX: originX + Math.min(lxMin, lxMax),
      maxX: originX + Math.max(lxMin, lxMax),
      minY: Math.min(lyMin, lyMax),
      maxY: Math.max(lyMin, lyMax),
      minZ: originZ + Math.min(lzMin, lzMax),
      maxZ: originZ + Math.max(lzMin, lzMax),
      enabled
    };
    colliders.push(c);
    return c;
  }

  function addFloorZone(lxMin, lxMax, lzMin, lzMax, yTop) {
    floorZones.push({
      minX: originX + Math.min(lxMin, lxMax),
      maxX: originX + Math.max(lxMin, lxMax),
      minZ: originZ + Math.min(lzMin, lzMax),
      maxZ: originZ + Math.max(lzMin, lzMax),
      y: yTop
    });
  }

  function registerInteractable(meshes, opts) {
    const list = Array.isArray(meshes) ? meshes : [meshes];
    const item = {
      meshes: list,
      label: opts.label,
      act: opts.act,
      floorGroup: opts.floorGroup || null,
      getWorldPos: opts.getWorldPos || (() => {
        const v = new THREE.Vector3();
        list[0].getWorldPosition(v);
        return v;
      })
    };
    list.forEach(m => { m.userData.interactable = item; });
    interactables.push(item);
    return item;
  }

  function roofSlope(p1, p2, p3, p4, mat = mRoof, underside = true) {
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
      p1[0], p1[1], p1[2], p3[0], p3[1], p3[2], p4[0], p4[1], p4[2],
    ]);
    const wBot = Math.hypot(p2[0] - p1[0], p2[2] - p1[2]);
    const hSlope = Math.hypot(p4[0] - p1[0], p4[1] - p1[1], p4[2] - p1[2]);
    const uScale = Math.max(1, wBot / 3.2);
    const vScale = Math.max(1, hSlope / 2.6);
    const uvs = new Float32Array([
      0, 0, uScale, 0, uScale * 0.85, vScale,
      0, 0, uScale * 0.85, vScale, uScale * 0.15, vScale
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    queueStaticGeo(geo, mat, exteriorGroup, true);
    if (underside) {
      const underGeo = geo.clone();
      underGeo.translate(0, -0.04, 0);
      queueStaticGeo(underGeo, mRoofUnder, exteriorGroup, false);
    }
  }

  function hipRoof(xMin, xMax, zMin, zMax, yBase, yPeak, insetX = 2.4, insetZ = 2.4) {
    const cx = (xMin + xMax) * 0.5, cz = (zMin + zMax) * 0.5;
    const rx0 = Math.min(cx - 0.1, xMin + insetX);
    const rx1 = Math.max(cx + 0.1, xMax - insetX);
    const rz0 = Math.min(cz - 0.1, zMin + insetZ);
    const rz1 = Math.max(cz + 0.1, zMax - insetZ);

    roofSlope([xMin, yBase, zMax], [xMax, yBase, zMax], [rx1, yPeak, rz1], [rx0, yPeak, rz1]);
    roofSlope([xMax, yBase, zMin], [xMin, yBase, zMin], [rx0, yPeak, rz0], [rx1, yPeak, rz0]);
    roofSlope([xMin, yBase, zMin], [xMin, yBase, zMax], [rx0, yPeak, rz1], [rx0, yPeak, rz0]);
    roofSlope([xMax, yBase, zMax], [xMax, yBase, zMin], [rx1, yPeak, rz0], [rx1, yPeak, rz1]);

    const thick = 0.14;
    queueStaticBox(xMax - xMin + 0.1, thick, 0.1, mWood, cx, yBase - 0.04, zMax);
    queueStaticBox(xMax - xMin + 0.1, thick, 0.1, mWood, cx, yBase - 0.04, zMin);
    queueStaticBox(0.1, thick, zMax - zMin + 0.1, mWood, xMin, yBase - 0.04, cz);
    queueStaticBox(0.1, thick, zMax - zMin + 0.1, mWood, xMax, yBase - 0.04, cz);
    queueStaticBox(Math.max(0.25, rx1 - rx0 + 0.18), 0.1, Math.max(0.25, rz1 - rz0 + 0.18), mWood, cx, yPeak + 0.02, cz);

    for (let bx = xMin + 0.7; bx <= xMax - 0.7; bx += 1.65) {
      queueStaticBox(0.08, 0.22, 0.36, mWood, bx, yBase - 0.15, zMax - 0.22, exteriorGroup, false);
      queueStaticBox(0.08, 0.22, 0.36, mWood, bx, yBase - 0.15, zMin + 0.22, exteriorGroup, false);
    }
    for (let bz = zMin + 0.7; bz <= zMax - 0.7; bz += 1.65) {
      queueStaticBox(0.36, 0.22, 0.08, mWood, xMin + 0.22, yBase - 0.15, bz, exteriorGroup, false);
      queueStaticBox(0.36, 0.22, 0.08, mWood, xMax - 0.22, yBase - 0.15, bz, exteriorGroup, false);
    }
  }

  function frontGable(cx, zFront, zBack, halfW, yEave, yPeak, withFinial = true) {
    roofSlope([cx - halfW, yEave, zFront], [cx, yPeak, zFront], [cx, yPeak, zBack], [cx - halfW, yEave, zBack]);
    roofSlope([cx, yPeak, zFront], [cx + halfW, yEave, zFront], [cx + halfW, yEave, zBack], [cx, yPeak, zBack]);

    const shape = new THREE.Shape();
    shape.moveTo(-halfW + 0.12, 0);
    shape.lineTo(0, yPeak - yEave - 0.08);
    shape.lineTo(halfW - 0.12, 0);
    shape.closePath();
    const pedGeo = new THREE.ShapeGeometry(shape);
    pedGeo.translate(cx, yEave, zFront - 0.08);
    queueStaticGeo(pedGeo, mWoodMatte, exteriorGroup, false);

    const slopeLen = Math.hypot(halfW, yPeak - yEave) + 0.12;
    const ang = Math.atan2(yPeak - yEave, halfW);
    for (const s of [-1, 1]) {
      queueStaticBox(slopeLen, 0.14, 0.1, mWood, cx + s * halfW * 0.5, (yEave + yPeak) * 0.5, zFront + 0.02, exteriorGroup, false, 0, 0, -s * ang);
    }
    if (withFinial) {
      const finGeo = new THREE.ConeGeometry(0.08, 0.45, 6);
      finGeo.translate(cx, yPeak + 0.22, zFront - 0.02);
      queueStaticGeo(finGeo, mGold, exteriorGroup, false);
    }
  }

  function buildDormer(cx, yBase, zPos) {
    queueStaticBox(1.4, 0.78, 1.3, mStucco, cx, yBase + 0.39, zPos);
    frontGable(cx, zPos + 0.78, zPos - 0.65, 0.92, yBase + 0.76, yBase + 1.45, false);
    queueStaticBox(0.86, 0.56, 0.08, mWood, cx, yBase + 0.42, zPos + 0.66, exteriorGroup, false);
    for (let y = -0.18; y <= 0.18; y += 0.11) {
      queueStaticBox(0.72, 0.04, 0.11, mWoodMatte, cx, yBase + 0.42 + y, zPos + 0.67, exteriorGroup, false);
    }
  }

  function buildPillar(x, yBot, yTop, z, r = 0.19) {
    const h = yTop - yBot;
    queueStaticBox(r * 2.8, 0.18, r * 2.8, mPlinth, x, yBot + 0.09, z);
    const colGeo = new THREE.CylinderGeometry(r * 0.88, r, h - 0.32, 12);
    colGeo.translate(x, yBot + h * 0.5, z);
    queueStaticGeo(colGeo, mPillar, exteriorGroup, true);
    queueStaticBox(r * 2.6, 0.14, r * 2.6, mWood, x, yTop - 0.07, z);
  }

  // Interactive Hinged Door
  function buildDoor(x, y, z, rotY, width, height, isDouble = false, labelName = 'Door', swingDir = 1, parentGroup = structureGroup) {
    const frameThick = 0.08;
    const frame = new THREE.Group();
    frame.position.set(x, y, z);
    frame.rotation.y = rotY;
    parentGroup.add(frame);

    box(frameThick, height, 0.24, mWood, -width * 0.5 - frameThick * 0.4, height * 0.5, 0, frame);
    box(frameThick, height, 0.24, mWood, width * 0.5 + frameThick * 0.4, height * 0.5, 0, frame);
    box(width + frameThick * 2, frameThick, 0.24, mWood, 0, height + frameThick * 0.4, 0, frame);

    const doorState = { open: false, angle: 0, target: 0 };
    const leafW = isDouble ? width * 0.5 : width;
    const leaves = [];

    const makeLeaf = (hingeX, dir) => {
      const pivot = new THREE.Group();
      pivot.position.set(hingeX, 0, 0);
      frame.add(pivot);
      const panel = box(leafW - 0.02, height - 0.02, 0.06, mWood, dir * leafW * 0.5, height * 0.5, 0, pivot);
      box(leafW * 0.72, height * 0.34, 0.075, mWoodMatte, dir * leafW * 0.5, height * 0.68, 0, pivot, false);
      box(leafW * 0.72, height * 0.34, 0.075, mWoodMatte, dir * leafW * 0.5, height * 0.26, 0, pivot, false);
      if (isDouble) {
        box(leafW * 0.58, height * 0.26, 0.08, mGlass, dir * leafW * 0.5, height * 0.68, 0, pivot, false);
      }
      box(0.03, 0.16, 0.12, mGold, dir * (leafW - 0.12), height * 0.46, 0, pivot, false);
      leaves.push({ pivot, panel, dir });
    };

    if (isDouble) {
      makeLeaf(-width * 0.5, 1);
      makeLeaf(width * 0.5, -1);
    } else {
      makeLeaf(-width * 0.5, 1);
    }

    const isAlongX = Math.abs(Math.cos(rotY)) > 0.5;
    const c = isAlongX
      ? addCollider(x - width * 0.5, x + width * 0.5, y, y + height, z - 0.14, z + 0.14, true)
      : addCollider(x - 0.14, x + 0.14, y, y + height, z - width * 0.5, z + width * 0.5, true);

    animatables.push((t, dt) => {
      if (Math.abs(doorState.target - doorState.angle) < 0.002) return;
      doorState.angle += (doorState.target - doorState.angle) * Math.min(1, dt * 8);
      if (isDouble) {
        leaves[0].pivot.rotation.y = doorState.angle * swingDir;
        leaves[1].pivot.rotation.y = -doorState.angle * swingDir;
      } else {
        leaves[0].pivot.rotation.y = doorState.angle * swingDir;
      }
    });

    registerInteractable(leaves.map(l => l.panel), {
      label: () => doorState.open ? `[E] Close ${labelName}` : `[E] Open ${labelName}`,
      act: (audioTrigger) => {
        doorState.open = !doorState.open;
        doorState.target = doorState.open ? 1.48 : 0;
        c.enabled = !doorState.open;
        if (audioTrigger) audioTrigger(doorState.open ? 'doorOpen' : 'doorClose');
      }
    });
  }

  // Interactive Window + Curtains
  function buildWindow(x, y, z, rotY, w, h, withCurtain = false, frosted = false, parentGroup = exteriorGroup) {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    parentGroup.add(wg);

    box(w + 0.14, 0.07, 0.3, mWood, 0, 0.02, 0, wg, false);
    box(w + 0.1, 0.07, 0.28, mWood, 0, h - 0.02, 0, wg, false);
    box(0.07, h, 0.26, mWood, -w * 0.5, h * 0.5, 0, wg, false);
    box(0.07, h, 0.26, mWood, w * 0.5, h * 0.5, 0, wg, false);

    const glassMat = frosted
      ? new THREE.MeshPhysicalMaterial({ color: 0xe6f0ef, transparent: true, opacity: 0.72, roughness: 0.55, side: THREE.DoubleSide })
      : mGlass;

    const panes = [];
    const winState = { open: false, angle: 0, target: 0 };
    const paneW = w * 0.48;
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * w * 0.48, 0.05, 0);
      wg.add(pivot);
      box(paneW, 0.05, 0.045, mWood, -side * paneW * 0.5, h - 0.12, 0, pivot, false);
      box(paneW, 0.05, 0.045, mWood, -side * paneW * 0.5, 0.02, 0, pivot, false);
      box(0.05, h - 0.1, 0.045, mWood, -side * paneW, (h - 0.1) * 0.5, 0, pivot, false);
      const glass = box(paneW - 0.06, h - 0.18, 0.015, glassMat, -side * paneW * 0.5, (h - 0.1) * 0.5, 0, pivot, false);
      panes.push({ pivot, glass, side });
    }

    animatables.push((t, dt) => {
      if (Math.abs(winState.target - winState.angle) < 0.002) return;
      winState.angle += (winState.target - winState.angle) * Math.min(1, dt * 7);
      panes[0].pivot.rotation.y = -winState.angle;
      panes[1].pivot.rotation.y = winState.angle;
    });

    registerInteractable(panes.map(p => p.glass), {
      label: () => winState.open ? '[E] Close Window' : '[E] Open Window',
      act: (audioTrigger) => {
        winState.open = !winState.open;
        winState.target = winState.open ? 1.25 : 0;
        if (audioTrigger) audioTrigger('window');
      }
    });
    openWindows.push(winState);

    if (withCurtain) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, w + 0.36, 8), mWood);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, h + 0.14, -0.22);
      wg.add(rod);

      const cState = { open: false, factor: 0 };
      const panels = [];
      const cGeo = new THREE.PlaneGeometry(w * 0.52, h + 0.25, 2, 4);
      for (const side of [-1, 1]) {
        const cMesh = new THREE.Mesh(cGeo, mCurtain);
        cMesh.position.set(side * w * 0.25, h * 0.5 + 0.05, -0.24);
        wg.add(cMesh);
        panels.push({ mesh: cMesh, side });
      }
      animatables.push((t, dt, windStrength, distToCam) => {
        const tgt = cState.open ? 1 : 0;
        if (Math.abs(tgt - cState.factor) > 0.002) {
          cState.factor += (tgt - cState.factor) * Math.min(1, dt * 6);
        }
        if (distToCam > 24) return;
        const swayAmp = (winState.open ? 0.09 : 0.02) * windStrength;
        panels.forEach(p => {
          p.mesh.scale.x = 1 - cState.factor * 0.68;
          p.mesh.position.x = p.side * (w * 0.25 + cState.factor * w * 0.22);
          p.mesh.rotation.x = Math.sin(t * 2.2 + x + p.side) * swayAmp;
        });
      });
      registerInteractable(panels.map(p => p.mesh), {
        label: () => cState.open ? '[E] Close Curtains' : '[E] Open Curtains',
        act: () => { cState.open = !cState.open; }
      });
    }
  }

  function buildWall(x1, z1, x2, z2, yBot, yTop, thick, openings = [], parentGroup = exteriorGroup) {
    const dx = x2 - x1, dz = z2 - z1;
    const totalLen = Math.hypot(dx, dz);
    const ux = dx / totalLen, uz = dz / totalLen;
    const rotY = Math.atan2(-uz, ux);

    const sorted = [...openings].sort((a, b) => a.pos - b.pos);
    let cursor = 0;

    const placeSolid = (start, end, yb, yt) => {
      const len = end - start;
      const h = yt - yb;
      if (len < 0.04 || h < 0.04) return;
      const mid = (start + end) * 0.5;
      const wx = x1 + ux * mid, wz = z1 + uz * mid;
      queueStaticBox(len, h, thick, mStucco, wx, (yb + yt) * 0.5, wz, parentGroup, true, 0, rotY, 0);
      const hw = Math.abs(ux * len * 0.5) + Math.abs(uz * thick * 0.5);
      const hd = Math.abs(uz * len * 0.5) + Math.abs(ux * thick * 0.5);
      addCollider(wx - hw, wx + hw, yb, yt, wz - hd, wz + hd, true);
    };

    for (const op of sorted) {
      const opStart = op.pos - op.w * 0.5;
      const opEnd = op.pos + op.w * 0.5;
      placeSolid(cursor, opStart, yBot, yTop);
      if (op.sill > 0.01) placeSolid(opStart, opEnd, yBot, yBot + op.sill);
      const opTop = yBot + op.sill + op.h;
      if (opTop < yTop - 0.02) placeSolid(opStart, opEnd, opTop, yTop);

      const wx = x1 + ux * op.pos, wz = z1 + uz * op.pos;
      if (op.type === 'door') {
        buildDoor(wx, yBot, wz, rotY, op.w, op.h, op.double, op.label || 'Door', op.swing ?? 1, parentGroup);
      } else if (op.type === 'window') {
        buildWindow(wx, yBot + op.sill, wz, rotY, op.w, op.h, op.curtain, op.frosted, parentGroup);
      }
      cursor = opEnd;
    }
    placeSolid(cursor, totalLen, yBot, yTop);
  }

  // Light Pool System: logical lights dynamically drive up to maxActiveLights real PointLights
  const lightPool = Array.from({ length: 6 }, () => {
    const pt = new THREE.PointLight(0xffcf87, 0, 12, 1.8);
    houseGroup.add(pt);
    return pt;
  });

  function buildLight(x, y, z, color = 0xffcf87, intensity = 1.65, distance = 11, isExterior = false, style = 'ceiling', parentGroup = structureGroup) {
    const lg = new THREE.Group();
    lg.position.set(x, y, z);
    parentGroup.add(lg);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cc, emissive: 0xffc670, emissiveIntensity: 0.0, roughness: 0.25
    });
    let fixture;
    if (style === 'pendant') {
      box(0.03, 0.45, 0.03, mWood, 0, -0.22, 0, lg, false);
      fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 0.22, 10), mGold);
      fixture.position.y = -0.48;
      lg.add(fixture);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), bulbMat);
      bulb.position.y = -0.56;
      lg.add(bulb);
    } else if (style === 'lantern') {
      box(0.18, 0.04, 0.18, mWood, 0, -0.02, 0, lg, false);
      fixture = new THREE.Mesh(unitBoxGeo, bulbMat);
      fixture.scale.set(0.18, 0.28, 0.18);
      fixture.position.y = -0.18;
      lg.add(fixture);
    } else {
      fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12), bulbMat);
      fixture.position.y = -0.03;
      lg.add(fixture);
    }

    const lState = {
      on: false,
      manualOverride: false,
      localPos: new THREE.Vector3(x, y + (style === 'pendant' ? -0.68 : -0.25), z),
      color: new THREE.Color(color),
      distance,
      bulbMat,
      baseIntensity: intensity,
      currentIntensity: 0,
      isExterior
    };
    roomLights.push(lState);

    registerInteractable([fixture], {
      label: () => lState.on ? '[E] Turn Off Light' : '[E] Turn On Light',
      act: (audioTrigger) => {
        lState.manualOverride = true;
        lState.on = !lState.on;
        if (audioTrigger) audioTrigger('switch');
      }
    });
    return lState;
  }

  function buildLightSwitch(x, y, z, rotY, targetLight, parentGroup = structureGroup) {
    const sw = box(0.1, 0.14, 0.03, mTrim, x, y, z, parentGroup, false);
    sw.rotation.y = rotY;
    const toggle = box(0.03, 0.05, 0.04, mGold, x, y, z, parentGroup, false);
    toggle.rotation.y = rotY;
    registerInteractable([sw, toggle], {
      label: () => targetLight.on ? '[E] Turn Off Light' : '[E] Turn On Light',
      act: (audioTrigger) => {
        targetLight.manualOverride = true;
        targetLight.on = !targetLight.on;
        if (audioTrigger) audioTrigger('switch');
      }
    });
  }

  function buildCeilingFan(x, y, z, parentGroup = groundInteriorGroup) {
    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    parentGroup.add(fg);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6), mWood);
    rod.position.y = -0.17;
    fg.add(rod);

    const spinner = new THREE.Group();
    spinner.position.y = -0.34;
    fg.add(spinner);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.1, 10), mGold);
    spinner.add(hub);

    const blades = [];
    for (let i = 0; i < 4; i++) {
      const b = box(0.75, 0.015, 0.14, mWood, 0, 0, 0, spinner, false);
      const a = i * Math.PI * 0.5;
      b.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
      b.rotation.y = -a;
      b.rotation.x = 0.14;
      blades.push(b);
    }

    const fanState = { on: true, speed: 5.5 };
    animatables.push((t, dt, windStrength, distToCam) => {
      if (distToCam > 28) return;
      const tgt = fanState.on ? 7.5 : 0;
      fanState.speed += (tgt - fanState.speed) * Math.min(1, dt * 2.5);
      if (fanState.speed > 0.01) spinner.rotation.y += fanState.speed * dt;
    });

    registerInteractable([hub, ...blades], {
      label: () => fanState.on ? '[E] Switch Off Fan' : '[E] Switch On Fan',
      act: (audioTrigger) => {
        fanState.on = !fanState.on;
        if (audioTrigger) audioTrigger('switch');
      }
    });
  }

  function buildStaircase(xMin, xMax, zStart, zEnd, yStart, yEnd, stepCount = 15) {
    const w = xMax - xMin;
    const cx = (xMin + xMax) * 0.5;
    const dz = (zEnd - zStart) / stepCount;
    const dy = (yEnd - yStart) / stepCount;
    for (let i = 0; i < stepCount; i++) {
      queueStaticBox(w, Math.abs(dy) + 0.02, Math.abs(dz) + 0.04, mWoodFloor, cx, yStart + (i + 0.5) * dy, zStart + (i + 0.5) * dz, structureGroup, true);
    }
    const len = Math.hypot(zEnd - zStart, yEnd - yStart);
    const pitch = Math.atan2(yEnd - yStart, Math.abs(zEnd - zStart));
    const railDir = zEnd < zStart ? 1 : -1;
    for (const rx of [xMin + 0.05, xMax - 0.05]) {
      queueStaticBox(0.05, 0.9, 0.05, mWood, rx, yStart + 0.45, zStart, structureGroup, false);
      queueStaticBox(0.05, 0.9, 0.05, mWood, rx, yEnd + 0.45, zEnd, structureGroup, false);
      queueStaticBox(0.06, 0.06, len, mWood, rx, (yStart + yEnd) * 0.5 + 0.88, (zStart + zEnd) * 0.5, structureGroup, false, railDir * pitch, 0, 0);
    }
    stairZones.push({
      minX: originX + xMin,
      maxX: originX + xMax,
      zStart: originZ + zStart,
      zEnd: originZ + zEnd,
      yStart,
      yEnd
    });
  }

  /* ==========================================================================
     1. STAGE 1: EXTERIOR SHELL, PLINTH, PORCH, ROOFS, STAIRS & WALLS
     ========================================================================== */
  const Y0 = 0.45;
  const Y1 = 3.75;
  const Y2 = 7.05;
  const Y3 = 9.45;

  // Plinth & floor finishes
  queueStaticBox(16.8, Y0 + 0.1, 14.2, mPlinth, 0, (Y0 - 0.1) * 0.5, 0.9, exteriorGroup, true);
  queueStaticBox(10.8, 0.04, 11.4, mMarble, -2.8, Y0 + 0.01, -0.1, structureGroup, false);
  queueStaticBox(5.4, 0.04, 5.6, mWoodFloor, -5.5, Y0 + 0.015, -3.0, structureGroup, false);
  queueStaticBox(5.4, 0.04, 3.8, mBathTile, 5.5, Y0 + 0.015, 3.7, structureGroup, false);
  queueStaticBox(5.4, 0.04, 7.6, mBathTile, 5.5, Y0 + 0.015, -2.0, structureGroup, false);
  queueStaticBox(16.8, 0.04, 2.4, mBathTile, 0, Y0 + 0.015, 6.8, exteriorGroup, false);
  addFloorZone(-8.3, 8.3, -5.8, 8.0, Y0 + 0.03);

  // Portico steps
  for (let s = 0; s < 3; s++) {
    queueStaticBox(4.0, 0.15, 0.52, mPlinth, 0, 0.08 + s * 0.13, 9.2 - s * 0.45, exteriorGroup, true);
  }
  stairZones.push({ minX: originX - 2.0, maxX: originX + 2.0, zStart: originZ + 9.45, zEnd: originZ + 8.0, yStart: 0.0, yEnd: Y0 + 0.03 });

  // Carport slab, pillars & parked white luxury sedan
  queueStaticBox(5.6, 0.12, 8.8, mDrive, 11.1, 0.05, 2.9, exteriorGroup, false);
  addFloorZone(8.3, 14.0, -1.6, 7.5, 0.11);
  buildPillar(13.3, 0.1, 3.45, 6.6, 0.2);
  buildPillar(13.3, 0.1, 3.45, -0.8, 0.2);
  addCollider(13.0, 13.6, 0, 3.5, 6.3, 6.9);
  addCollider(13.0, 13.6, 0, 3.5, -1.1, -0.5);

  // White Luxury Sedan (static batched car body + tires)
  {
    const mCarPaint = new THREE.MeshPhysicalMaterial({ color: 0xf6f6f2, roughness: 0.15, metalness: 0.3, clearcoat: 0.8, envMap });
    const mTire = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.85 });
    const mHeadlight = new THREE.MeshStandardMaterial({ color: 0xfffae0, emissive: 0xfff0c0, emissiveIntensity: 0.35 });
    const cx = 10.9, cy = 0.12, cz = 2.8;
    queueStaticBox(1.88, 0.62, 4.45, mCarPaint, cx, cy + 0.56, cz, exteriorGroup, true);
    queueStaticBox(1.58, 0.52, 2.25, mCarPaint, cx, cy + 1.08, cz - 0.25, exteriorGroup, true);
    queueStaticBox(1.6, 0.42, 2.05, mGlass, cx, cy + 1.07, cz - 0.25, exteriorGroup, false);
    queueStaticBox(1.15, 0.24, 0.08, mGranite, cx, cy + 0.46, cz + 2.22, exteriorGroup, false);
    queueStaticBox(0.32, 0.14, 0.08, mHeadlight, cx - 0.68, cy + 0.58, cz + 2.21, exteriorGroup, false);
    queueStaticBox(0.32, 0.14, 0.08, mHeadlight, cx + 0.68, cy + 0.58, cz + 2.21, exteriorGroup, false);
    for (const wx of [-0.9, 0.9]) for (const wz of [-1.35, 1.35]) {
      const wg = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
      wg.rotateZ(Math.PI / 2);
      wg.translate(cx + wx, cy + 0.32, cz + wz);
      queueStaticGeo(wg, mTire, exteriorGroup, false);
    }
    addCollider(9.8, 12.0, 0, 1.8, 0.5, 5.1);
  }

  // Front Veranda Pillars & Charupadi Seating Bench
  [-8.1, -5.2, -2.3, 2.3, 5.3, 8.1].forEach(px => {
    buildPillar(px, Y0, 3.48, 7.75, 0.18);
    addCollider(px - 0.24, px + 0.24, Y0, 3.5, 7.5, 8.0);
  });
  buildPillar(-1.95, Y0, 3.52, 8.95, 0.21);
  buildPillar(1.95, Y0, 3.52, 8.95, 0.21);
  addCollider(-2.25, -1.65, Y0, 3.6, 8.65, 9.25);
  addCollider(1.65, 2.25, Y0, 3.6, 8.65, 9.25);

  const buildCharupadi = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const rot = Math.atan2(-(z2 - z1), x2 - x1);
    const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
    queueStaticBox(len, 0.08, 0.44, mWood, mx - Math.sin(rot) * -0.15, Y0 + 0.46, mz + Math.cos(rot) * -0.15, exteriorGroup, true, 0, rot, 0);
    queueStaticBox(len, 0.06, 0.06, mWood, mx - Math.sin(rot) * 0.24, Y0 + 1.02, mz + Math.cos(rot) * 0.24, exteriorGroup, false, 0, rot, 0);
    for (let sx = -len * 0.45; sx <= len * 0.45; sx += 0.26) {
      const lx = mx + Math.cos(rot) * sx - Math.sin(rot) * 0.12;
      const lz = mz - Math.sin(rot) * sx + Math.cos(rot) * 0.12;
      queueStaticBox(0.055, 0.62, 0.04, mWood, lx, Y0 + 0.72, lz, exteriorGroup, false, 0.26, rot, 0);
    }
    const hw = Math.abs(Math.cos(rot) * len * 0.5) + 0.25;
    const hd = Math.abs(Math.sin(rot) * len * 0.5) + 0.25;
    addCollider(mx - hw, mx + hw, Y0, Y0 + 1.1, mz - hd, mz + hd);
  };
  buildCharupadi(-7.9, 7.75, -2.55, 7.75);
  buildCharupadi(-8.1, 7.55, -8.1, 5.85);
  buildCharupadi(2.55, 7.75, 5.1, 7.75);

  // Exterior & Ground Floor Walls
  const GF_TOP = 3.52;
  buildWall(-8.3, 5.6, 8.3, 5.6, Y0, GF_TOP, 0.24, [
    { type: 'window', pos: 3.1, w: 2.3, sill: 0.55, h: 1.85, curtain: true },
    { type: 'door', pos: 8.3, w: 2.0, sill: 0, h: 2.45, double: true, label: 'Main Entrance Door', swing: 1 },
    { type: 'window', pos: 13.7, w: 1.6, sill: 1.15, h: 1.15, frosted: true },
  ], exteriorGroup);
  buildWall(-8.3, -5.8, 8.3, -5.8, Y0, GF_TOP, 0.24, [
    { type: 'window', pos: 2.7, w: 2.0, sill: 0.7, h: 1.65, curtain: true },
    { type: 'window', pos: 7.4, w: 2.0, sill: 0.7, h: 1.65, curtain: false },
    { type: 'window', pos: 13.6, w: 2.2, sill: 0.9, h: 1.4, curtain: false },
  ], exteriorGroup);
  buildWall(-8.3, -5.8, -8.3, 5.6, Y0, GF_TOP, 0.24, [
    { type: 'window', pos: 2.8, w: 1.8, sill: 0.7, h: 1.65, curtain: true },
    { type: 'window', pos: 8.4, w: 1.9, sill: 0.65, h: 1.75, curtain: true },
  ], exteriorGroup);
  buildWall(8.3, -5.8, 8.3, 5.6, Y0, GF_TOP, 0.24, [
    { type: 'window', pos: 2.2, w: 1.8, sill: 0.95, h: 1.4, curtain: false },
    { type: 'door', pos: 6.2, w: 1.05, sill: 0, h: 2.35, double: false, label: 'Carport Side Door', swing: -1 },
  ], exteriorGroup);

  // Ground Interior Walls + Staircase 1
  buildWall(-2.8, -5.8, -2.8, 0.2, Y0, GF_TOP, 0.18, [
    { type: 'door', pos: 3.4, w: 1.05, sill: 0, h: 2.3, double: false, label: 'Guest Bedroom Door', swing: 1 }
  ], structureGroup);
  buildWall(-8.3, 0.2, -2.8, 0.2, Y0, GF_TOP, 0.18, [], structureGroup);
  buildWall(2.8, -5.8, 2.8, 5.6, Y0, GF_TOP, 0.18, [
    { type: 'door', pos: 3.2, w: 1.15, sill: 0, h: 2.35, double: false, label: 'Kitchen Door', swing: 1 },
    { type: 'door', pos: 9.5, w: 0.95, sill: 0, h: 2.25, double: false, label: 'Bathroom Door', swing: -1 }
  ], structureGroup);
  buildWall(2.8, 1.8, 8.3, 1.8, Y0, GF_TOP, 0.18, [], structureGroup);
  buildStaircase(0.95, 2.55, 0.2, -4.2, Y0 + 0.03, Y1 + 0.03, 15);

  // First Floor Slabs, Balconies & Flared Lattice Screen
  const slabThick = 0.24;
  queueStaticBox(9.2, slabThick, 10.0, mWoodFloor, -3.7, Y1 - slabThick * 0.5, -0.8, structureGroup, true);
  addFloorZone(-8.3, 0.9, -5.8, 4.2, Y1 + 0.02);
  queueStaticBox(5.6, slabThick, 10.0, mWoodFloor, 5.5, Y1 - slabThick * 0.5, -0.8, structureGroup, true);
  addFloorZone(2.7, 8.3, -5.8, 4.2, Y1 + 0.02);
  queueStaticBox(1.8, slabThick, 1.6, mWoodFloor, 1.8, Y1 - slabThick * 0.5, -5.0, structureGroup, true);
  addFloorZone(0.9, 2.7, -5.8, -4.2, Y1 + 0.02);
  queueStaticBox(1.8, slabThick, 3.9, mWoodFloor, 1.8, Y1 - slabThick * 0.5, 2.25, structureGroup, true);
  addFloorZone(0.9, 2.7, 0.3, 4.2, Y1 + 0.02);

  queueStaticBox(0.08, 0.95, 4.5, mWood, 0.92, Y1 + 0.48, -1.95, structureGroup, false);
  queueStaticBox(1.8, 0.95, 0.08, mWood, 1.8, Y1 + 0.48, 0.32, structureGroup, false);
  addCollider(0.84, 1.0, Y1, Y1 + 1.1, -4.2, 0.36);
  addCollider(0.9, 2.7, Y1, Y1 + 1.1, 0.24, 0.4);

  // Left Open Terrace & Central Covered Balcony
  queueStaticBox(5.5, 0.22, 1.9, mBathTile, -5.55, Y1 - 0.11, 5.15, exteriorGroup, true);
  addFloorZone(-8.3, -2.8, 4.2, 6.1, Y1 + 0.02);
  queueStaticBox(5.5, 0.95, 0.18, mStucco, -5.55, Y1 + 0.48, 6.02, exteriorGroup, true);
  queueStaticBox(0.18, 0.95, 1.9, mStucco, -8.21, Y1 + 0.48, 5.15, exteriorGroup, true);
  addCollider(-8.3, -2.8, Y1, Y1 + 1.2, 5.9, 6.15);
  addCollider(-8.35, -8.1, Y1, Y1 + 1.2, 4.2, 6.15);

  queueStaticBox(5.6, 0.22, 2.1, mWoodFloor, 0, Y1 - 0.11, 5.25, exteriorGroup, true);
  addFloorZone(-2.8, 2.8, 4.2, 6.3, Y1 + 0.02);
  queueStaticBox(5.6, 0.1, 0.12, mWood, 0, Y1 + 0.95, 6.24, exteriorGroup, false);
  for (let bx = -2.6; bx <= 2.6; bx += 0.36) {
    queueStaticBox(0.05, 0.95, 0.05, mWood, bx, Y1 + 0.48, 6.24, exteriorGroup, false);
  }
  addCollider(-2.8, 2.8, Y1, Y1 + 1.2, 6.15, 6.35);
  addCollider(2.7, 2.9, Y1, Y1 + 1.2, 4.2, 6.3);

  // Signature Flared Dark-Wood Lattice Screen (static batched!)
  {
    const yBot = Y1 + 0.95, yTop = 6.72, zBot = 6.26, zTop = 6.95, wBot = 2.8, wTop = 3.55;
    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      queueStaticBox((wBot + (wTop - wBot) * f) * 2, 0.065, 0.075, mWood, 0, yBot + (yTop - yBot) * f, zBot + (zTop - zBot) * f, exteriorGroup, false);
    }
    const flarePitch = Math.atan2(zTop - zBot, yTop - yBot);
    for (let k = -6; k <= 6; k++) {
      const frac = k / 6;
      const xB = frac * wBot, xT = frac * wTop;
      const len = Math.hypot(xT - xB, yTop - yBot, zTop - zBot);
      const roll = -Math.atan2(xT - xB, yTop - yBot);
      queueStaticBox(0.065, len, 0.07, mWood, (xB + xT) * 0.5, (yBot + yTop) * 0.5, (zBot + zTop) * 0.5, exteriorGroup, false, flarePitch, 0, roll);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i <= 4; i++) {
        const f = i / 4;
        const depth = zBot + (zTop - zBot) * f - 4.25;
        queueStaticBox(0.065, 0.06, depth, mWood, s * (wBot + (wTop - wBot) * f), yBot + (yTop - yBot) * f, 4.25 + depth * 0.5, exteriorGroup, false);
      }
    }
  }

  // First Floor Walls + Staircase 2
  const F1_TOP = 6.80;
  buildWall(-8.3, 4.2, 8.3, 4.2, Y1, F1_TOP, 0.22, [
    { type: 'door', pos: 2.8, w: 1.6, sill: 0, h: 2.35, double: true, label: 'Terrace Balcony Door', swing: 1 },
    { type: 'door', pos: 8.3, w: 1.8, sill: 0, h: 2.35, double: true, label: 'Central Balcony Door', swing: 1 },
    { type: 'window', pos: 13.7, w: 2.3, sill: 0.6, h: 1.75, curtain: true },
  ], exteriorGroup);
  buildWall(-8.3, -5.8, 8.3, -5.8, Y1, F1_TOP, 0.22, [
    { type: 'window', pos: 2.8, w: 2.0, sill: 0.7, h: 1.65, curtain: true },
    { type: 'window', pos: 8.3, w: 1.8, sill: 0.7, h: 1.65, curtain: false },
    { type: 'window', pos: 13.8, w: 1.6, sill: 1.15, h: 1.15, frosted: true },
  ], exteriorGroup);
  buildWall(-8.3, -5.8, -8.3, 4.2, Y1, F1_TOP, 0.22, [
    { type: 'window', pos: 3.0, w: 1.8, sill: 0.7, h: 1.65, curtain: true },
    { type: 'window', pos: 7.4, w: 1.8, sill: 0.7, h: 1.65, curtain: true },
  ], exteriorGroup);
  buildWall(8.3, -5.8, 8.3, 4.2, Y1, F1_TOP, 0.22, [
    { type: 'window', pos: 2.6, w: 1.5, sill: 1.15, h: 1.15, frosted: true },
    { type: 'window', pos: 7.2, w: 2.0, sill: 0.7, h: 1.65, curtain: true },
  ], exteriorGroup);

  buildWall(-2.8, -5.8, -2.8, 4.2, Y1, F1_TOP, 0.18, [
    { type: 'door', pos: 7.3, w: 1.05, sill: 0, h: 2.3, double: false, label: 'Master Bedroom Door', swing: -1 }
  ], structureGroup);
  buildWall(2.8, -5.8, 2.8, 4.2, Y1, F1_TOP, 0.18, [
    { type: 'door', pos: 0.9, w: 0.95, sill: 0, h: 2.25, double: false, label: 'Upper Bathroom Door', swing: 1 },
    { type: 'door', pos: 7.6, w: 1.05, sill: 0, h: 2.3, double: false, label: 'Bedroom 2 Door', swing: 1 }
  ], structureGroup);
  buildWall(2.8, -0.4, 8.3, -0.4, Y1, F1_TOP, 0.18, [], structureGroup);
  buildStaircase(-2.6, -1.2, -1.0, -4.6, Y1 + 0.03, Y2 + 0.03, 14);

  // Upper Tower Loft Slabs & Clerestory Walls
  queueStaticBox(4.3, 0.24, 5.8, mWoodFloor, 1.05, Y2 - 0.12, -2.1, structureGroup, true);
  addFloorZone(-1.1, 3.2, -5.0, 0.8, Y2 + 0.02);
  queueStaticBox(2.1, 0.24, 1.7, mWoodFloor, -2.15, Y2 - 0.12, -0.05, structureGroup, true);
  addFloorZone(-3.2, -1.1, -0.9, 0.8, Y2 + 0.02);
  queueStaticBox(0.5, 0.24, 4.1, mWoodFloor, -2.95, Y2 - 0.12, -2.95, structureGroup, false);
  queueStaticBox(0.08, 0.9, 3.8, mWood, -1.1, Y2 + 0.45, -2.8, structureGroup, false);
  queueStaticBox(1.6, 0.9, 0.08, mWood, -1.9, Y2 + 0.45, -0.9, structureGroup, false);
  addCollider(-1.16, -1.04, Y2, Y2 + 1.0, -4.7, -0.9);
  addCollider(-2.7, -1.1, Y2, Y2 + 1.0, -0.96, -0.84);

  buildWall(-3.2, 0.8, 3.2, 0.8, Y2, Y3, 0.22, [{ type: 'window', pos: 3.2, w: 4.4, sill: 1.05, h: 0.95 }], exteriorGroup);
  buildWall(-3.2, -5.0, 3.2, -5.0, Y2, Y3, 0.22, [{ type: 'window', pos: 3.2, w: 4.4, sill: 1.05, h: 0.95 }], exteriorGroup);
  buildWall(-3.2, -5.0, -3.2, 0.8, Y2, Y3, 0.22, [{ type: 'window', pos: 2.9, w: 3.8, sill: 1.05, h: 0.95 }], exteriorGroup);
  buildWall(3.2, -5.0, 3.2, 0.8, Y2, Y3, 0.22, [{ type: 'window', pos: 2.9, w: 3.8, sill: 1.05, h: 0.95 }], exteriorGroup);

  // Multi-Tiered Terracotta Roofs
  roofSlope([-8.9, 3.45, 8.35], [8.9, 3.45, 8.35], [8.4, 4.45, 5.45], [-8.4, 4.45, 5.45]);
  roofSlope([-8.9, 3.45, -6.3], [-8.9, 3.45, 8.35], [-8.4, 4.45, 5.45], [-8.4, 4.45, -5.8]);
  queueStaticBox(17.9, 0.14, 0.1, mWood, 0, 3.42, 8.35, exteriorGroup, false);
  queueStaticBox(0.1, 0.14, 14.7, mWood, -8.9, 3.42, 1.0, exteriorGroup, false);
  frontGable(0, 9.45, 7.2, 2.35, 3.48, 4.95, true);
  hipRoof(8.2, 14.1, -1.5, 7.3, 3.42, 4.95, 2.6, 2.6);
  frontGable(11.15, 7.45, 4.5, 2.45, 3.44, 4.85, true);
  hipRoof(-9.2, 9.2, -6.6, 5.1, 6.72, 9.15, 4.8, 4.5);
  frontGable(0, 7.05, 3.5, 3.7, 6.72, 8.48, true);
  buildDormer(-4.9, 7.25, 2.4);
  buildDormer(4.9, 7.25, 2.4);
  hipRoof(-4.0, 4.0, -5.8, 1.6, Y3 - 0.05, Y3 + 1.55, 3.8, 2.8);

  // Room & Exterior Lights + Wall Switches
  const lPorch = buildLight(0, 3.42, 8.5, 0xffcc7a, 1.8, 11, true, 'lantern', exteriorGroup);
  const lVeranda = buildLight(-5.4, 3.42, 6.8, 0xffcc7a, 1.4, 10, true, 'lantern', exteriorGroup);
  const lCarport = buildLight(11.1, 3.38, 3.0, 0xffdf9e, 1.7, 11, true, 'ceiling', exteriorGroup);

  const lLiving = buildLight(-5.2, 3.46, 3.0, 0xffd592, 2.2, 12, false, 'pendant', groundInteriorGroup);
  const lFoyer = buildLight(0.0, 3.46, 3.2, 0xffd592, 1.9, 10, false, 'pendant', groundInteriorGroup);
  const lDining = buildLight(-0.8, 3.46, -2.8, 0xffcf88, 2.0, 10, false, 'pendant', groundInteriorGroup);
  const lKitchen = buildLight(5.5, 3.46, -3.0, 0xfff0d0, 2.1, 10, false, 'ceiling', groundInteriorGroup);
  const lGuestBed = buildLight(-5.5, 3.46, -2.8, 0xffcf8a, 1.6, 9, false, 'ceiling', groundInteriorGroup);
  const lGroundBath = buildLight(5.5, 3.46, 3.7, 0xfff4e0, 1.5, 8, false, 'ceiling', groundInteriorGroup);

  const lLounge = buildLight(-0.5, 6.74, 2.0, 0xffd490, 2.1, 11, false, 'pendant', firstInteriorGroup);
  const lMaster = buildLight(-5.5, 6.74, -0.8, 0xffcf8a, 1.9, 10, false, 'ceiling', firstInteriorGroup);
  const lBed2 = buildLight(5.5, 6.74, 1.9, 0xffd292, 1.8, 9, false, 'ceiling', firstInteriorGroup);
  const lUpperBath = buildLight(5.5, 6.74, -3.0, 0xfff4e0, 1.5, 8, false, 'ceiling', firstInteriorGroup);
  const lTower = buildLight(0.2, Y3 - 0.08, -2.0, 0xffd488, 2.0, 10, false, 'pendant', towerInteriorGroup);

  buildLightSwitch(-1.35, Y0 + 1.3, 5.44, 0, lFoyer, groundInteriorGroup);
  buildLightSwitch(-2.95, Y0 + 1.3, 5.44, 0, lLiving, groundInteriorGroup);
  buildLightSwitch(2.68, Y0 + 1.3, -1.6, Math.PI * 0.5, lKitchen, groundInteriorGroup);
  buildLightSwitch(-2.68, Y0 + 1.3, -1.5, Math.PI * 0.5, lGuestBed, groundInteriorGroup);
  buildLightSwitch(2.94, Y0 + 1.3, 2.8, Math.PI * 0.5, lGroundBath, groundInteriorGroup);
  buildLightSwitch(-2.68, Y1 + 1.3, 2.4, Math.PI * 0.5, lMaster, firstInteriorGroup);
  buildLightSwitch(2.94, Y1 + 1.3, 0.9, Math.PI * 0.5, lBed2, firstInteriorGroup);
  buildLightSwitch(-0.9, Y2 + 1.3, -0.95, 0, lTower, towerInteriorGroup);

  // Flush exterior & structural batches immediately
  flushStaticBatches();

  /* ==========================================================================
     2. STAGE 2 (LAZY): INTERIOR FURNITURE, PROPS & COLLIDERS
     ========================================================================== */
  // Register furniture colliders upfront so walls/furniture bounds are always consistent
  addCollider(-7.4, -3.8, Y0, Y0 + 1.0, 0.85, 1.85);   // Living sofa
  addCollider(-2.05, 0.25, Y0, Y0 + 1.0, -3.45, -2.15); // Dining table
  addCollider(3.3, 8.15, Y0, Y0 + 1.1, -5.7, -4.9);     // Kitchen counter back
  addCollider(7.35, 8.15, Y0, Y0 + 1.1, -4.9, -0.5);    // Kitchen counter side
  addCollider(3.0, 3.9, Y0, Y0 + 2.0, 0.65, 1.45);      // Fridge
  addCollider(-6.6, -4.6, Y0, Y0 + 1.0, -5.0, -2.8);    // Guest bed
  addCollider(-2.55, -0.2, Y1, Y1 + 0.9, 1.2, 2.15);    // Lounge sofa
  addCollider(-6.7, -4.5, Y1, Y1 + 1.0, -3.6, -1.6);    // Master bed
  addCollider(4.6, 6.7, Y1, Y1 + 1.0, 1.3, 3.3);        // Bed 2

  let interiorLoaded = false;
  let onInteractablesChanged = null;

  function buildMovableChair(x, y, z, rotY, parentGroup) {
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    cg.rotation.y = rotY;
    parentGroup.add(cg);
    const seat = box(0.46, 0.05, 0.46, mWood, 0, 0.46, 0, cg, false);
    box(0.46, 0.48, 0.05, mWood, 0, 0.72, -0.21, cg, false);
    for (const lx of [-0.19, 0.19]) for (const lz of [-0.19, 0.19]) {
      box(0.05, 0.45, 0.05, mWood, lx, 0.225, lz, cg, false);
    }
    let pulled = false, offset = 0;
    animatables.push((t, dt) => {
      const tgt = pulled ? 0.38 : 0;
      if (Math.abs(tgt - offset) < 0.002) return;
      offset += (tgt - offset) * Math.min(1, dt * 7);
      cg.position.x = x - Math.sin(rotY) * offset;
      cg.position.z = z - Math.cos(rotY) * offset;
    });
    registerInteractable([seat], {
      label: () => pulled ? '[E] Push Chair In' : '[E] Pull Chair Out',
      act: () => { pulled = !pulled; }
    });
  }

  function buildBedroomSet(cx, y, cz, bedRotY, parentGroup) {
    const bg = new THREE.Group();
    bg.position.set(cx, y, cz);
    bg.rotation.y = bedRotY;
    parentGroup.add(bg);
    box(1.9, 0.32, 2.15, mWood, 0, 0.16, 0, bg, false);
    box(1.9, 1.15, 0.1, mWood, 0, 0.58, -1.04, bg, false);
    box(1.78, 0.22, 2.02, mFabricCream, 0, 0.42, 0.02, bg, false);
    box(1.79, 0.08, 1.35, mFabricTerracotta, 0, 0.51, 0.35, bg, false);
    box(0.66, 0.12, 0.4, mFabricCream, -0.44, 0.58, -0.75, bg, false);
    box(0.66, 0.12, 0.4, mFabricCream, 0.44, 0.58, -0.75, bg, false);

    const nsX = 1.32, nsZ = -0.82;
    box(0.54, 0.54, 0.48, mWood, nsX, 0.27, nsZ, bg, false);
    const drawer = box(0.46, 0.16, 0.44, mWoodMatte, nsX, 0.36, nsZ + 0.03, bg, false);
    box(0.14, 0.03, 0.04, mGold, 0, 0, 0.23, drawer, false);
    const dState = { open: false, slide: 0 };
    animatables.push((t, dt) => {
      const tgt = dState.open ? 0.26 : 0;
      if (Math.abs(tgt - dState.slide) < 0.002) return;
      dState.slide += (tgt - dState.slide) * Math.min(1, dt * 8);
      drawer.position.z = nsZ + 0.03 + dState.slide;
    });
    registerInteractable([drawer], {
      label: () => dState.open ? '[E] Close Drawer' : '[E] Open Drawer',
      act: (audioTrigger) => { dState.open = !dState.open; if (audioTrigger) audioTrigger('drawer'); }
    });
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.22, 8), mGold);
    lampBase.position.set(nsX, 0.65, nsZ);
    bg.add(lampBase);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.18, 10), mFabricCream);
    shade.position.set(nsX, 0.82, nsZ);
    bg.add(shade);
  }

  function ensureInteriorBuilt() {
    if (interiorLoaded) return;
    interiorLoaded = true;

    // Ceiling fans
    buildCeilingFan(-5.2, 3.48, 3.0, groundInteriorGroup);
    buildCeilingFan(-5.5, 3.48, -2.8, groundInteriorGroup);
    buildCeilingFan(-0.5, 6.76, 2.0, firstInteriorGroup);
    buildCeilingFan(-5.5, 6.76, -0.8, firstInteriorGroup);
    buildCeilingFan(5.5, 6.76, 1.9, firstInteriorGroup);

    // Living Room (Ground Floor)
    const mRug = new THREE.MeshStandardMaterial({ map: tex.rugMap, roughness: 0.92 });
    box(3.8, 0.02, 2.8, mRug, -5.2, Y0 + 0.04, 3.0, groundInteriorGroup, false);
    queueStaticBox(2.8, 0.36, 0.92, mFabricCream, -5.2, Y0 + 0.22, 1.35, groundInteriorGroup, false);
    queueStaticBox(2.8, 0.56, 0.22, mFabricCream, -5.2, Y0 + 0.52, 0.98, groundInteriorGroup, false);
    queueStaticBox(0.92, 0.36, 2.2, mFabricCream, -6.9, Y0 + 0.22, 2.3, groundInteriorGroup, false);
    queueStaticBox(0.22, 0.56, 2.2, mFabricCream, -7.25, Y0 + 0.52, 2.3, groundInteriorGroup, false);
    queueStaticBox(1.4, 0.07, 0.85, mWood, -5.1, Y0 + 0.44, 2.95, groundInteriorGroup, false);
    for (const lx of [-0.6, 0.6]) for (const lz of [-0.34, 0.34]) {
      queueStaticBox(0.07, 0.42, 0.07, mWood, -5.1 + lx, Y0 + 0.21, 2.95 + lz, groundInteriorGroup, false);
    }
    const teaTray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.08, 10), mGold);
    teaTray.position.set(-5.1, Y0 + 0.51, 2.95);
    detailGroup.add(teaTray);

    // Interactive Television
    queueStaticBox(2.1, 0.52, 0.48, mWood, -5.2, Y0 + 0.28, 4.95, groundInteriorGroup, false);
    queueStaticBox(1.88, 1.08, 0.07, mGranite, -5.2, Y0 + 1.18, 5.05, groundInteriorGroup, false);
    const tvCanvas = document.createElement('canvas');
    tvCanvas.width = 128; tvCanvas.height = 72;
    const tvCtx = tvCanvas.getContext('2d');
    const tvTex = new THREE.CanvasTexture(tvCanvas);
    tvTex.userData = { owned: true };
    const tvMat = new THREE.MeshStandardMaterial({
      color: 0x111316, map: tvTex, emissive: 0xffffff, emissiveMap: tvTex, emissiveIntensity: 0.0, roughness: 0.2
    });
    const tvScreen = box(1.76, 0.96, 0.08, tvMat, -5.2, Y0 + 1.18, 5.03, groundInteriorGroup, false);
    const tvState = { on: false, accum: 0 };
    animatables.push((t, dt) => {
      if (!tvState.on) return;
      tvState.accum += dt;
      if (tvState.accum < 0.08) return; // ~12fps TV frame update saves canvas uploads
      tvState.accum = 0;
      const g = tvCtx.createLinearGradient(0, 0, 0, 72);
      g.addColorStop(0, `hsl(${195 + Math.sin(t * 0.4) * 15}, 65%, 55%)`);
      g.addColorStop(0.55, '#2d6a3e');
      g.addColorStop(1, '#12301b');
      tvCtx.fillStyle = g;
      tvCtx.fillRect(0, 0, 128, 72);
      for (let i = 0; i < 4; i++) {
        tvCtx.fillStyle = 'rgba(130, 210, 95, 0.35)';
        tvCtx.beginPath();
        tvCtx.arc(20 + i * 26 + Math.sin(t + i) * 6, 48 + Math.cos(t * 0.8 + i) * 4, 14, 0, Math.PI * 2);
        tvCtx.fill();
      }
      tvTex.needsUpdate = true;
    });
    registerInteractable([tvScreen], {
      label: () => tvState.on ? '[E] Turn Off TV' : '[E] Turn On TV',
      act: (audioTrigger) => {
        tvState.on = !tvState.on;
        tvMat.emissiveIntensity = tvState.on ? 0.95 : 0.0;
        if (audioTrigger) audioTrigger('switch');
      }
    });

    // Dining Room (Ground Floor)
    queueStaticBox(2.2, 0.08, 1.15, mWood, -0.9, Y0 + 0.76, -2.8, groundInteriorGroup, false);
    for (const lx of [-0.95, 0.95]) for (const lz of [-0.46, 0.46]) {
      queueStaticBox(0.08, 0.74, 0.08, mWood, -0.9 + lx, Y0 + 0.37, -2.8 + lz, groundInteriorGroup, false);
    }
    buildMovableChair(-1.45, Y0 + 0.03, -3.65, 0, groundInteriorGroup);
    buildMovableChair(-0.35, Y0 + 0.03, -3.65, 0, groundInteriorGroup);
    buildMovableChair(-1.45, Y0 + 0.03, -1.95, Math.PI, groundInteriorGroup);
    buildMovableChair(-0.35, Y0 + 0.03, -1.95, Math.PI, groundInteriorGroup);

    // Kitchen (Ground Floor)
    queueStaticBox(4.8, 0.88, 0.72, mWood, 5.7, Y0 + 0.46, -5.32, groundInteriorGroup, false);
    queueStaticBox(4.85, 0.06, 0.76, mGranite, 5.7, Y0 + 0.92, -5.32, groundInteriorGroup, false);
    queueStaticBox(0.72, 0.88, 4.4, mWood, 7.75, Y0 + 0.46, -2.7, groundInteriorGroup, false);
    queueStaticBox(0.76, 0.06, 4.45, mGranite, 7.75, Y0 + 0.92, -2.7, groundInteriorGroup, false);
    box(0.68, 0.05, 0.48, mChrome, 7.75, Y0 + 0.95, -2.4, detailGroup, false);
    box(0.04, 0.28, 0.04, mChrome, 7.98, Y0 + 1.09, -2.4, detailGroup, false);
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 10), mChrome);
    kettle.position.set(5.2, Y0 + 1.04, -5.25);
    detailGroup.add(kettle);

    for (let i = 0; i < 3; i++) {
      const cx = 4.2 + i * 1.15;
      queueStaticBox(1.08, 0.72, 0.38, mWoodMatte, cx, Y0 + 2.18, -5.48, groundInteriorGroup, false);
      const cabPivot = new THREE.Group();
      cabPivot.position.set(cx - 0.52, Y0 + 2.18, -5.28);
      groundInteriorGroup.add(cabPivot);
      const cabDoor = box(1.04, 0.68, 0.04, mWood, 0.52, 0, 0, cabPivot, false);
      box(0.03, 0.14, 0.06, mGold, 0.92, 0, 0.03, cabPivot, false);
      const cSt = { open: false, ang: 0 };
      animatables.push((t, dt) => {
        const tgt = cSt.open ? -1.4 : 0;
        if (Math.abs(tgt - cSt.ang) < 0.002) return;
        cSt.ang += (tgt - cSt.ang) * Math.min(1, dt * 8);
        cabPivot.rotation.y = cSt.ang;
      });
      registerInteractable([cabDoor], {
        label: () => cSt.open ? '[E] Close Cabinet' : '[E] Open Cabinet',
        act: (audioTrigger) => { cSt.open = !cSt.open; if (audioTrigger) audioTrigger('drawer'); }
      });
    }

    // Refrigerator
    {
      const rf = new THREE.Group();
      rf.position.set(3.45, Y0 + 0.02, 1.05);
      groundInteriorGroup.add(rf);
      box(0.86, 1.92, 0.72, mChrome, 0, 0.96, 0, rf, false);
      const rfGlow = new THREE.MeshStandardMaterial({ color: 0xe6f8ff, emissive: 0xbfeaff, emissiveIntensity: 0 });
      box(0.72, 1.65, 0.06, rfGlow, 0, 0.98, -0.32, rf, false);
      for (const sy of [0.55, 0.95, 1.35]) box(0.72, 0.03, 0.58, mGlass, 0, sy, -0.02, rf, false);
      const rfPivot = new THREE.Group();
      rfPivot.position.set(-0.42, 0.96, -0.37);
      rf.add(rfPivot);
      const rfDoor = box(0.84, 1.88, 0.06, mChrome, 0.42, 0, 0, rfPivot, false);
      box(0.03, 0.45, 0.08, mGranite, 0.76, 0.1, -0.04, rfPivot, false);
      const rfSt = { open: false, ang: 0 };
      animatables.push((t, dt) => {
        const tgt = rfSt.open ? 1.55 : 0;
        if (Math.abs(tgt - rfSt.ang) < 0.002) return;
        rfSt.ang += (tgt - rfSt.ang) * Math.min(1, dt * 7);
        rfPivot.rotation.y = rfSt.ang;
        rfGlow.emissiveIntensity = rfSt.open ? 0.9 : 0;
      });
      registerInteractable([rfDoor], {
        label: () => rfSt.open ? '[E] Close Refrigerator' : '[E] Open Refrigerator',
        act: (audioTrigger) => { rfSt.open = !rfSt.open; if (audioTrigger) audioTrigger('doorOpen'); }
      });
    }

    // Guest Bedroom & Ground Bathroom
    buildBedroomSet(-5.6, Y0 + 0.03, -3.9, 0, groundInteriorGroup);
    queueStaticBox(1.7, 2.2, 0.65, mWood, -7.25, Y0 + 1.12, -4.5, groundInteriorGroup, false);
    queueStaticBox(1.6, 0.85, 0.6, mMarble, 6.8, Y0 + 0.44, 5.1, groundInteriorGroup, false);
    queueStaticBox(1.3, 1.05, 0.04, mChrome, 6.8, Y0 + 1.58, 5.42, groundInteriorGroup, false);
    queueStaticBox(0.04, 2.1, 1.5, mGlass, 6.2, Y0 + 1.08, 2.7, groundInteriorGroup, false);

    // First Floor Furniture
    box(2.8, 0.02, 2.2, mRug, -0.7, Y1 + 0.03, 1.8, firstInteriorGroup, false);
    queueStaticBox(2.3, 0.36, 0.88, mFabricSage, -1.35, Y1 + 0.21, 1.65, firstInteriorGroup, false);
    queueStaticBox(0.22, 0.56, 0.88, mFabricSage, -2.38, Y1 + 0.51, 1.65, firstInteriorGroup, false);
    queueStaticBox(1.1, 0.06, 0.65, mWood, -0.2, Y1 + 0.42, 1.8, firstInteriorGroup, false);
    buildBedroomSet(-5.6, Y1 + 0.03, -2.6, Math.PI * 0.5, firstInteriorGroup);
    queueStaticBox(2.2, 2.25, 0.65, mWood, -5.6, Y1 + 1.14, -5.3, firstInteriorGroup, false);
    buildBedroomSet(5.6, Y1 + 0.03, 2.3, -Math.PI * 0.5, firstInteriorGroup);
    queueStaticBox(1.5, 0.76, 0.68, mWood, 4.4, Y1 + 0.39, 0.15, firstInteriorGroup, false);
    buildMovableChair(4.4, Y1 + 0.03, 0.78, Math.PI, firstInteriorGroup);
    queueStaticBox(1.7, 0.85, 0.6, mMarble, 6.8, Y1 + 0.44, -5.2, firstInteriorGroup, false);
    queueStaticBox(1.3, 1.05, 0.04, mChrome, 6.8, Y1 + 1.58, -5.56, firstInteriorGroup, false);
    queueStaticBox(0.04, 2.1, 1.6, mGlass, 6.2, Y1 + 1.08, -1.4, firstInteriorGroup, false);

    // Upper Tower Loft Furniture
    box(2.4, 0.02, 2.2, mRug, 1.0, Y2 + 0.03, -2.0, towerInteriorGroup, false);
    queueStaticBox(0.95, 0.06, 0.95, mWood, 1.2, Y2 + 0.42, -2.0, towerInteriorGroup, false);
    buildMovableChair(1.9, Y2 + 0.03, -2.0, -Math.PI * 0.5, towerInteriorGroup);
    buildMovableChair(0.5, Y2 + 0.03, -2.8, 0.4, towerInteriorGroup);

    flushStaticBatches();
    if (onInteractablesChanged) onInteractablesChanged();
  }

  /* ==========================================================================
     3. UPDATE: LAZY LOADING, FLOOR-BASED VISIBILITY CULLING & LIGHT POOLING
     ========================================================================== */
  const _camLocal = new THREE.Vector3();
  const _scoredLights = [];

  function update(t, dt, windStrength, nightFactor, cameraPos) {
    const distToHouse = Math.hypot(cameraPos.x - originX, cameraPos.z - originZ);

    // Lazy-load interior assets only when user approaches within 42m
    if (!interiorLoaded && distToHouse < 42) {
      ensureInteriorBuilt();
    }

    // Floor & proximity visibility culling (avoid rendering hidden room interiors!)
    const nearInterior = distToHouse < 26;
    detailGroup.visible = distToHouse < 22;
    if (interiorLoaded) {
      const cy = cameraPos.y;
      const onGround = cy < 3.6;
      const onFirst = cy >= 3.2 && cy < 7.0;
      const onTower = cy >= 6.6;
      groundInteriorGroup.visible = nearInterior && (onGround || distToHouse < 16);
      firstInteriorGroup.visible = nearInterior && (onFirst || distToHouse < 16);
      towerInteriorGroup.visible = nearInterior && (onTower || distToHouse < 16);
    } else {
      groundInteriorGroup.visible = firstInteriorGroup.visible = towerInteriorGroup.visible = false;
    }

    // Update room light states & assign pooled PointLights to nearest active lights
    _camLocal.set(cameraPos.x - originX, cameraPos.y, cameraPos.z - originZ);
    const autoExteriorOn = nightFactor > 0.25;
    const autoInteriorOn = nightFactor > 0.35;
    const maxLights = perf ? perf.getConfig().maxActiveLights : 4;

    _scoredLights.length = 0;
    for (const rl of roomLights) {
      if (!rl.manualOverride) {
        rl.on = rl.isExterior ? autoExteriorOn : autoInteriorOn;
      }
      const tgt = rl.on ? rl.baseIntensity * (rl.isExterior ? (0.7 + nightFactor * 0.5) : 1.0) : 0;
      rl.currentIntensity += (tgt - rl.currentIntensity) * Math.min(1, dt * 8);
      rl.bulbMat.emissiveIntensity = rl.on ? 1.4 : 0.0;
      if (rl.currentIntensity > 0.03) {
        const d2 = rl.localPos.distanceToSquared(_camLocal);
        _scoredLights.push({ rl, d2 });
      }
    }
    _scoredLights.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < lightPool.length; i++) {
      const pt = lightPool[i];
      if (i < maxLights && i < _scoredLights.length && distToHouse < 58) {
        const { rl } = _scoredLights[i];
        pt.position.copy(rl.localPos);
        pt.color.copy(rl.color);
        pt.distance = rl.distance;
        pt.intensity = rl.currentIntensity;
      } else {
        pt.intensity = 0;
      }
    }

    if (distToHouse < 48) {
      for (const fn of animatables) {
        fn(t, dt, windStrength, distToHouse);
      }
    }
  }

  return {
    group: houseGroup,
    originX,
    originZ,
    colliders,
    floorZones,
    stairZones,
    interactables,
    ensureInteriorBuilt,
    isInteriorLoaded: () => interiorLoaded,
    setOnInteractablesChanged(fn) { onInteractablesChanged = fn; },
    update,
    dispose() {
      if (perf && perf.disposeHierarchy) perf.disposeHierarchy(houseGroup);
      unitBoxGeo.dispose();
    }
  };
};
