import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

THREE.Cache.enabled = true;

export interface NormalizedModel {
  scene: THREE.Group;
  size: THREE.Vector3;
  animations: THREE.AnimationClip[];
}

export interface VillageGlbAssets {
  houses: NormalizedModel[];
  door: NormalizedModel;
  table: NormalizedModel;
  chair: NormalizedModel;
  bonfire: NormalizedModel;
  bellTower: NormalizedModel;
  well: NormalizedModel;
  cart: NormalizedModel;
  barrel: NormalizedModel;
  fence: NormalizedModel;
  mill: NormalizedModel;
  marketStand: NormalizedModel;
  bench: NormalizedModel;
  fox: NormalizedModel;
  trees: NormalizedModel[];
  bush: NormalizedModel;
  rocks: NormalizedModel[];
  chars: Record<CharModelKey, NormalizedModel>;
}

export type CharModelKey =
  | 'kaykit_knight'
  | 'kaykit_mage'
  | 'kaykit_rogue_hooded'
  | 'kaykit_barbarian'
  | 'kaykit_rogue'
  | 'kaykit_skeleton_rogue'
  | 'knight'
  | 'female_witch'
  | 'female_formal'
  | 'male_swat'
  | 'female_adventurer'
  | 'male_suit'
  | 'female_medieval'
  | 'male_worker'
  | 'male_adventurer'
  | 'male_casual'
  | 'female_casual'
  | 'male_farmer'
  | 'male_king';

// 14 completely distinct 3D character models (0 duplicates across a full 14-player match!)
export const SEAT_CHAR_KEYS: CharModelKey[] = [
  'kaykit_knight',
  'kaykit_mage',
  'kaykit_rogue_hooded',
  'kaykit_barbarian',
  'kaykit_rogue',
  'knight',
  'female_witch',
  'female_formal',
  'male_swat',
  'female_adventurer',
  'male_suit',
  'female_medieval',
  'male_worker',
  'male_adventurer',
];

const loader = new GLTFLoader();

async function loadRawGlb(url: string): Promise<{
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        resolve({
          scene: gltf.scene,
          animations: gltf.animations || [],
        });
      },
      undefined,
      (err) => reject(err),
    );
  });
}

function normalizeStaticModel(
  rawScene: THREE.Group,
  animations: THREE.AnimationClip[],
  opts: {
    targetHeight: number;
    maxFootprint?: number;
    castShadow?: boolean;
    receiveShadow?: boolean;
    rotateY?: number;
  },
): NormalizedModel {
  const wrapper = new THREE.Group();
  if (opts.rotateY) {
    rawScene.rotation.y += opts.rotateY;
  }
  rawScene.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(rawScene);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const safeH = Math.max(rawSize.y, 0.0001);
  let scale = opts.targetHeight / safeH;

  if (opts.maxFootprint) {
    const maxXZ = Math.max(rawSize.x, rawSize.z);
    if (maxXZ * scale > opts.maxFootprint) {
      scale = opts.maxFootprint / Math.max(maxXZ, 0.0001);
    }
  }

  rawScene.scale.multiplyScalar(scale);
  rawScene.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(rawScene);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  rawScene.position.x -= center.x;
  rawScene.position.z -= center.z;
  rawScene.position.y -= scaledBox.min.y;
  rawScene.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(rawScene);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  rawScene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = opts.castShadow ?? true;
      mesh.receiveShadow = opts.receiveShadow ?? true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const sm = m as THREE.MeshStandardMaterial;
          sm.envMapIntensity = 0.85;
          if (sm.map) sm.map.colorSpace = THREE.SRGBColorSpace;
        }
      }
    }
  });

  wrapper.add(rawScene);
  return { scene: wrapper, size: finalSize, animations };
}

function normalizeRiggedCharacter(
  rawScene: THREE.Group,
  animations: THREE.AnimationClip[],
  targetHeight = 1.78,
): NormalizedModel {
  // Hide bundled KayKit handslot weapon/shield variants so multiple shields/swords never overlap
  rawScene.traverse((obj) => {
    if (obj.name === 'handslot.l' || obj.name === 'handslot.r') {
      for (const child of obj.children) {
        child.visible = false;
      }
    }
  });

  rawScene.updateMatrixWorld(true);

  // Measure visible character meshes (ignoring hidden handslot weapon meshes)
  const rawBox = new THREE.Box3();
  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.visible) {
      let ancestorVisible = true;
      let p = obj.parent;
      while (p) {
        if (!p.visible) {
          ancestorVisible = false;
          break;
        }
        p = p.parent;
      }
      if (ancestorVisible) {
        rawBox.expandByObject(obj);
      }
    }
  });

  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const scale = targetHeight / Math.max(rawSize.y, 0.0001);
  rawScene.scale.multiplyScalar(scale);
  rawScene.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3();
  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.visible) {
      let ancestorVisible = true;
      let p = obj.parent;
      while (p) {
        if (!p.visible) {
          ancestorVisible = false;
          break;
        }
        p = p.parent;
      }
      if (ancestorVisible) {
        scaledBox.expandByObject(obj);
      }
    }
  });

  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  rawScene.position.x -= center.x;
  rawScene.position.z -= center.z;
  rawScene.position.y -= scaledBox.min.y;
  rawScene.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(rawScene);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  rawScene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // prevents SkinnedMesh culling glitches
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const sm = m as THREE.MeshStandardMaterial;
          sm.envMapIntensity = 0.95;
          if (sm.map) sm.map.colorSpace = THREE.SRGBColorSpace;
        }
      }
    }
  });

  return { scene: rawScene, size: finalSize, animations };
}

let cachedAssetsPromise: Promise<VillageGlbAssets> | null = null;

export function loadVillageGlbAssets(): Promise<VillageGlbAssets> {
  if (cachedAssetsPromise) return cachedAssetsPromise;

  cachedAssetsPromise = (async () => {
    const [
      house1,
      house2,
      house3,
      house4,
      inn,
      door,
      table,
      chair,
      bonfire,
      bellTower,
      well,
      cart,
      barrel,
      fence,
      mill,
      marketStand,
      bench,
      fox,
      pine1,
      pine2,
      commonTree,
      bush,
      rock1,
      rock2,
      kayKnight,
      kayMage,
      kayRogueHooded,
      kayBarbarian,
      kayRogue,
      kaySkeletonRogue,
      knight,
      femaleWitch,
      femaleFormal,
      maleSwat,
      femaleAdventurer,
      maleSuit,
      femaleMedieval,
      maleWorker,
      maleAdventurer,
      maleCasual,
      femaleCasual,
      maleFarmer,
      maleKing,
    ] = await Promise.all([
      loadRawGlb('/models/houses/House_1.glb'),
      loadRawGlb('/models/houses/House_2.glb'),
      loadRawGlb('/models/houses/House_3.glb'),
      loadRawGlb('/models/houses/House_4.glb'),
      loadRawGlb('/models/houses/Inn.glb'),
      loadRawGlb('/models/props/Door_Straight.glb'),
      loadRawGlb('/models/props/Table_RoundLarge.glb'),
      loadRawGlb('/models/props/Chair_2.glb'),
      loadRawGlb('/models/props/Bonfire_Lit.glb'),
      loadRawGlb('/models/props/Bell_Tower.glb'),
      loadRawGlb('/models/props/Well.glb'),
      loadRawGlb('/models/props/Cart.glb'),
      loadRawGlb('/models/props/Barrel.glb'),
      loadRawGlb('/models/props/Fence.glb'),
      loadRawGlb('/models/houses/Mill.glb'),
      loadRawGlb('/models/props/MarketStand_1.glb'),
      loadRawGlb('/models/props/Bench_1.glb'),
      loadRawGlb('/models/nature/Fox.glb'),
      loadRawGlb('/models/nature/PineTree_1.glb'),
      loadRawGlb('/models/nature/PineTree_2.glb'),
      loadRawGlb('/models/nature/CommonTree_1.glb'),
      loadRawGlb('/models/nature/Bush_1.glb'),
      loadRawGlb('/models/nature/Rock_1.glb'),
      loadRawGlb('/models/nature/Rock_2.glb'),
      loadRawGlb('/models/chars/KayKit_Knight.glb'),
      loadRawGlb('/models/chars/KayKit_Mage.glb'),
      loadRawGlb('/models/chars/KayKit_Rogue_Hooded.glb'),
      loadRawGlb('/models/chars/KayKit_Barbarian.glb'),
      loadRawGlb('/models/chars/KayKit_Rogue.glb'),
      loadRawGlb('/models/chars/KayKit_Skeleton_Rogue.glb'),
      loadRawGlb('/models/chars/Knight.glb'),
      loadRawGlb('/models/chars/Female_Witch.glb'),
      loadRawGlb('/models/chars/Female_Formal.glb'),
      loadRawGlb('/models/chars/Male_Swat.glb'),
      loadRawGlb('/models/chars/Female_Adventurer.glb'),
      loadRawGlb('/models/chars/Male_Suit.glb'),
      loadRawGlb('/models/chars/Female_Medieval.glb'),
      loadRawGlb('/models/chars/Male_Worker.glb'),
      loadRawGlb('/models/chars/Male_Adventurer.glb'),
      loadRawGlb('/models/chars/Male_Casual.glb'),
      loadRawGlb('/models/chars/Female_Casual.glb'),
      loadRawGlb('/models/chars/Male_Farmer.glb'),
      loadRawGlb('/models/chars/Male_King.glb'),
    ]);

    return {
      houses: [
        normalizeStaticModel(house1.scene, house1.animations, {
          targetHeight: 5.4,
          maxFootprint: 5.4,
        }),
        normalizeStaticModel(house2.scene, house2.animations, {
          targetHeight: 5.4,
          maxFootprint: 5.4,
        }),
        normalizeStaticModel(house3.scene, house3.animations, {
          targetHeight: 5.2,
          maxFootprint: 5.4,
        }),
        normalizeStaticModel(house4.scene, house4.animations, {
          targetHeight: 5.0,
          maxFootprint: 5.4,
        }),
        normalizeStaticModel(inn.scene, inn.animations, {
          targetHeight: 6.1,
          maxFootprint: 5.8,
        }),
      ],
      door: normalizeStaticModel(door.scene, door.animations, {
        targetHeight: 2.05,
        maxFootprint: 1.35,
      }),
      table: normalizeStaticModel(table.scene, table.animations, {
        targetHeight: 0.92,
        maxFootprint: 6.4,
      }),
      chair: normalizeStaticModel(chair.scene, chair.animations, {
        targetHeight: 1.15,
        maxFootprint: 0.95,
      }),
      bonfire: normalizeStaticModel(bonfire.scene, bonfire.animations, {
        targetHeight: 1.0,
        maxFootprint: 1.4,
        castShadow: false,
      }),
      bellTower: normalizeStaticModel(bellTower.scene, bellTower.animations, {
        targetHeight: 10.5,
        maxFootprint: 4.5,
      }),
      well: normalizeStaticModel(well.scene, well.animations, {
        targetHeight: 2.5,
        maxFootprint: 2.3,
      }),
      cart: normalizeStaticModel(cart.scene, cart.animations, {
        targetHeight: 1.65,
        maxFootprint: 3.1,
      }),
      barrel: normalizeStaticModel(barrel.scene, barrel.animations, {
        targetHeight: 0.95,
        maxFootprint: 0.85,
      }),
      fence: normalizeStaticModel(fence.scene, fence.animations, {
        targetHeight: 1.25,
        maxFootprint: 2.8,
      }),
      mill: normalizeStaticModel(mill.scene, mill.animations, {
        targetHeight: 9.8,
        maxFootprint: 5.0,
      }),
      marketStand: normalizeStaticModel(marketStand.scene, marketStand.animations, {
        targetHeight: 2.6,
        maxFootprint: 2.8,
      }),
      bench: normalizeStaticModel(bench.scene, bench.animations, {
        targetHeight: 0.95,
        maxFootprint: 1.9,
      }),
      fox: normalizeRiggedCharacter(fox.scene, fox.animations, 0.72),
      trees: [
        normalizeStaticModel(pine1.scene, pine1.animations, {
          targetHeight: 7.4,
          castShadow: false,
        }),
        normalizeStaticModel(pine2.scene, pine2.animations, {
          targetHeight: 8.2,
          castShadow: false,
        }),
        normalizeStaticModel(commonTree.scene, commonTree.animations, {
          targetHeight: 6.6,
          castShadow: false,
        }),
      ],
      bush: normalizeStaticModel(bush.scene, bush.animations, {
        targetHeight: 1.25,
        castShadow: false,
      }),
      rocks: [
        normalizeStaticModel(rock1.scene, rock1.animations, {
          targetHeight: 1.35,
          castShadow: false,
        }),
        normalizeStaticModel(rock2.scene, rock2.animations, {
          targetHeight: 1.7,
          castShadow: false,
        }),
      ],
      chars: {
        kaykit_knight: normalizeRiggedCharacter(kayKnight.scene, kayKnight.animations),
        kaykit_mage: normalizeRiggedCharacter(kayMage.scene, kayMage.animations),
        kaykit_rogue_hooded: normalizeRiggedCharacter(kayRogueHooded.scene, kayRogueHooded.animations),
        kaykit_barbarian: normalizeRiggedCharacter(kayBarbarian.scene, kayBarbarian.animations),
        kaykit_rogue: normalizeRiggedCharacter(kayRogue.scene, kayRogue.animations),
        kaykit_skeleton_rogue: normalizeRiggedCharacter(kaySkeletonRogue.scene, kaySkeletonRogue.animations),
        knight: normalizeRiggedCharacter(knight.scene, knight.animations),
        female_witch: normalizeRiggedCharacter(femaleWitch.scene, femaleWitch.animations),
        female_formal: normalizeRiggedCharacter(femaleFormal.scene, femaleFormal.animations),
        male_swat: normalizeRiggedCharacter(maleSwat.scene, maleSwat.animations),
        female_adventurer: normalizeRiggedCharacter(femaleAdventurer.scene, femaleAdventurer.animations),
        male_suit: normalizeRiggedCharacter(maleSuit.scene, maleSuit.animations),
        female_medieval: normalizeRiggedCharacter(femaleMedieval.scene, femaleMedieval.animations),
        male_worker: normalizeRiggedCharacter(maleWorker.scene, maleWorker.animations),
        male_adventurer: normalizeRiggedCharacter(maleAdventurer.scene, maleAdventurer.animations),
        male_casual: normalizeRiggedCharacter(maleCasual.scene, maleCasual.animations),
        female_casual: normalizeRiggedCharacter(femaleCasual.scene, femaleCasual.animations),
        male_farmer: normalizeRiggedCharacter(maleFarmer.scene, maleFarmer.animations),
        male_king: normalizeRiggedCharacter(maleKing.scene, maleKing.animations),
      },
    };
  })();

  return cachedAssetsPromise;
}

export function cloneStaticGlb(entry: NormalizedModel): THREE.Group {
  return entry.scene.clone(true);
}

export function cloneRiggedGlb(entry: NormalizedModel): THREE.Group {
  return SkeletonUtils.clone(entry.scene) as THREE.Group;
}
