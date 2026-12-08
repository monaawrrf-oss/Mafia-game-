import * as THREE from 'three';
import { getChairPosition, getHousePosition } from '../game/rules';
import {
  cloneRiggedGlb,
  cloneStaticGlb,
  SEAT_CHAR_KEYS,
  type CharModelKey,
  type VillageGlbAssets,
} from './gltfAssets';
import { createSignTexture } from './textures';

export interface HouseVisual {
  seatIndex: number;
  group: THREE.Group;
  modelSlot: THREE.Group;
  doorPivot: THREE.Group;
  windowMats: THREE.MeshStandardMaterial[];
  lanternMesh: THREE.Mesh;
  lanternMat: THREE.MeshStandardMaterial;
  signMesh: THREE.Mesh;
  signTex: THREE.CanvasTexture | null;
  highlightRing: THREE.Mesh;
  hitBox: THREE.Mesh;
  center: THREE.Vector3;
  lastLabelKey: string;
  hasGlb: boolean;
}

export interface VillageMaterials {
  stoneMat: THREE.MeshStandardMaterial;
  plasterMat: THREE.MeshStandardMaterial;
  timberMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  cobbleMat: THREE.MeshStandardMaterial;
  woodTableMat: THREE.MeshStandardMaterial;
  ironMat: THREE.MeshStandardMaterial;
  grassMat: THREE.MeshStandardMaterial;
}

export function buildCentralPlaza(
  scene: THREE.Scene,
  mats: VillageMaterials,
): {
  plazaGroup: THREE.Group;
  brazierLight: THREE.PointLight;
  flameMesh: THREE.Mesh;
  fallbackPropGroup: THREE.Group;
  colliders: { x: number; z: number; r: number }[];
} {
  const plazaGroup = new THREE.Group();
  plazaGroup.name = 'central_plaza';

  // Cobblestone raised floor dais (y = 0.03 above ground to avoid Z-fighting)
  const daisGeo = new THREE.CylinderGeometry(8.4, 8.8, 0.14, 36);
  const dais = new THREE.Mesh(daisGeo, mats.cobbleMat);
  dais.position.y = 0.07;
  dais.receiveShadow = true;
  plazaGroup.add(dais);

  // Outer carved stone rim
  const rimGeo = new THREE.TorusGeometry(8.4, 0.2, 10, 40);
  rimGeo.rotateX(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, mats.stoneMat);
  rim.position.y = 0.14;
  rim.receiveShadow = true;
  plazaGroup.add(rim);

  // Radial cobblestone paths leading cleanly to all 14 houses
  const pathGeo = new THREE.BoxGeometry(1.75, 0.04, 12.8);
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 - Math.PI / 2;
    const dist = 14.3;
    const path = new THREE.Mesh(pathGeo, mats.cobbleMat);
    path.position.set(Math.cos(angle) * dist, 0.02, Math.sin(angle) * dist);
    path.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
    path.receiveShadow = true;
    plazaGroup.add(path);
  }

  // Fallback central table/brazier while GLBs stream in (< 150ms)
  const fallbackPropGroup = new THREE.Group();
  const baseTable = new THREE.Mesh(
    new THREE.CylinderGeometry(3.1, 2.95, 0.85, 24),
    mats.woodTableMat,
  );
  baseTable.position.y = 0.56;
  fallbackPropGroup.add(baseTable);
  plazaGroup.add(fallbackPropGroup);

  // Warm plaza bonfire light + subtle glow core
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xffb24a,
    emissive: 0xff6e1a,
    emissiveIntensity: 2.2,
    roughness: 0.3,
  });
  const flameMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), flameMat);
  flameMesh.position.set(0, 1.38, 0);
  plazaGroup.add(flameMesh);

  const brazierLight = new THREE.PointLight(0xff9b42, 5.2, 26, 1.4);
  brazierLight.position.set(0, 2.25, 0);
  plazaGroup.add(brazierLight);

  scene.add(plazaGroup);

  return {
    plazaGroup,
    brazierLight,
    flameMesh,
    fallbackPropGroup,
    colliders: [
      { x: 0, z: 0, r: 3.1 },
      { x: Math.cos((2.5 / 14) * Math.PI * 2 - Math.PI / 2) * 23.5, z: Math.sin((2.5 / 14) * Math.PI * 2 - Math.PI / 2) * 23.5, r: 2.3 },
      { x: Math.cos((5.5 / 14) * Math.PI * 2 - Math.PI / 2) * 14.5, z: Math.sin((5.5 / 14) * Math.PI * 2 - Math.PI / 2) * 14.5, r: 1.45 },
      { x: Math.cos((9.5 / 14) * Math.PI * 2 - Math.PI / 2) * 15.2, z: Math.sin((9.5 / 14) * Math.PI * 2 - Math.PI / 2) * 15.2, r: 1.6 },
    ],
  };
}

export interface AmbientFox {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  angle: number;
  radius: number;
  speed: number;
}

export function upgradePlazaWithGlb(
  plazaGroup: THREE.Group,
  fallbackPropGroup: THREE.Group,
  flameMesh: THREE.Mesh,
  assets: VillageGlbAssets,
  mats: VillageMaterials,
): AmbientFox[] {
  fallbackPropGroup.visible = false;

  const glbProps = new THREE.Group();
  glbProps.name = 'plaza_glb_props';

  // 1. Central GLB Round Table
  const table = cloneStaticGlb(assets.table);
  table.position.set(0, 0.14, 0);
  glbProps.add(table);

  // 2. GLB Lit Bonfire atop the Council Table center
  const bonfire = cloneStaticGlb(assets.bonfire);
  const fireY = 0.14 + assets.table.size.y * 0.94;
  bonfire.position.set(0, fireY, 0);
  glbProps.add(bonfire);
  flameMesh.position.y = fireY + 0.35;

  // 3. 14 GLB Carved Chairs tucked behind standing/council spots (radius 5.2m) to avoid leg clipping
  for (let i = 0; i < 14; i++) {
    const chairPos = getChairPosition(i, 14, 5.2);
    const chair = cloneStaticGlb(assets.chair);
    chair.position.set(chairPos.x, 0.14, chairPos.z);
    chair.rotation.y = chairPos.yawToCenter;
    glbProps.add(chair);
  }

  const gapPos = (slot: number, radius: number) => {
    const a = (slot / 14) * Math.PI * 2 - Math.PI / 2;
    return {
      x: Math.cos(a) * radius,
      z: Math.sin(a) * radius,
      yaw: Math.atan2(-Math.cos(a), -Math.sin(a)),
    };
  };

  // 4. Landmark GLB Bell Tower nestled cleanly in a house-ring gap
  const towerSpot = gapPos(2.5, 23.5);
  const bellTower = cloneStaticGlb(assets.bellTower);
  bellTower.position.set(towerSpot.x, 0, towerSpot.z);
  bellTower.rotation.y = towerSpot.yaw;
  glbProps.add(bellTower);

  // 5. Landmark GLB Stone Well in open lawn wedge between paths
  const wellSpot = gapPos(5.5, 14.5);
  const well = cloneStaticGlb(assets.well);
  well.position.set(wellSpot.x, 0, wellSpot.z);
  well.rotation.y = wellSpot.yaw;
  glbProps.add(well);

  // 6. Merchant Cart & Barrel clusters in open lawn wedges
  const cartSpot = gapPos(9.5, 15.2);
  const cart = cloneStaticGlb(assets.cart);
  cart.position.set(cartSpot.x, 0, cartSpot.z);
  cart.rotation.y = cartSpot.yaw + 0.55;
  glbProps.add(cart);

  const barrelSpots = [
    gapPos(9.72, 14.0),
    gapPos(9.28, 13.7),
    gapPos(5.26, 15.4),
    gapPos(12.5, 16.5),
  ];
  for (const bs of barrelSpots) {
    const barrel = cloneStaticGlb(assets.barrel);
    barrel.position.set(bs.x, 0, bs.z);
    glbProps.add(barrel);
  }

  // 7. Grand Windmill framing the village skyline cleanly behind houses
  const millSpot = gapPos(10.5, 28.0);
  const mill = cloneStaticGlb(assets.mill);
  mill.position.set(millSpot.x, 0, millSpot.z);
  mill.rotation.y = millSpot.yaw;
  glbProps.add(mill);

  // 8. Cozy Market Stalls & Benches around outer lawn wedges
  const marketSlots = [gapPos(1.5, 13.8), gapPos(7.5, 14.2)];
  for (const ms of marketSlots) {
    const stall = cloneStaticGlb(assets.marketStand);
    stall.position.set(ms.x, 0, ms.z);
    stall.rotation.y = ms.yaw;
    glbProps.add(stall);
  }

  for (const bSlot of [0.5, 4.5, 8.5, 12.5]) {
    const bs = gapPos(bSlot, 9.6);
    const bench = cloneStaticGlb(assets.bench);
    bench.position.set(bs.x, 0, bs.z);
    bench.rotation.y = bs.yaw;
    glbProps.add(bench);
  }

  // 9. Four Composite Plaza Lantern Posts (3-part: timber post, iron cap, emissive amber lantern)
  const postGeo = new THREE.CylinderGeometry(0.08, 0.11, 2.7, 8);
  const capGeo = new THREE.ConeGeometry(0.24, 0.22, 6);
  const bulbGeo = new THREE.CylinderGeometry(0.14, 0.11, 0.28, 6);
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffdf99,
    emissive: 0xff9f33,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  for (const lSlot of [1.5, 5.0, 8.5, 12.0]) {
    const lp = gapPos(lSlot, 8.8);
    const postGroup = new THREE.Group();
    postGroup.position.set(lp.x, 0, lp.z);
    const shaft = new THREE.Mesh(postGeo, mats.timberMat);
    shaft.position.y = 1.35;
    const bulb = new THREE.Mesh(bulbGeo, lanternGlowMat);
    bulb.position.y = 2.75;
    const cap = new THREE.Mesh(capGeo, mats.ironMat);
    cap.position.y = 2.98;
    postGroup.add(shaft, bulb, cap);
    glbProps.add(postGroup);
  }

  // 10. Outer Wooden Fence segments framing village gaps
  for (let i = 0; i < 14; i++) {
    const angle = ((i + 0.5) / 14) * Math.PI * 2 - Math.PI / 2;
    const fx = Math.cos(angle) * 26.8;
    const fz = Math.sin(angle) * 26.8;
    const fence = cloneStaticGlb(assets.fence);
    fence.position.set(fx, 0, fz);
    fence.rotation.y = Math.atan2(-fx, -fz);
    glbProps.add(fence);
  }

  // 11. Two animated GLB Foxes patrolling quietly around the village paths
  const ambientFoxes: AmbientFox[] = [];
  const foxConfigs = [
    { angle: 0.4, radius: 11.4, speed: 0.14 },
    { angle: 3.6, radius: 16.2, speed: -0.11 },
  ];
  for (const cfg of foxConfigs) {
    const foxModel = cloneRiggedGlb(assets.fox);
    const foxMixer = new THREE.AnimationMixer(foxModel);
    const walkClip =
      THREE.AnimationClip.findByName(assets.fox.animations, 'AnimalArmature|Walk') ||
      THREE.AnimationClip.findByName(assets.fox.animations, 'AnimalArmature|Idle');
    if (walkClip) {
      foxMixer.clipAction(walkClip).play();
    }
    const fx = Math.cos(cfg.angle) * cfg.radius;
    const fz = Math.sin(cfg.angle) * cfg.radius;
    foxModel.position.set(fx, 0, fz);
    glbProps.add(foxModel);
    ambientFoxes.push({
      group: foxModel,
      mixer: foxMixer,
      angle: cfg.angle,
      radius: cfg.radius,
      speed: cfg.speed,
    });
  }

  plazaGroup.add(glbProps);
  return ambientFoxes;
}

export function buildVillageHouses(
  scene: THREE.Scene,
  mats: VillageMaterials,
  maxAniso: number,
): {
  houses: HouseVisual[];
  colliders: { x: number; z: number; r: number }[];
  interactables: THREE.Object3D[];
} {
  const houses: HouseVisual[] = [];
  const colliders: { x: number; z: number; r: number }[] = [];
  const interactables: THREE.Object3D[] = [];

  const plinthGeo = new THREE.BoxGeometry(5.2, 0.28, 4.8);
  const fallbackBodyGeo = new THREE.BoxGeometry(4.4, 3.2, 4.1);
  const signPostGeo = new THREE.BoxGeometry(2.7, 0.96, 0.14);
  const lanternBodyGeo = new THREE.CylinderGeometry(0.14, 0.11, 0.28, 6);
  const hitBoxGeo = new THREE.BoxGeometry(5.6, 5.6, 5.2);

  for (let i = 0; i < 14; i++) {
    const pos = getHousePosition(i, 14, 23);
    const group = new THREE.Group();
    group.position.set(pos.x, 0, pos.z);
    group.rotation.y = pos.yawToCenter;

    const modelSlot = new THREE.Group();
    // Minimal placeholder while GLB finishes loading
    const plinth = new THREE.Mesh(plinthGeo, mats.stoneMat);
    plinth.position.y = 0.14;
    plinth.receiveShadow = true;
    modelSlot.add(plinth);
    const body = new THREE.Mesh(fallbackBodyGeo, mats.plasterMat);
    body.position.y = 1.85;
    modelSlot.add(body);
    group.add(modelSlot);

    const doorPivot = new THREE.Group();
    doorPivot.position.set(-0.55, 0.1, 2.4);
    group.add(doorPivot);

    const windowMats: THREE.MeshStandardMaterial[] = [];

    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffdfa0,
      emissive: 0xffb347,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const lanternMesh = new THREE.Mesh(lanternBodyGeo, lanternMat);
    lanternMesh.position.set(1.1, 2.45, 2.45);
    group.add(lanternMesh);

    const signTex = createSignTexture(`بيت ${i + 1}`, 'شاغر', true, false, maxAniso);
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      roughness: 0.55,
    });
    const signMesh = new THREE.Mesh(signPostGeo, signMat);
    signMesh.position.set(0, 4.6, 2.55);
    group.add(signMesh);

    const ringGeo = new THREE.RingGeometry(3.3, 3.78, 30);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd4a359,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const highlightRing = new THREE.Mesh(ringGeo, ringMat);
    highlightRing.position.y = 0.04;
    group.add(highlightRing);

    const hitBox = new THREE.Mesh(
      hitBoxGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitBox.position.y = 2.8;
    hitBox.userData.seatIndex = i;
    group.add(hitBox);
    interactables.push(hitBox);

    scene.add(group);
    colliders.push({ x: pos.x, z: pos.z, r: 3.3 });

    houses.push({
      seatIndex: i,
      group,
      modelSlot,
      doorPivot,
      windowMats,
      lanternMesh,
      lanternMat,
      signMesh,
      signTex,
      highlightRing,
      hitBox,
      center: new THREE.Vector3(pos.x, 0, pos.z),
      lastLabelKey: '',
      hasGlb: false,
    });
  }

  return { houses, colliders, interactables };
}

export function upgradeHousesWithGlb(
  houses: HouseVisual[],
  assets: VillageGlbAssets,
  mats: VillageMaterials,
): void {
  // Varied architectural assignments: 2 grand Inns + alternating House_1..4
  const pattern = [4, 0, 1, 2, 3, 0, 1, 4, 2, 3, 0, 1, 2, 3];

  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    if (h.hasGlb) continue;
    h.hasGlb = true;

    // Clear temporary fallback box
    h.modelSlot.clear();

    // Subtle stone base plinth so house sits firmly even on uneven edges
    const stonePlinth = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.16, 5.4),
      mats.stoneMat,
    );
    stonePlinth.position.y = 0.08;
    stonePlinth.receiveShadow = true;
    h.modelSlot.add(stonePlinth);

    const variantIdx = pattern[i % pattern.length];
    const houseEntry = assets.houses[variantIdx];
    const houseModel = cloneStaticGlb(houseEntry);
    houseModel.position.y = 0.16;

    // Collect cloned window materials so each house lights up independently
    h.windowMats.length = 0;
    houseModel.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const origMats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        const nextMats = origMats.map((m) => {
          if (m && m.name && /window/i.test(m.name)) {
            const clonedWin = (m as THREE.MeshStandardMaterial).clone();
            clonedWin.color.setHex(0xffe09c);
            clonedWin.emissive.setHex(0xffa83b);
            clonedWin.emissiveIntensity = 1.0;
            h.windowMats.push(clonedWin);
            return clonedWin;
          }
          return m;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      }
    });

    h.modelSlot.add(houseModel);

    // Position swinging GLB wooden door & overhead Arabic signboard cleanly outside facade
    const frontZ = houseEntry.size.z * 0.5 + 0.14;
    const doorModel = cloneStaticGlb(assets.door);
    const doorHalfW = assets.door.size.x * 0.5;
    doorModel.position.set(doorHalfW, 0, 0);
    h.doorPivot.clear();
    h.doorPivot.position.set(-doorHalfW, 0.16, frontZ);
    h.doorPivot.add(doorModel);

    h.lanternMesh.position.set(1.25, 2.55, frontZ + 0.18);
    h.signMesh.position.set(0, Math.min(houseEntry.size.y + 0.62, 6.2), frontZ + 0.22);
  }
}

export function buildNaturalPerimeter(
  scene: THREE.Scene,
  mats: VillageMaterials,
): THREE.Group {
  const groundGeo = new THREE.CircleGeometry(140, 48);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(groundGeo, mats.grassMat);
  ground.position.y = 0;
  ground.receiveShadow = true;
  scene.add(ground);

  const perimeterGroup = new THREE.Group();
  perimeterGroup.name = 'natural_perimeter';
  scene.add(perimeterGroup);
  return perimeterGroup;
}

export function upgradePerimeterWithGlb(
  perimeterGroup: THREE.Group,
  assets: VillageGlbAssets,
): void {
  perimeterGroup.clear();

  // Dense ring of GLB Pine & Oak Trees around the village (r = 32..56m)
  const treeCount = 54;
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + (i % 3) * 0.045;
    const radius = 32.5 + ((i * 7) % 24);
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    const scale = 0.85 + ((i * 19) % 30) / 100;

    const entry = assets.trees[i % assets.trees.length];
    const tree = cloneStaticGlb(entry);
    tree.position.set(tx, 0, tz);
    tree.rotation.y = (i * 1.15) % (Math.PI * 2);
    tree.scale.setScalar(scale);
    perimeterGroup.add(tree);
  }

  // Shrubs / Bushes tucked near house gaps and tree line
  const bushCount = 26;
  for (let i = 0; i < bushCount; i++) {
    const angle = (i / bushCount) * Math.PI * 2 + 0.12;
    const radius = 27.6 + (i % 4) * 1.8;
    const bush = cloneStaticGlb(assets.bush);
    bush.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    bush.rotation.y = i * 0.8;
    bush.scale.setScalar(0.85 + (i % 3) * 0.22);
    perimeterGroup.add(bush);
  }

  // Natural Stone Boulders
  const rockCount = 24;
  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + 0.22;
    const radius = 30.8 + (i % 5) * 2.2;
    const rock = cloneStaticGlb(assets.rocks[i % assets.rocks.length]);
    rock.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    rock.rotation.y = i * 0.7;
    rock.scale.setScalar(0.8 + (i % 4) * 0.25);
    perimeterGroup.add(rock);
  }
}

interface BoneBind {
  bone: THREE.Object3D;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
}

export interface CharacterVisual {
  playerId: string;
  seatIndex: number;
  group: THREE.Group;
  modelHolder: THREE.Group;
  haloRing: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameTex: THREE.CanvasTexture | null;
  targetPos: THREE.Vector3;
  targetYaw: number;
  walkPhase: number;
  lastBadgeKey: string;
  koProgress: number;
  currentModelKey: CharModelKey | null;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  sitAction: THREE.AnimationAction | null;
  cheerAction: THREE.AnimationAction | null;
  deathAction: THREE.AnimationAction | null;
  activeAnimState: 'idle' | 'walk' | 'sit' | 'cheer' | 'death';
  bones: Partial<
    Record<
      | 'Hips'
      | 'Torso'
      | 'Head'
      | 'UpperArm.L'
      | 'UpperArm.R'
      | 'LowerArm.L'
      | 'LowerArm.R'
      | 'UpperLeg.L'
      | 'UpperLeg.R',
      BoneBind
    >
  >;
}

const _tmpDeltaQ = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);

export function buildCharacterVisual(
  playerId: string,
  seatIndex: number,
  assets: VillageGlbAssets | null,
  isRevealedMayor: boolean,
): CharacterVisual {
  const group = new THREE.Group();

  // Contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.48, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.015;
  group.add(shadowDisc);

  // Team / status ground halo ring
  const haloGeo = new THREE.RingGeometry(0.5, 0.66, 24);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xd4a359,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const haloRing = new THREE.Mesh(haloGeo, haloMat);
  haloRing.position.y = 0.03;
  group.add(haloRing);

  const modelHolder = new THREE.Group();
  group.add(modelHolder);

  // Nameplate Sprite above character
  const spriteMat = new THREE.SpriteMaterial({
    transparent: true,
    depthTest: true,
  });
  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.y = 2.12;
  nameSprite.scale.set(1.45, 0.44, 1);
  group.add(nameSprite);

  const vis: CharacterVisual = {
    playerId,
    seatIndex,
    group,
    modelHolder,
    haloRing,
    nameSprite,
    nameTex: null,
    targetPos: new THREE.Vector3(),
    targetYaw: 0,
    walkPhase: 0,
    lastBadgeKey: '',
    koProgress: 0,
    currentModelKey: null,
    mixer: null,
    idleAction: null,
    walkAction: null,
    sitAction: null,
    cheerAction: null,
    deathAction: null,
    activeAnimState: 'idle',
    bones: {},
  };

  if (assets) {
    attachGlbCharacterModel(vis, assets, isRevealedMayor);
  } else {
    // Lightweight placeholder until GLB resolves (< 150ms)
    const ph = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 0.9, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x455675, roughness: 0.7 }),
    );
    ph.position.y = 0.85;
    modelHolder.add(ph);
  }

  return vis;
}

export function attachGlbCharacterModel(
  vis: CharacterVisual,
  assets: VillageGlbAssets,
  isRevealedMayor: boolean,
): void {
  const desiredKey: CharModelKey = isRevealedMayor
    ? 'male_king'
    : SEAT_CHAR_KEYS[vis.seatIndex % SEAT_CHAR_KEYS.length];

  if (vis.currentModelKey === desiredKey) return;
  vis.currentModelKey = desiredKey;

  if (vis.mixer) {
    vis.mixer.stopAllAction();
    vis.mixer = null;
  }
  vis.idleAction = null;
  vis.walkAction = null;
  vis.sitAction = null;
  vis.cheerAction = null;
  vis.deathAction = null;
  vis.bones = {};
  vis.modelHolder.clear();

  const entry = assets.chars[desiredKey];
  const rigged = cloneRiggedGlb(entry);
  vis.modelHolder.add(rigged);

  // If model includes built-in animation clips (KayKit Adventurers / Skeleton / Quaternius Knight), bind AnimationMixer!
  if (entry.animations.length > 0) {
    const mixer = new THREE.AnimationMixer(rigged);
    const idleClip =
      THREE.AnimationClip.findByName(entry.animations, 'Idle') ||
      THREE.AnimationClip.findByName(entry.animations, 'Unarmed_Idle') ||
      THREE.AnimationClip.findByName(entry.animations, 'HumanArmature|Idle') ||
      entry.animations[0];
    const walkClip =
      THREE.AnimationClip.findByName(entry.animations, 'Walking_A') ||
      THREE.AnimationClip.findByName(entry.animations, 'Running_A') ||
      THREE.AnimationClip.findByName(entry.animations, 'HumanArmature|Walking') ||
      THREE.AnimationClip.findByName(entry.animations, 'HumanArmature|Run');
    const sitClip =
      THREE.AnimationClip.findByName(entry.animations, 'Sit_Chair_Idle') ||
      THREE.AnimationClip.findByName(entry.animations, 'Sit_Chair_Pose') ||
      idleClip;
    const cheerClip =
      THREE.AnimationClip.findByName(entry.animations, 'Cheer') ||
      THREE.AnimationClip.findByName(entry.animations, 'Interact') ||
      idleClip;
    const deathClip =
      THREE.AnimationClip.findByName(entry.animations, 'Death_A') ||
      THREE.AnimationClip.findByName(entry.animations, 'HumanArmature|Death');

    vis.mixer = mixer;
    if (idleClip) {
      vis.idleAction = mixer.clipAction(idleClip);
      vis.idleAction.time = (vis.seatIndex * 0.37) % Math.max(idleClip.duration, 1);
      vis.idleAction.play();
    }
    if (walkClip) {
      vis.walkAction = mixer.clipAction(walkClip);
    }
    if (sitClip) {
      vis.sitAction = mixer.clipAction(sitClip);
    }
    if (cheerClip) {
      vis.cheerAction = mixer.clipAction(cheerClip);
    }
    if (deathClip) {
      vis.deathAction = mixer.clipAction(deathClip);
      vis.deathAction.setLoop(THREE.LoopOnce, 1);
      vis.deathAction.clampWhenFinished = true;
    }
    vis.activeAnimState = 'idle';
    return;
  }

  // Relax T-pose arms down naturally via rigged-local direction math & capture bone rest transforms
  rigged.updateMatrixWorld(true);
  const byName = new Map<string, THREE.Object3D>();
  rigged.traverse((obj) => {
    if (obj.name) byName.set(obj.name, obj);
  });
  const getBone = (...candidates: string[]): THREE.Object3D | undefined => {
    for (const c of candidates) {
      const found = byName.get(c);
      if (found) return found;
    }
    return undefined;
  };

  // Compute vectors in rigged-local space so character yaw in scene never rotates targetDir
  const invRiggedQ = new THREE.Quaternion();
  rigged.matrixWorld.clone().decompose(new THREE.Vector3(), invRiggedQ, new THREE.Vector3());
  invRiggedQ.invert();

  const relaxArm = (
    upperNames: string[],
    lowerNames: string[],
    targetLocalDir: THREE.Vector3,
  ) => {
    const upper = getBone(...upperNames);
    const lower = getBone(...lowerNames);
    if (!upper || !lower || !upper.parent) return;

    const pUpper = new THREE.Vector3();
    const pLower = new THREE.Vector3();
    const parentWorldQ = new THREE.Quaternion();
    upper.getWorldPosition(pUpper);
    lower.getWorldPosition(pLower);
    upper.parent.getWorldQuaternion(parentWorldQ);

    const parentInRigQ = invRiggedQ.clone().multiply(parentWorldQ);
    const curInRig = pLower.sub(pUpper).applyQuaternion(invRiggedQ).normalize();

    const invParentInRig = parentInRigQ.clone().invert();
    const curLocalDir = curInRig.clone().applyQuaternion(invParentInRig);
    const desiredLocalDir = targetLocalDir.clone().normalize().applyQuaternion(invParentInRig);
    const deltaLocal = new THREE.Quaternion().setFromUnitVectors(curLocalDir, desiredLocalDir);
    upper.quaternion.premultiply(deltaLocal);
    upper.updateMatrixWorld(true);
  };

  // Bring T-pose arms smoothly down beside torso (+slightly forward/outward)
  relaxArm(['UpperArmL', 'UpperArm.L'], ['LowerArmL', 'LowerArm.L'], new THREE.Vector3(0.2, -0.96, 0.14));
  relaxArm(['UpperArmR', 'UpperArm.R'], ['LowerArmR', 'LowerArm.R'], new THREE.Vector3(-0.2, -0.96, 0.14));

  const bindBone = (
    slot: keyof CharacterVisual['bones'],
    ...candidates: string[]
  ) => {
    const obj = getBone(...candidates);
    if (obj) {
      vis.bones[slot] = {
        bone: obj,
        restQuat: obj.quaternion.clone(),
        restPos: obj.position.clone(),
      };
    }
  };

  bindBone('Hips', 'Hips');
  bindBone('Torso', 'Torso');
  bindBone('Head', 'Head');
  bindBone('UpperArm.L', 'UpperArmL', 'UpperArm.L');
  bindBone('UpperArm.R', 'UpperArmR', 'UpperArm.R');
  bindBone('LowerArm.L', 'LowerArmL', 'LowerArm.L');
  bindBone('LowerArm.R', 'LowerArmR', 'LowerArm.R');
  bindBone('UpperLeg.L', 'UpperLegL', 'UpperLeg.L');
  bindBone('UpperLeg.R', 'UpperLegR', 'UpperLeg.R');
}

export function animateCharacterVisual(
  vis: CharacterVisual,
  isMoving: boolean,
  alive: boolean,
  isSeated: boolean,
  isCheering: boolean,
  dt: number,
  nowSec: number,
): void {
  if (vis.mixer) {
    vis.mixer.update(dt);
    const targetState: 'idle' | 'walk' | 'sit' | 'cheer' | 'death' = !alive
      ? 'death'
      : isMoving
      ? 'walk'
      : isCheering
      ? 'cheer'
      : isSeated && vis.sitAction
      ? 'sit'
      : 'idle';

    if (targetState !== vis.activeAnimState) {
      const actionForState = (st: typeof targetState) =>
        st === 'death'
          ? vis.deathAction
          : st === 'walk'
          ? vis.walkAction
          : st === 'sit'
          ? vis.sitAction
          : st === 'cheer'
          ? vis.cheerAction
          : vis.idleAction;

      const prevAction = actionForState(vis.activeAnimState);
      const nextAction = actionForState(targetState);

      if (nextAction) {
        nextAction.reset();
        nextAction.enabled = true;
        nextAction.play();
        if (prevAction && prevAction !== nextAction) {
          prevAction.crossFadeTo(nextAction, 0.24, true);
        }
      }
      vis.activeAnimState = targetState;
    }

    // Align KayKit Sit_Chair_Idle hips onto Chair_2 cushion (local -Z is toward chair behind player)
    if (vis.activeAnimState === 'sit') {
      vis.modelHolder.position.y = THREE.MathUtils.damp(vis.modelHolder.position.y, 0.34, 8, dt);
      vis.modelHolder.position.z = THREE.MathUtils.damp(vis.modelHolder.position.z, -0.2, 8, dt);
    } else {
      vis.modelHolder.position.y = THREE.MathUtils.damp(vis.modelHolder.position.y, 0, 8, dt);
      vis.modelHolder.position.z = THREE.MathUtils.damp(vis.modelHolder.position.z, 0, 8, dt);
    }
    return;
  }

  // Procedural skeletal pose animation on Quaternius Humanoid bones
  if (!alive) {
    vis.koProgress = THREE.MathUtils.damp(vis.koProgress, 1, 5, dt);
    vis.modelHolder.rotation.x = vis.koProgress * 1.32;
    vis.modelHolder.position.y = vis.koProgress * 0.22;
    vis.modelHolder.position.z = 0;
    return;
  }

  vis.koProgress = THREE.MathUtils.damp(vis.koProgress, 0, 6, dt);
  vis.modelHolder.rotation.x = 0;
  vis.modelHolder.position.y = 0;
  // During seated council phases, stand cleanly in front of the chair (+Z toward table) instead of clipping through it
  const desiredZ = isSeated && !isMoving ? 0.42 : 0;
  vis.modelHolder.position.z = THREE.MathUtils.damp(vis.modelHolder.position.z, desiredZ, 8, dt);

  const swing = isMoving ? Math.sin(vis.walkPhase * 1.45) * 0.44 : 0;
  const breath = Math.sin(nowSec * 2.1 + vis.seatIndex * 0.9) * 0.04;
  const headLook = Math.sin(nowSec * 0.9 + vis.seatIndex * 1.7) * 0.14;

  const legL = vis.bones['UpperLeg.L'];
  const legR = vis.bones['UpperLeg.R'];
  const armL = vis.bones['UpperArm.L'];
  const armR = vis.bones['UpperArm.R'];
  const lowL = vis.bones['LowerArm.L'];
  const lowR = vis.bones['LowerArm.R'];
  const torso = vis.bones['Torso'];
  const head = vis.bones['Head'];
  const hips = vis.bones['Hips'];

  if (legL) {
    _tmpDeltaQ.setFromAxisAngle(_axisX, swing);
    legL.bone.quaternion.copy(legL.restQuat).premultiply(_tmpDeltaQ);
  }
  if (legR) {
    _tmpDeltaQ.setFromAxisAngle(_axisX, -swing);
    legR.bone.quaternion.copy(legR.restQuat).premultiply(_tmpDeltaQ);
  }
  if (armL) {
    const cheerRaise = isCheering ? -2.2 + Math.sin(nowSec * 6 + vis.seatIndex) * 0.25 : 0;
    _tmpDeltaQ.setFromAxisAngle(_axisX, -swing * 0.65 + cheerRaise + breath * 0.5);
    armL.bone.quaternion.copy(armL.restQuat).premultiply(_tmpDeltaQ);
  }
  if (armR) {
    const cheerRaise = isCheering ? -2.2 - Math.sin(nowSec * 6 + vis.seatIndex) * 0.25 : 0;
    _tmpDeltaQ.setFromAxisAngle(_axisX, swing * 0.65 + cheerRaise - breath * 0.5);
    armR.bone.quaternion.copy(armR.restQuat).premultiply(_tmpDeltaQ);
  }
  if (lowL) {
    _tmpDeltaQ.setFromAxisAngle(_axisX, -0.22);
    lowL.bone.quaternion.copy(lowL.restQuat).premultiply(_tmpDeltaQ);
  }
  if (lowR) {
    _tmpDeltaQ.setFromAxisAngle(_axisX, -0.22);
    lowR.bone.quaternion.copy(lowR.restQuat).premultiply(_tmpDeltaQ);
  }
  if (torso) {
    _tmpDeltaQ.setFromAxisAngle(_axisY, isMoving ? swing * 0.14 : breath * 0.6);
    torso.bone.quaternion.copy(torso.restQuat).premultiply(_tmpDeltaQ);
  }
  if (head) {
    _tmpDeltaQ.setFromAxisAngle(_axisY, isMoving ? 0 : headLook);
    head.bone.quaternion.copy(head.restQuat).premultiply(_tmpDeltaQ);
  }
  if (hips) {
    hips.bone.position.y =
      hips.restPos.y +
      (isMoving
        ? Math.abs(Math.sin(vis.walkPhase * 1.45)) * 0.00045
        : isCheering
        ? Math.abs(Math.sin(nowSec * 6 + vis.seatIndex)) * 0.0006
        : breath * 0.00025);
  }
}
