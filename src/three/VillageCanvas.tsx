import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ROLES_META } from '../game/roles';
import { getChairPosition, getHousePosition } from '../game/rules';
import type { GameSnapshot, Vec3 } from '../game/types';
import { soundEngine } from '../audio/soundEngine';
import {
  createCobbleTexture,
  createGrassGroundTexture,
  createNameplateTexture,
  createSignTexture,
  createWoodPlankTexture,
} from './textures';
import { loadVillageGlbAssets, type VillageGlbAssets } from './gltfAssets';
import {
  animateCharacterVisual,
  attachGlbCharacterModel,
  buildCentralPlaza,
  buildCharacterVisual,
  buildNaturalPerimeter,
  buildVillageHouses,
  upgradeHousesWithGlb,
  upgradePerimeterWithGlb,
  upgradePlazaWithGlb,
  type AmbientFox,
  type CharacterVisual,
  type HouseVisual,
} from './villageBuilder';

export interface JoystickInput {
  x: number; // -1..1
  y: number; // -1..1 (positive = forward)
}

interface VillageCanvasProps {
  snapshot: GameSnapshot | null;
  appMode: 'title' | 'lobby' | 'playing' | 'paused' | 'ended';
  joystickRef: React.MutableRefObject<JoystickInput>;
  onPlayerMove: (pos: Vec3, yaw: number) => void;
  onHouseTap?: (seatIndex: number) => void;
}

const _vec3 = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _emberMat4 = new THREE.Matrix4();
const _emberPos = new THREE.Vector3();
const _emberScale = new THREE.Vector3();
const _emberQuat = new THREE.Quaternion();
const _dayBg = new THREE.Color('#25314d');
const _nightBg = new THREE.Color('#080b1a');
const _daySun = new THREE.Color('#ffd38c');
const _nightMoon = new THREE.Color('#789eff');
const _dayHemiSky = new THREE.Color('#9ec4f5');
const _nightHemiSky = new THREE.Color('#303d78');

export const VillageCanvas: React.FC<VillageCanvasProps> = ({
  snapshot,
  appMode,
  joystickRef,
  onPlayerMove,
  onHouseTap,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef<GameSnapshot | null>(snapshot);
  const appModeRef = useRef(appMode);
  const onMoveRef = useRef(onPlayerMove);
  const onHouseTapRef = useRef(onHouseTap);

  snapshotRef.current = snapshot;
  appModeRef.current = appMode;
  onMoveRef.current = onPlayerMove;
  onHouseTapRef.current = onHouseTap;

  // Track phase changes to gently seat player at plaza or house
  const lastPhaseKeyRef = useRef<string>('');
  const playerPosRef = useRef(new THREE.Vector3(0, 1.68, 6.2));
  const yawRef = useRef(0);
  const pitchRef = useRef(-0.08);

  useEffect(() => {
    const snap = snapshot;
    if (!snap || appMode !== 'playing') return;
    const key = `${snap.roomCode}:${snap.round}:${snap.phase}`;
    if (key === lastPhaseKeyRef.current) return;
    lastPhaseKeyRef.current = key;

    const self = snap.players.find((p) => p.id === snap.selfId);
    if (!self) return;

    if (snap.phase === 'role_reveal' || snap.phase === 'day_discussion' || snap.phase === 'dawn') {
      const chair = getChairPosition(self.seatIndex, 14, 4.35);
      playerPosRef.current.set(chair.x, 1.68, chair.z);
      yawRef.current = Math.atan2(chair.x, chair.z);
      pitchRef.current = -0.06;
    } else if (snap.phase === 'night') {
      const house = getHousePosition(self.seatIndex, 14, 18.2);
      playerPosRef.current.set(house.x, 1.68, house.z);
      yawRef.current = Math.atan2(house.x, house.z);
      pitchRef.current = -0.04;
    }
  }, [snapshot, appMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = _nightBg.clone();
    scene.fog = new THREE.FogExp2('#080b1a', 0.017);

    const camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 180);
    camera.rotation.order = 'YXZ';

    // Mandatory studio environment reflection
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Warm/cool lighting contrast
    const hemiLight = new THREE.HemisphereLight(0x303d78, 0x161b26, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0x789eff, 1.35);
    keyLight.position.set(22, 32, 18);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -36;
      keyLight.shadow.camera.right = 36;
      keyLight.shadow.camera.top = 36;
      keyLight.shadow.camera.bottom = -36;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 90;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd4a359, 0.45);
    rimLight.position.set(-20, 14, -22);
    scene.add(rimLight);

    // Procedural Textures & Materials
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const cobbleTex = createCobbleTexture(maxAniso);
    const woodTex = createWoodPlankTexture(maxAniso, '#6b472d');
    const grassTex = createGrassGroundTexture(maxAniso);

    const mats = {
      stoneMat: new THREE.MeshStandardMaterial({ color: 0x3b4154, roughness: 0.88 }),
      plasterMat: new THREE.MeshStandardMaterial({ color: 0x262c42, roughness: 0.84 }),
      timberMat: new THREE.MeshStandardMaterial({ color: 0x4b3121, roughness: 0.68 }),
      roofMat: new THREE.MeshStandardMaterial({ color: 0x353c52, roughness: 0.54, metalness: 0.1 }),
      cobbleMat: new THREE.MeshStandardMaterial({ color: 0xffffff, map: cobbleTex, roughness: 0.8 }),
      woodTableMat: new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTex, roughness: 0.46 }),
      ironMat: new THREE.MeshStandardMaterial({ color: 0x262a34, roughness: 0.35, metalness: 0.72 }),
      grassMat: new THREE.MeshStandardMaterial({ color: 0xffffff, map: grassTex, roughness: 0.92 }),
    };

    const plaza = buildCentralPlaza(scene, mats);
    const { houses, colliders: houseColliders, interactables } = buildVillageHouses(
      scene,
      mats,
      maxAniso,
    );
    const perimeterGroup = buildNaturalPerimeter(scene, mats);

    let glbAssets: VillageGlbAssets | null = null;
    let ambientFoxes: AmbientFox[] = [];
    const characterMap = new Map<string, CharacterVisual>();
    const titleShowcaseChars: CharacterVisual[] = [];

    loadVillageGlbAssets()
      .then((assets) => {
        if (disposed) return;
        glbAssets = assets;
        ambientFoxes = upgradePlazaWithGlb(
          plaza.plazaGroup,
          plaza.fallbackPropGroup,
          plaza.flameMesh,
          assets,
          mats,
        );
        upgradeHousesWithGlb(houses, assets, mats);
        upgradePerimeterWithGlb(perimeterGroup, assets);
        for (const vis of characterMap.values()) {
          const player = snapshotRef.current?.players.find(
            (p) => p.id === vis.playerId,
          );
          attachGlbCharacterModel(vis, assets, Boolean(player?.mayorRevealed));
        }
        for (const tVis of titleShowcaseChars) {
          attachGlbCharacterModel(tVis, assets, tVis.seatIndex === 0);
        }
      })
      .catch((err) => {
        console.warn('GLB village preload fallback active:', err);
      });

    // Zero-GC pooled rising bonfire embers (single InstancedMesh draw call)
    const emberCount = 28;
    const emberGeo = new THREE.SphereGeometry(0.045, 6, 5);
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xffaa3b });
    const emberMesh = new THREE.InstancedMesh(emberGeo, emberMat, emberCount);
    emberMesh.frustumCulled = false;
    plaza.plazaGroup.add(emberMesh);

    // Subtle procedural stars dome
    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = (i * 2.39996) % (Math.PI * 2);
      const phi = Math.acos(0.15 + ((i * 17) % 85) / 100);
      const r = 95;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xe6ecff, size: 0.48, transparent: true, opacity: 0.85 });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const allColliders = [...plaza.colliders, ...houseColliders];

    // Input State
    const keys = new Set<string>();
    let dragLookActive = false;
    let dragPointerId: number | null = null;
    let lastDragX = 0;
    let lastDragY = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
      }
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    const clearKeys = () => {
      keys.clear();
      dragLookActive = false;
      dragPointerId = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (appModeRef.current !== 'playing') return;
      dragLookActive = true;
      dragPointerId = e.pointerId;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragLookActive || e.pointerId !== dragPointerId) return;
      const dx = e.clientX - lastDragX;
      const dy = e.clientY - lastDragY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      yawRef.current -= dx * 0.0048;
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current - dy * 0.0038,
        -0.55,
        0.65,
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== dragPointerId) return;
      const moveDist = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y,
      );
      dragLookActive = false;
      dragPointerId = null;

      // Short tap -> raycast village house!
      if (moveDist < 8 && appModeRef.current === 'playing' && onHouseTapRef.current) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(interactables, false);
        if (hits.length > 0) {
          const seatIdx = hits[0].object.userData.seatIndex;
          if (typeof seatIdx === 'number') {
            onHouseTapRef.current(seatIdx);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let stepDistAcc = 0;
    let lastNetSync = 0;
    let walkBobPhase = 0;
    let nightFactor = 1; // 1 = night, 0 = day

    const syncVillageFromSnapshot = (snap: GameSnapshot | null, dt: number, isNight: boolean) => {
      const players = snap?.players || [];
      const activeIds = new Set(players.map((p) => p.id));

      // Update 14 house signs & doors
      for (let i = 0; i < houses.length; i++) {
        const h: HouseVisual = houses[i];
        const resident = players.find((p) => p.seatIndex === i) || null;
        const isSelf = resident?.id === snap?.selfId;
        const alive = resident ? resident.alive : true;
        const labelKey = resident
          ? `${resident.name}:${alive ? '1' : '0'}:${isSelf ? 'self' : 'other'}`
          : `empty:${i}`;

        if (labelKey !== h.lastLabelKey) {
          h.lastLabelKey = labelKey;
          const nextTex = createSignTexture(
            resident ? resident.name : `بيت ${i + 1}`,
            resident ? (isSelf ? 'بيتك' : alive ? `بيت ${i + 1}` : 'خارج اللعبة') : 'شاغر',
            alive,
            Boolean(isSelf),
            maxAniso,
          );
          const signMat = h.signMesh.material as THREE.MeshStandardMaterial;
          if (h.signTex) h.signTex.dispose();
          h.signTex = nextTex;
          signMat.map = nextTex;
          signMat.needsUpdate = true;
        }

        // Doors close at Night, open during Day
        const targetDoorAngle = isNight ? 0 : -1.35;
        h.doorPivot.rotation.y = THREE.MathUtils.damp(
          h.doorPivot.rotation.y,
          targetDoorAngle,
          6,
          dt,
        );

        // Window & lantern glow across cloned GLB window materials
        const winTarget = resident ? (alive ? (isNight ? 1.25 : 0.28) : 0.02) : 0.06;
        for (const wMat of h.windowMats) {
          wMat.emissiveIntensity = THREE.MathUtils.damp(
            wMat.emissiveIntensity,
            winTarget,
            4,
            dt,
          );
        }
        h.lanternMat.emissiveIntensity = resident && alive ? (isNight ? 1.8 : 0.9) : 0.05;

        // Highlight ring if targeted in night draft or self house
        const ringMat = h.highlightRing.material as THREE.MeshBasicMaterial;
        const isTargeted =
          resident &&
          snap &&
          (snap.nightDraft.mafiaKillTargetId === resident.id ||
            snap.nightDraft.mafiaSilenceTargetId === resident.id ||
            snap.nightDraft.doctorProtectTargetId === resident.id ||
            snap.nightDraft.detectiveInspectTargetId === resident.id ||
            snap.nightDraft.sniperShotTargetId === resident.id ||
            snap.selfVote === resident.id);

        if (isTargeted) {
          ringMat.color.setHex(0xc83e3b);
          ringMat.opacity = 0.75;
        } else if (isSelf && isNight) {
          ringMat.color.setHex(0xd4a359);
          ringMat.opacity = 0.45;
        } else {
          ringMat.opacity = 0;
        }
      }

      // Remove stale characters
      for (const [id, vis] of characterMap.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(vis.group);
          if (vis.nameTex) vis.nameTex.dispose();
          characterMap.delete(id);
        }
      }

      const nowSec = performance.now() / 1000;

      // Title Screen Showcase: show 14 animated villagers seated/standing around the bonfire before match begins
      if (!snap && appModeRef.current === 'title') {
        if (titleShowcaseChars.length === 0) {
          for (let i = 0; i < 14; i++) {
            const chair = getChairPosition(i, 14, 4.95);
            const tVis = buildCharacterVisual(
              `title-npc-${i}`,
              i,
              glbAssets,
              i === 0,
            );
            tVis.group.position.set(chair.x, 0.14, chair.z);
            tVis.group.rotation.y = chair.yawToCenter;
            tVis.nameSprite.visible = false;
            scene.add(tVis.group);
            titleShowcaseChars.push(tVis);
          }
        }
        for (const tVis of titleShowcaseChars) {
          tVis.group.visible = true;
          animateCharacterVisual(tVis, false, true, true, false, dt, nowSec);
        }
      } else if (titleShowcaseChars.length > 0) {
        for (const tVis of titleShowcaseChars) {
          tVis.group.visible = false;
        }
      }

      const isSeatedPhase = Boolean(
        snap &&
          (snap.phase === 'role_reveal' ||
            snap.phase === 'dawn' ||
            snap.phase === 'day_discussion' ||
            snap.phase === 'day_vote' ||
            snap.phase === 'day_defense' ||
            snap.phase === 'day_revote' ||
            snap.phase === 'day_verdict'),
      );
      const isVictoryPhase = snap?.phase === 'ended';

      // Add/update rigged GLB characters (skip rendering self mesh in 1st person during playing)
      for (const p of players) {
        let vis = characterMap.get(p.id);
        if (!vis) {
          vis = buildCharacterVisual(p.id, p.seatIndex, glbAssets, p.mayorRevealed);
          vis.group.position.set(p.position.x, 0, p.position.z);
          scene.add(vis.group);
          characterMap.set(p.id, vis);
        } else if (glbAssets) {
          attachGlbCharacterModel(vis, glbAssets, p.mayorRevealed);
        }

        const isSelfPlaying = appModeRef.current === 'playing' && p.id === snap?.selfId;
        vis.group.visible = !isSelfPlaying;

        vis.targetPos.set(p.position.x, 0, p.position.z);
        vis.targetYaw = p.yaw;

        const prevX = vis.group.position.x;
        const prevZ = vis.group.position.z;
        vis.group.position.x = THREE.MathUtils.damp(vis.group.position.x, vis.targetPos.x, 7, dt);
        vis.group.position.z = THREE.MathUtils.damp(vis.group.position.z, vis.targetPos.z, 7, dt);
        const targetGroundY =
          Math.hypot(vis.group.position.x, vis.group.position.z) < 8.45 ? 0.14 : 0;
        vis.group.position.y = THREE.MathUtils.damp(vis.group.position.y, targetGroundY, 10, dt);
        vis.group.rotation.y = vis.targetYaw;

        const moved = Math.hypot(vis.group.position.x - prevX, vis.group.position.z - prevZ);
        const isMoving = moved > 0.002 && p.alive;
        if (isMoving) {
          vis.walkPhase += moved * 3.5;
        }
        const isCheering = Boolean(
          isVictoryPhase &&
            p.alive &&
            snap?.winner &&
            p.role &&
            ROLES_META[p.role].team === snap.winner,
        );
        animateCharacterVisual(
          vis,
          isMoving,
          p.alive,
          isSeatedPhase,
          isCheering,
          dt,
          nowSec,
        );

        const isMafiaVisible =
          p.role && ROLES_META[p.role].team === 'mafia';
        const haloMat = vis.haloRing.material as THREE.MeshBasicMaterial;
        if (!p.alive) {
          haloMat.color.setHex(0x6b2828);
          haloMat.opacity = 0.55;
        } else if (isMafiaVisible) {
          haloMat.color.setHex(0xc83e3b);
          haloMat.opacity = 0.85;
        } else if (p.mayorRevealed) {
          haloMat.color.setHex(0xe0b84c);
          haloMat.opacity = 0.9;
        } else if (p.silenced) {
          haloMat.color.setHex(0xc47d3b);
          haloMat.opacity = 0.75;
        } else {
          haloMat.opacity = 0;
        }

        const badge = !p.alive
          ? p.revealedRole
            ? ROLES_META[p.revealedRole].nameAr
            : 'خارج'
          : p.mayorRevealed
          ? 'العمدة (٣ أصوات)'
          : p.silenced
          ? 'مسكوت'
          : isMafiaVisible
          ? ROLES_META[p.role!].nameAr
          : '';
        const teamColor = !p.alive
          ? '#a84747'
          : p.mayorRevealed
          ? '#e0b84c'
          : p.silenced
          ? '#c47d3b'
          : isMafiaVisible
          ? '#e05753'
          : '#d4a359';
        const badgeKey = `${p.name}:${badge}:${p.alive ? 1 : 0}:${teamColor}`;
        if (badgeKey !== vis.lastBadgeKey) {
          vis.lastBadgeKey = badgeKey;
          const tex = createNameplateTexture(p.name, badge, p.alive, teamColor);
          if (vis.nameTex) vis.nameTex.dispose();
          vis.nameTex = tex;
          const sm = vis.nameSprite.material as THREE.SpriteMaterial;
          sm.map = tex;
          sm.needsUpdate = true;
        }
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      const snap = snapshotRef.current;
      const mode = appModeRef.current;
      const isNight =
        mode === 'title' ||
        mode === 'lobby' ||
        snap?.phase === 'night' ||
        snap?.phase === 'role_reveal';

      nightFactor = THREE.MathUtils.damp(nightFactor, isNight ? 1 : 0, 2.2, dt);

      // Atmosphere blend
      (scene.background as THREE.Color).copy(_dayBg).lerp(_nightBg, nightFactor);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
        scene.fog.density = THREE.MathUtils.lerp(0.0085, 0.0115, nightFactor);
      }
      keyLight.color.copy(_daySun).lerp(_nightMoon, nightFactor);
      keyLight.intensity = THREE.MathUtils.lerp(1.9, 1.35, nightFactor);
      hemiLight.color.copy(_dayHemiSky).lerp(_nightHemiSky, nightFactor);
      hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.78, nightFactor);
      starMat.opacity = THREE.MathUtils.clamp(nightFactor * 0.9, 0.1, 0.9);

      // Brazier flame flicker & rising pooled embers
      const t = now * 0.004;
      plaza.brazierLight.intensity = 4.6 + Math.sin(t * 2.7) * 0.65;
      plaza.flameMesh.scale.y = 0.9 + Math.sin(t * 3.9) * 0.16;

      const fireBaseY = plaza.flameMesh.position.y;
      for (let i = 0; i < emberCount; i++) {
        const life = ((now * 0.00055 + i / emberCount) % 1);
        const ang = i * 2.39996 + life * 2.4;
        const rad = 0.12 + Math.sin(life * Math.PI) * 0.42;
        _emberPos.set(
          Math.cos(ang) * rad,
          fireBaseY + life * 2.6,
          Math.sin(ang) * rad,
        );
        const s = (1 - life) * (0.7 + (i % 3) * 0.25);
        _emberScale.set(s, s, s);
        _emberMat4.compose(_emberPos, _emberQuat, _emberScale);
        emberMesh.setMatrixAt(i, _emberMat4);
      }
      emberMesh.instanceMatrix.needsUpdate = true;

      // Ambient animated Foxes patrolling the lawn paths
      for (const fox of ambientFoxes) {
        fox.mixer.update(dt);
        fox.angle += fox.speed * dt;
        const fx = Math.cos(fox.angle) * fox.radius;
        const fz = Math.sin(fox.angle) * fox.radius;
        fox.group.position.set(fx, 0, fz);
        fox.group.rotation.y =
          Math.atan2(-Math.sin(fox.angle) * fox.speed, Math.cos(fox.angle) * fox.speed);
      }

      syncVillageFromSnapshot(snap, dt, isNight);

      if (mode === 'title' || mode === 'lobby') {
        // Atmospheric live-world camera flyover framing the 14 animated characters & glowing houses
        const orbitAngle = now * 0.00022;
        camera.position.set(
          Math.cos(orbitAngle) * 12.6,
          4.7 + Math.sin(orbitAngle * 2) * 0.45,
          Math.sin(orbitAngle) * 12.6,
        );
        camera.lookAt(0, 1.35, 0);
      } else if (mode === 'playing') {
        // First-person movement (WASD + Arrows + Mobile Virtual Joystick)
        if (keys.has('KeyQ') || keys.has('ArrowLeft')) yawRef.current += 1.9 * dt;
        if (keys.has('KeyE') || keys.has('ArrowRight')) yawRef.current -= 1.9 * dt;

        let moveForward = 0;
        let moveRight = 0;
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveForward += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveForward -= 1;
        if (keys.has('KeyD')) moveRight += 1;
        if (keys.has('KeyA')) moveRight -= 1;

        const joy = joystickRef.current;
        if (Math.abs(joy.x) > 0.08 || Math.abs(joy.y) > 0.08) {
          moveForward += joy.y;
          moveRight += joy.x;
        }

        const mag = Math.hypot(moveForward, moveRight);
        if (mag > 0.01) {
          const normF = moveForward / Math.max(1, mag);
          const normR = moveRight / Math.max(1, mag);
          const speed = 6.2;

          _forward.set(-Math.sin(yawRef.current), 0, -Math.cos(yawRef.current));
          _right.set(Math.cos(yawRef.current), 0, -Math.sin(yawRef.current));

          _vec3
            .set(0, 0, 0)
            .addScaledVector(_forward, normF * speed * dt)
            .addScaledVector(_right, normR * speed * dt);

          playerPosRef.current.x += _vec3.x;
          playerPosRef.current.z += _vec3.z;

          // Resolve circle collisions with houses & central table
          for (const col of allColliders) {
            const dx = playerPosRef.current.x - col.x;
            const dz = playerPosRef.current.z - col.z;
            const dist = Math.hypot(dx, dz);
            const minD = col.r + 0.55;
            if (dist < minD && dist > 0.0001) {
              const push = (minD - dist) / dist;
              playerPosRef.current.x += dx * push;
              playerPosRef.current.z += dz * push;
            }
          }

          // Outer village perimeter clamp
          const rDist = Math.hypot(playerPosRef.current.x, playerPosRef.current.z);
          if (rDist > 31.5) {
            playerPosRef.current.x *= 31.5 / rDist;
            playerPosRef.current.z *= 31.5 / rDist;
          }

          const stepLen = _vec3.length();
          walkBobPhase += stepLen * 3.1;
          stepDistAcc += stepLen;
          if (stepDistAcc > 1.75) {
            stepDistAcc = 0;
            soundEngine.playFootstep();
          }

          if (now - lastNetSync > 90) {
            lastNetSync = now;
            onMoveRef.current(
              { x: playerPosRef.current.x, y: 0, z: playerPosRef.current.z },
              yawRef.current,
            );
          }
        }

        const bobOffset = mag > 0.01 ? Math.sin(walkBobPhase) * 0.055 : 0;
        camera.position.set(
          playerPosRef.current.x,
          1.68 + bobOffset,
          playerPosRef.current.z,
        );
        camera.rotation.set(pitchRef.current, yawRef.current, 0, 'YXZ');
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', clearKeys);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      for (const h of houses) {
        if (h.signTex) h.signTex.dispose();
      }
      for (const v of characterMap.values()) {
        if (v.nameTex) v.nameTex.dispose();
      }
      cobbleTex.dispose();
      woodTex.dispose();
      grassTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [joystickRef]);

  return (
    <div
      ref={mountRef}
      data-testid="village-canvas"
      className="fixed inset-0 w-full h-full z-0"
    />
  );
};
