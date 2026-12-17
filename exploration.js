// First-Person / Third-Person Exploration, Mobile Virtual Joystick, Collision Physics & [E] Interaction
window.createExplorer = function (opts) {
  const {
    scene, camera, domElement, house, groundY,
    promptEl, crosshairEl, modeBtnEl,
    mobileHudEl, joyZoneEl, joyKnobEl, jumpBtnEl,
    onPlantBrush, onPointerLockChange
  } = opts;

  const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  const player = {
    mode: 'orbit', // 'orbit' | 'fp' | 'tp'
    pos: new THREE.Vector3(-1.0, 0.0, -24.0),
    vel: new THREE.Vector3(),
    yaw: 0.0,
    pitch: 0.05,
    onGround: true,
    radius: 0.34,
    eyeHeight: 1.66,
    strideDist: 0,
    isIndoors: false
  };

  // Third-person explorer avatar mesh
  const avatar = new THREE.Group();
  avatar.visible = false;
  scene.add(avatar);
  const mSkin = new THREE.MeshStandardMaterial({ color: 0xc58c64, roughness: 0.75 });
  const mShirt = new THREE.MeshStandardMaterial({ color: 0xebe3d3, roughness: 0.85 });
  const mPants = new THREE.MeshStandardMaterial({ color: 0x3b4736, roughness: 0.88 });
  const mHair = new THREE.MeshStandardMaterial({ color: 0x1d1714, roughness: 0.9 });

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 0.16), mPants);
  legL.position.set(-0.1, 0.38, 0);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 0.16), mPants);
  legR.position.set(0.1, 0.38, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.24), mShirt);
  torso.position.set(0, 1.05, 0);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.13), mShirt);
  armL.position.set(-0.28, 1.04, 0);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.13), mShirt);
  armR.position.set(0.28, 1.04, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), mSkin);
  head.position.set(0, 1.5, 0);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.146, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), mHair);
  hair.position.set(0, 1.52, -0.01);
  avatar.add(legL, legR, torso, armL, armR, head, hair);

  // Keyboard & Pointer Lock
  const keys = new Set();
  const onKeyDown = e => {
    keys.add(e.code);
    if (e.code === 'KeyE' && currentTarget) {
      currentTarget.act(playSoundEvent);
      updateInteractionPrompt(null, true);
    }
    if (e.code === 'KeyV') cycleMode();
  };
  const onKeyUp = e => keys.delete(e.code);
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);

  // Touch & Mouse Look state
  let draggingLook = false;
  let lookPointerId = null;
  let lastTouchX = 0, lastTouchY = 0;

  // Virtual Joystick state (mobile)
  const joy = { active: false, id: null, cx: 0, cy: 0, dx: 0, dy: 0, maxR: 42 };
  if (joyZoneEl) {
    joyZoneEl.addEventListener('pointerdown', e => {
      e.stopPropagation();
      joy.active = true;
      joy.id = e.pointerId;
      const r = joyZoneEl.getBoundingClientRect();
      joy.cx = r.left + r.width * 0.5;
      joy.cy = r.top + r.height * 0.5;
      joyZoneEl.setPointerCapture(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });
    joyZoneEl.addEventListener('pointermove', e => {
      if (!joy.active || e.pointerId !== joy.id) return;
      updateJoy(e.clientX, e.clientY);
    });
    const endJoy = e => {
      if (!joy.active || e.pointerId !== joy.id) return;
      joy.active = false;
      joy.id = null;
      joy.dx = joy.dy = 0;
      if (joyKnobEl) joyKnobEl.style.transform = 'translate(0px, 0px)';
    };
    joyZoneEl.addEventListener('pointerup', endJoy);
    joyZoneEl.addEventListener('pointercancel', endJoy);
  }
  function updateJoy(px, py) {
    let dx = px - joy.cx, dy = py - joy.cy;
    const len = Math.hypot(dx, dy);
    if (len > joy.maxR) { dx = dx / len * joy.maxR; dy = dy / len * joy.maxR; }
    joy.dx = dx / joy.maxR;
    joy.dy = dy / joy.maxR;
    if (joyKnobEl) joyKnobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  }

  let mobileJumpQueued = false;
  if (jumpBtnEl) {
    jumpBtnEl.addEventListener('pointerdown', e => {
      e.stopPropagation();
      mobileJumpQueued = true;
    });
  }

  domElement.addEventListener('pointerdown', e => {
    if (player.mode === 'orbit') return;
    if (!isTouchDevice && e.button === 0 && !document.pointerLockElement && domElement.requestPointerLock) {
      try { domElement.requestPointerLock(); } catch (_) {}
    }
    draggingLook = true;
    lookPointerId = e.pointerId;
    lastTouchX = e.clientX;
    lastTouchY = e.clientY;
  });
  const onPointerUpLook = e => {
    if (e.pointerId === lookPointerId || !isTouchDevice) {
      draggingLook = false;
      lookPointerId = null;
    }
  };
  const onPointerMoveLook = e => {
    if (player.mode === 'orbit') return;
    const locked = document.pointerLockElement === domElement;
    if (!locked && (!draggingLook || (isTouchDevice && e.pointerId !== lookPointerId))) return;
    const dx = locked ? (e.movementX || 0) : (e.clientX - lastTouchX);
    const dy = locked ? (e.movementY || 0) : (e.clientY - lastTouchY);
    lastTouchX = e.clientX;
    lastTouchY = e.clientY;
    const sens = locked ? 0.0024 : 0.0042;
    player.yaw -= dx * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch - dy * sens, -1.35, 1.25);
  };
  addEventListener('pointerup', onPointerUpLook);
  addEventListener('pointercancel', onPointerUpLook);
  addEventListener('pointermove', onPointerMoveLook);

  const onLockChange = () => {
    if (onPointerLockChange) onPointerLockChange(document.pointerLockElement === domElement);
  };
  document.addEventListener('pointerlockchange', onLockChange);

  // Ground, floor slab, and stair height sampler
  function sampleSupportHeight(x, z, refY) {
    let bestY = groundY(x, z);
    for (const s of house.stairZones) {
      if (x >= s.minX - 0.15 && x <= s.maxX + 0.15) {
        const zMin = Math.min(s.zStart, s.zEnd) - 0.25;
        const zMax = Math.max(s.zStart, s.zEnd) + 0.25;
        if (z >= zMin && z <= zMax) {
          const t = THREE.MathUtils.clamp((z - s.zStart) / (s.zEnd - s.zStart), 0, 1);
          const stairY = s.yStart + (s.yEnd - s.yStart) * t;
          if (stairY <= refY + 0.95 && Math.abs(stairY - refY) < 1.5 && stairY > bestY) {
            bestY = stairY;
          }
        }
      }
    }
    for (const f of house.floorZones) {
      if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ) {
        if (f.y <= refY + 0.72 && f.y > bestY) bestY = f.y;
      }
    }
    return bestY;
  }

  function resolveHorizontalCollisions(pos) {
    const r = player.radius;
    const pMinY = pos.y + 0.28;
    const pMaxY = pos.y + 1.65;
    for (const c of house.colliders) {
      if (!c.enabled) continue;
      if (pMaxY <= c.minY || pMinY >= c.maxY) continue;
      const cx = THREE.MathUtils.clamp(pos.x, c.minX, c.maxX);
      const cz = THREE.MathUtils.clamp(pos.z, c.minZ, c.maxZ);
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        const d = Math.sqrt(d2);
        if (d > 1e-5) {
          const push = r - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          const penX = Math.min(pos.x - c.minX, c.maxX - pos.x);
          const penZ = Math.min(pos.z - c.minZ, c.maxZ - pos.z);
          if (penX < penZ) pos.x = (pos.x - c.minX < c.maxX - pos.x) ? c.minX - r : c.maxX + r;
          else pos.z = (pos.z - c.minZ < c.maxZ - pos.z) ? c.minZ - r : c.maxZ + r;
        }
      }
    }
    pos.x = THREE.MathUtils.clamp(pos.x, -56, 56);
    pos.z = THREE.MathUtils.clamp(pos.z, -84, 34);
  }

  // Throttled Raycast Interaction Detection
  const raycaster = new THREE.Raycaster();
  const centerNdc = new THREE.Vector2(0, 0);
  let currentTarget = null;
  let interactiveMeshes = null;
  let rayAccum = 0;

  if (house.setOnInteractablesChanged) {
    house.setOnInteractablesChanged(() => { interactiveMeshes = null; });
  }

  function collectMeshes() {
    interactiveMeshes = [];
    for (const item of house.interactables) {
      for (const m of item.meshes) interactiveMeshes.push(m);
    }
  }

  function isObjVisible(obj) {
    let o = obj;
    while (o) {
      if (!o.visible) return false;
      o = o.parent;
    }
    return true;
  }

  function updateInteractionPrompt(mouseNdc = null, force = false) {
    if (!force && rayAccum < 0.07) return;
    rayAccum = 0;
    const distHouse = Math.hypot(camera.position.x - house.originX, camera.position.z - house.originZ);
    if (distHouse > 28) {
      if (currentTarget) {
        currentTarget = null;
        if (promptEl) promptEl.style.display = 'none';
      }
      return;
    }
    if (!interactiveMeshes) collectMeshes();
    const maxDist = player.mode === 'orbit' ? 9.5 : 3.8;
    raycaster.setFromCamera(player.mode === 'orbit' && mouseNdc ? mouseNdc : centerNdc, camera);
    raycaster.far = maxDist;
    const visibleMeshes = interactiveMeshes.filter(isObjVisible);
    const hits = raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.interactable) {
      currentTarget = hits[0].object.userData.interactable;
      if (promptEl) {
        const txt = currentTarget.label();
        if (promptEl.textContent !== txt) promptEl.textContent = txt;
        if (promptEl.style.display !== 'block') promptEl.style.display = 'block';
      }
    } else if (currentTarget) {
      currentTarget = null;
      if (promptEl) promptEl.style.display = 'none';
    }
  }

  if (promptEl) {
    promptEl.addEventListener('click', () => {
      if (currentTarget) {
        currentTarget.act(playSoundEvent);
        updateInteractionPrompt(null, true);
      }
    });
  }

  // Synthesized Audio Events
  let audioCtxFn = null;
  function attachAudioProvider(getCtx) { audioCtxFn = getCtx; }

  function playSoundEvent(type) {
    if (!audioCtxFn) return;
    const ctx = audioCtxFn();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (type === 'switch') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1600, now);
      o.frequency.exponentialRampToValueAtTime(380, now + 0.035);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      o.connect(g).connect(ctx.destination);
      o.start(now); o.stop(now + 0.05);
    } else if (type === 'doorOpen' || type === 'doorClose') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(type === 'doorOpen' ? 140 : 210, now);
      o.frequency.exponentialRampToValueAtTime(type === 'doorOpen' ? 230 : 95, now + 0.28);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 480;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.05, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
      o.connect(filt).connect(g).connect(ctx.destination);
      o.start(now); o.stop(now + 0.34);
    } else if (type === 'drawer' || type === 'window') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(280, now);
      o.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      g.gain.setValueAtTime(0.04, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(now); o.stop(now + 0.2);
    } else if (type === 'stepWood' || type === 'stepGrass') {
      const dur = type === 'stepWood' ? 0.07 : 0.1;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ch.length * 0.35));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filt = ctx.createBiquadFilter();
      filt.type = type === 'stepWood' ? 'lowpass' : 'bandpass';
      filt.frequency.value = type === 'stepWood' ? 320 : 1200;
      const g = ctx.createGain();
      g.gain.value = type === 'stepWood' ? 0.11 : 0.07;
      src.connect(filt).connect(g).connect(ctx.destination);
      src.start(now);
    }
  }

  function setMode(nextMode) {
    player.mode = nextMode;
    avatar.visible = nextMode === 'tp';
    if (crosshairEl) crosshairEl.style.display = (nextMode === 'fp' && !isTouchDevice) ? 'block' : 'none';
    if (mobileHudEl) mobileHudEl.style.display = (nextMode !== 'orbit' && isTouchDevice) ? 'block' : 'none';
    if (nextMode === 'orbit' && document.pointerLockElement === domElement) {
      document.exitPointerLock();
    }
    if (modeBtnEl) {
      const names = { orbit: 'Camera: Orbit / Touch', fp: 'Camera: First-Person', tp: 'Camera: Third-Person' };
      modeBtnEl.textContent = names[nextMode] || nextMode;
    }
    updateInteractionPrompt(null, true);
  }

  function cycleMode() {
    const order = ['fp', 'tp', 'orbit'];
    setMode(order[(order.indexOf(player.mode) + 1) % order.length]);
  }

  function teleportTo(x, z, yaw = 0) {
    const y = sampleSupportHeight(x, z, 0.5);
    player.pos.set(x, y, z);
    player.vel.set(0, 0, 0);
    player.yaw = yaw;
    player.pitch = 0.04;
    player.onGround = true;
  }

  const tpCamGoal = new THREE.Vector3();
  const tpLookGoal = new THREE.Vector3();

  function update(dt, t, mouseNdc) {
    rayAccum += dt;
    if (player.mode === 'orbit') {
      updateInteractionPrompt(mouseNdc, false);
      return false;
    }

    player.isIndoors =
      Math.abs(player.pos.x - house.originX) < 8.4 &&
      player.pos.z > house.originZ - 6.0 &&
      player.pos.z < house.originZ + 5.8 &&
      player.pos.y >= 0.4;

    const fwdX = -Math.sin(player.yaw), fwdZ = -Math.cos(player.yaw);
    const rightX = Math.cos(player.yaw), rightZ = -Math.sin(player.yaw);

    let inputF = 0, inputR = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) inputF += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inputF -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inputR += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inputR -= 1;

    if (joy.active) {
      inputF -= joy.dy;
      inputR += joy.dx;
    }

    const mx = fwdX * inputF + rightX * inputR;
    const mz = fwdZ * inputF + rightZ * inputR;
    const moveLen = Math.hypot(mx, mz);
    const normX = moveLen > 1 ? mx / moveLen : mx;
    const normZ = moveLen > 1 ? mz / moveLen : mz;

    const joyRun = joy.active && Math.hypot(joy.dx, joy.dy) > 0.85;
    const running = keys.has('ShiftLeft') || keys.has('ShiftRight') || joyRun;
    const maxSpeed = running ? 7.2 : 4.2;
    const accel = player.onGround ? 14 : 5;
    player.vel.x = THREE.MathUtils.lerp(player.vel.x, normX * maxSpeed, Math.min(1, dt * accel));
    player.vel.z = THREE.MathUtils.lerp(player.vel.z, normZ * maxSpeed, Math.min(1, dt * accel));

    if ((keys.has('Space') || mobileJumpQueued) && player.onGround) {
      player.vel.y = 5.2;
      player.onGround = false;
    }
    mobileJumpQueued = false;

    player.vel.y -= 15.5 * dt;
    player.pos.x += player.vel.x * dt;
    player.pos.z += player.vel.z * dt;
    resolveHorizontalCollisions(player.pos);

    player.pos.y += player.vel.y * dt;
    const floorY = sampleSupportHeight(player.pos.x, player.pos.z, player.pos.y);
    if (player.pos.y <= floorY) {
      player.pos.y = floorY;
      player.vel.y = 0;
      player.onGround = true;
    } else if (player.pos.y > floorY + 0.14) {
      player.onGround = false;
    }

    const horizSpd = Math.hypot(player.vel.x, player.vel.z);
    if (player.onGround && horizSpd > 0.6) {
      player.strideDist += horizSpd * dt;
      if (player.strideDist > (running ? 1.55 : 1.35)) {
        player.strideDist = 0;
        playSoundEvent(player.isIndoors ? 'stepWood' : 'stepGrass');
      }
      if (!player.isIndoors && onPlantBrush) {
        onPlantBrush(player.pos.x, player.pos.y + 0.7, player.pos.z, horizSpd);
      }
    }

    const bob = (player.onGround && horizSpd > 0.5) ? Math.sin(t * (running ? 13 : 9)) * 0.032 : 0;
    if (player.mode === 'fp') {
      camera.position.set(player.pos.x, player.pos.y + player.eyeHeight + bob, player.pos.z);
      const lookX = camera.position.x + Math.sin(player.yaw) * -Math.cos(player.pitch);
      const lookY = camera.position.y + Math.sin(player.pitch);
      const lookZ = camera.position.z + Math.cos(player.yaw) * -Math.cos(player.pitch);
      camera.lookAt(lookX, lookY, lookZ);
    } else {
      avatar.position.copy(player.pos);
      avatar.rotation.y = player.yaw + Math.PI;
      const swing = horizSpd > 0.3 ? Math.sin(t * (running ? 12 : 8)) * 0.45 : 0;
      legL.rotation.x = swing; legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.75; armR.rotation.x = swing * 0.75;

      const camDist = 3.4;
      tpCamGoal.set(
        player.pos.x + Math.sin(player.yaw) * Math.cos(player.pitch) * camDist,
        player.pos.y + 1.9 - Math.sin(player.pitch) * camDist * 0.75,
        player.pos.z + Math.cos(player.yaw) * Math.cos(player.pitch) * camDist
      );
      tpCamGoal.y = Math.max(player.pos.y + 0.5, tpCamGoal.y);
      tpLookGoal.set(player.pos.x, player.pos.y + 1.45, player.pos.z);
      camera.position.lerp(tpCamGoal, Math.min(1, dt * 12));
      camera.lookAt(tpLookGoal);
    }

    updateInteractionPrompt(null, false);
    return true;
  }

  return {
    player,
    setMode,
    cycleMode,
    teleportTo,
    attachAudioProvider,
    update,
    dispose() {
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      removeEventListener('pointerup', onPointerUpLook);
      removeEventListener('pointercancel', onPointerUpLook);
      removeEventListener('pointermove', onPointerMoveLook);
      document.removeEventListener('pointerlockchange', onLockChange);
    }
  };
};
