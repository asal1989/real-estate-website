import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const officeModelIds = [
  'metal_office_desk',
  'modern_arm_chair_01',
  'potted_plant_01',
  'desk_lamp_arm_01',
  'modern_wooden_cabinet'
];
const modelCache = new Map();

const ATMOSPHERES = {
  day: {
    skyTop: '#4e89b8',
    skyHorizon: '#cfe3ef',
    ground: '#2b3942',
    fogColor: '#bfd7e6',
    fogDensity: 0.0022,
    hemiSky: '#e8f4ff',
    hemiGround: '#7a8a92',
    hemiIntensity: 1.15,
    sunColor: '#fff8ec',
    sunIntensity: 2.6,
    sunPos: [55, 85, 45],
    interiorLight: 0.35,
    windowEmissive: 0.08,
    exposure: 1.05
  },
  golden: {
    skyTop: '#2c4c70',
    skyHorizon: '#f2b179',
    ground: '#2a2420',
    fogColor: '#dca57a',
    fogDensity: 0.0028,
    hemiSky: '#ffd9b3',
    hemiGround: '#4e423b',
    hemiIntensity: 0.95,
    sunColor: '#ffaa5e',
    sunIntensity: 3.1,
    sunPos: [82, 26, 48],
    interiorLight: 1.4,
    windowEmissive: 0.38,
    exposure: 1.08
  },
  evening: {
    skyTop: '#060d18',
    skyHorizon: '#172d47',
    ground: '#0a1118',
    fogColor: '#0e1d30',
    fogDensity: 0.0032,
    hemiSky: '#567da8',
    hemiGround: '#111a24',
    hemiIntensity: 0.65,
    sunColor: '#9ec2ff',
    sunIntensity: 0.85,
    sunPos: [-45, 65, -35],
    interiorLight: 3.2,
    windowEmissive: 0.95,
    exposure: 1.12
  }
};

function createSkyTexture(topHex, horizonHex, groundHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, topHex);
  grad.addColorStop(0.48, horizonHex);
  grad.addColorStop(0.52, groundHex);
  grad.addColorStop(1.0, groundHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralEnv(renderer, atmos) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyTex = createSkyTexture(atmos.skyTop, atmos.skyHorizon, atmos.ground);
  envScene.background = skyTex;

  const sunOrb = new THREE.Mesh(
    new THREE.SphereGeometry(6, 16, 16),
    new THREE.MeshBasicMaterial({ color: atmos.sunColor })
  );
  sunOrb.position.set(...atmos.sunPos).normalize().multiplyScalar(60);
  envScene.add(sunOrb);

  const fillPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 20),
    new THREE.MeshBasicMaterial({ color: atmos.hemiSky, side: THREE.DoubleSide })
  );
  fillPanel.position.set(-40, 25, -30);
  fillPanel.lookAt(0, 0, 0);
  envScene.add(fillPanel);

  const rt = pmrem.fromScene(envScene, 0.04);
  skyTex.dispose();
  sunOrb.geometry.dispose();
  sunOrb.material.dispose();
  fillPanel.geometry.dispose();
  fillPanel.material.dispose();
  pmrem.dispose();
  return rt;
}

async function loadFloorMaps() {
  const loader = new THREE.TextureLoader();
  try {
    const maps = await Promise.all(
      ['color', 'normal', 'roughness'].map((name) =>
        loader.loadAsync(`/textures/laminate_floor_02_${name}.jpg`)
      )
    );
    for (const map of maps) {
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(8, 12);
      map.anisotropy = 8;
    }
    maps[0].colorSpace = THREE.SRGBColorSpace;
    return maps;
  } catch {
    return null;
  }
}

async function loadOfficeModels(loader) {
  const results = await Promise.allSettled(
    officeModelIds.map((id) => {
      if (!modelCache.has(id)) {
        modelCache.set(
          id,
          loader.loadAsync(`/models/${id}/${id}_1k.gltf`).then((gltf) => {
            gltf.scene.traverse((obj) => {
              if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
              }
            });
            return gltf.scene;
          })
        );
      }
      return modelCache.get(id);
    })
  );
  return Object.fromEntries(
    results.flatMap((result, index) =>
      result.status === 'fulfilled' ? [[officeModelIds[index], result.value]] : []
    )
  );
}

function addModel(parent, source, x, z, { width = 1.5, depth = 1.5, height = null, y = 0, rotation = 0 } = {}) {
  if (!source) return null;
  const clone = source.clone(true);
  const bounds = new THREE.Box3().setFromObject(clone);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = height
    ? height / Math.max(size.y, 0.001)
    : Math.min(width / Math.max(size.x, 0.001), depth / Math.max(size.z, 0.001));
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  pivot.rotation.y = rotation;
  parent.add(pivot);
  clone.scale.setScalar(scale);
  clone.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  clone.traverse((object) => {
    object.userData.sharedExternal = true;
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  pivot.add(clone);
  return pivot;
}

function addBox(parent, x, y, z, w, h, d, material, { castShadow = true, receiveShadow = true } = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function addFacade(parent, width, depth, height, { cutaway = false, fullGlassInWalk = false } = {}) {
  const frame = new THREE.MeshStandardMaterial({
    color: '#1e2832',
    metalness: 0.72,
    roughness: 0.28
  });
  const stone = new THREE.MeshStandardMaterial({
    color: '#d8d2c7',
    roughness: 0.78,
    metalness: 0.05
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#9fd0dc',
    metalness: 0.08,
    roughness: 0.06,
    transmission: 0.45,
    ior: 1.5,
    reflectivity: 0.9,
    transparent: true,
    opacity: cutaway ? 0.24 : 0.62,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const frontGlassGroup = new THREE.Group();
  parent.add(frontGlassGroup);

  const zFront = depth / 2 - 0.35;
  const zBack = -depth / 2 + 0.35;
  const xLeft = -width / 2 + 0.35;
  const xRight = width / 2 - 0.35;

  for (const z of [zFront, zBack]) {
    addBox(parent, 0, 0.28, z, width, 0.56, 0.65, stone);
    const glassMesh = addBox(
      z === zFront ? frontGlassGroup : parent,
      0,
      height * 0.54,
      z,
      width,
      height - 0.8,
      0.06,
      glass,
      { castShadow: false, receiveShadow: false }
    );
    if (cutaway && z === zFront && !fullGlassInWalk) glassMesh.visible = false;

    addBox(parent, 0, height - 0.14, z, width, 0.28, 0.65, frame);
    const step = Math.max(4.2, width / 14);
    for (let x = -width / 2 + 1; x < width / 2; x += step) {
      addBox(parent, x, height * 0.52, z, 0.12, height - 0.55, 0.24, frame);
    }
    addBox(parent, 0, height * 0.52, z, width, 0.1, 0.22, frame);
  }

  for (const x of [xLeft, xRight]) {
    addBox(parent, x, 0.28, 0, 0.65, 0.56, depth, stone);
    addBox(parent, x, height * 0.54, 0, 0.06, height - 0.8, depth, glass, {
      castShadow: false,
      receiveShadow: false
    });
    addBox(parent, x, height - 0.14, 0, 0.65, 0.28, depth, frame);
    const step = Math.max(4.2, depth / 11);
    for (let z = -depth / 2 + 1; z < depth / 2; z += step) {
      addBox(parent, x, height * 0.52, z, 0.24, height - 0.55, 0.12, frame);
    }
  }

  return frontGlassGroup;
}

function floorLabel(text, number) {
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 136;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(8, 20, 32, 0.92)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 544, 120, 18);
  ctx.fill();

  ctx.strokeStyle = '#d8ad58';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#d8ad58';
  ctx.font = '800 38px Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${number}F`, 36, 68);

  ctx.fillStyle = '#f4f8fb';
  ctx.font = '600 38px Manrope, sans-serif';
  ctx.fillText(text, 118, 68);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  label.scale.set(13, 3.15, 1);
  return label;
}

function addWalkCeiling(parent, width, depth, interiorLights) {
  const group = new THREE.Group();
  group.visible = false;
  parent.add(group);

  const ceiling = new THREE.MeshStandardMaterial({
    color: '#ede9df',
    roughness: 0.92,
    side: THREE.DoubleSide
  });
  const trim = new THREE.MeshStandardMaterial({ color: '#26333d', roughness: 0.55, metalness: 0.35 });
  const lightMat = new THREE.MeshBasicMaterial({ color: '#fff6de', side: THREE.DoubleSide });

  const fullPanel = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.94, depth * 0.9), ceiling);
  fullPanel.rotation.x = Math.PI / 2;
  fullPanel.position.set(0, 4.08, 0);
  group.add(fullPanel);

  const officeWidth = width * 0.44;
  const officeDepth = depth * 0.84;
  for (const sign of [-1, 1]) {
    const center = sign * width * 0.255;
    for (let x = -officeWidth / 2; x <= officeWidth / 2; x += 5.5) {
      addBox(group, center + x, 4.05, 0, 0.04, 0.04, officeDepth, trim, { castShadow: false });
    }
    for (let z = -officeDepth / 2; z <= officeDepth / 2; z += 5.5) {
      addBox(group, center, 4.05, z, officeWidth, 0.04, 0.04, trim, { castShadow: false });
    }
    for (const x of [-officeWidth * 0.28, officeWidth * 0.28]) {
      for (const z of [-officeDepth * 0.28, 0, officeDepth * 0.28]) {
        const fixture = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.15), lightMat);
        fixture.rotation.x = Math.PI / 2;
        fixture.position.set(center + x, 4.02, z);
        group.add(fixture);
      }
    }
    const pt = new THREE.PointLight('#ffe8c4', 1.4, 55, 1.4);
    pt.position.set(center, 3.65, 0);
    group.add(pt);
    interiorLights.push(pt);
  }

  // Central lobby warm pendant lights
  for (const z of [-12, 0, 12]) {
    const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 20), lightMat);
    fixture.position.set(0, 3.98, z);
    group.add(fixture);
  }
  const lobbyLight = new THREE.PointLight('#ffe5bd', 1.8, 42, 1.4);
  lobbyLight.position.set(0, 3.6, 0);
  group.add(lobbyLight);
  interiorLights.push(lobbyLight);

  return group;
}

function addChair(parent, x, z, materials, rotation = 0) {
  const chair = new THREE.Group();
  chair.position.set(x, 0, z);
  chair.rotation.y = rotation;
  parent.add(chair);
  addBox(chair, 0, 0.48, 0, 1, 0.18, 1, materials.chair);
  addBox(chair, 0, 0.96, 0.46, 1, 0.9, 0.16, materials.chair);
  addBox(chair, 0, 0.24, 0, 0.12, 0.48, 0.12, materials.metal);
  addBox(chair, 0, 0.05, 0, 0.75, 0.08, 0.75, materials.metal);
}

function addDesk(parent, x, z, materials, rotation = 0, models = {}) {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  desk.rotation.y = rotation;
  parent.add(desk);
  if (models.metal_office_desk) {
    addModel(desk, models.metal_office_desk, 0, 0, { width: 3.25, depth: 1.55 });
  } else {
    addBox(desk, 0, 0.91, 0, 3.25, 0.16, 1.55, materials.wood);
    for (const side of [-1, 1]) addBox(desk, side * 1.43, 0.45, 0, 0.12, 0.9, 1.3, materials.metal);
  }
  addBox(desk, 0, 1.58, -0.14, 0.95, 0.56, 0.06, materials.monitor);
  addBox(desk, 0, 1.28, -0.14, 0.12, 0.18, 0.12, materials.metal);
  addBox(desk, 0, 1.28, 0.32, 0.95, 0.035, 0.36, materials.metal);
  if (models.desk_lamp_arm_01 && Math.abs(x) === 20 && Math.abs(z) === 19) {
    addModel(desk, models.desk_lamp_arm_01, 1.1, -0.25, { height: 0.85, y: 1.26 });
  }
  addChair(desk, 0, 1.5, materials, Math.PI);
}

function addRoomSign(parent, text, x, y, z, rotationY = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c1824';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#d8ad58';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#f2f6fa';
  ctx.font = '700 34px Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 49);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.5),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  plaque.position.set(x, y, z);
  plaque.rotation.y = rotationY;
  parent.add(plaque);
}

function addDoorWall(parent, x, z, length, axis, h, t, wallMat, frameMat, doorWidth = 2.6, doorOffset = 0) {
  const sideLen = Math.max(0.2, (length - doorWidth) / 2);
  const transomH = Math.max(0.4, h - 2.6);
  const transomY = 2.6 + transomH / 2;
  if (axis === 'z') {
    const z1 = z - (doorWidth / 2 + sideLen / 2) + doorOffset;
    const z2 = z + (doorWidth / 2 + sideLen / 2) + doorOffset;
    if (sideLen > 0.25) {
      addBox(parent, x, h / 2, z1, t, h, sideLen, wallMat, { castShadow: false });
      addBox(parent, x, h / 2, z2, t, h, sideLen, wallMat, { castShadow: false });
    }
    addBox(parent, x, transomY, z + doorOffset, t, transomH, doorWidth, wallMat, { castShadow: false });
    addBox(parent, x, 1.3, z + doorOffset - doorWidth / 2, t + 0.06, 2.6, 0.1, frameMat);
    addBox(parent, x, 1.3, z + doorOffset + doorWidth / 2, t + 0.06, 2.6, 0.1, frameMat);
    addBox(parent, x, 2.62, z + doorOffset, t + 0.06, 0.1, doorWidth + 0.12, frameMat);
    if (doorWidth >= 3) {
      for (const side of [-1, 1]) {
        const leaf = new THREE.Group();
        leaf.position.set(x, 1.3, z + doorOffset + side * (doorWidth / 2 - 0.06));
        leaf.rotation.y = side * 0.65;
        parent.add(leaf);
        addBox(leaf, 0, 0, -side * (doorWidth * 0.23), 0.05, 2.52, doorWidth * 0.45, wallMat, { castShadow: false });
        addBox(leaf, 0.08, -0.1, -side * (doorWidth * 0.38), 0.05, 0.85, 0.05, frameMat);
      }
    }
  } else {
    const x1 = x - (doorWidth / 2 + sideLen / 2) + doorOffset;
    const x2 = x + (doorWidth / 2 + sideLen / 2) + doorOffset;
    if (sideLen > 0.25) {
      addBox(parent, x1, h / 2, z, sideLen, h, t, wallMat, { castShadow: false });
      addBox(parent, x2, h / 2, z, sideLen, h, t, wallMat, { castShadow: false });
    }
    addBox(parent, x + doorOffset, transomY, z, doorWidth, transomH, t, wallMat, { castShadow: false });
    addBox(parent, x + doorOffset - doorWidth / 2, 1.3, z, 0.1, 2.6, t + 0.06, frameMat);
    addBox(parent, x + doorOffset + doorWidth / 2, 1.3, z, 0.1, 2.6, t + 0.06, frameMat);
    addBox(parent, x + doorOffset, 2.62, z, doorWidth + 0.12, 0.1, t + 0.06, frameMat);
  }
}

function addGlassRoom(parent, x, z, w, d, materials, doorSide = 'south') {
  const h = 3.2;
  const t = 0.08;
  if (doorSide === 'south') {
    addDoorWall(parent, x, z + d / 2, w, 'x', h, t, materials.glass, materials.metal, 2.4);
  } else {
    addBox(parent, x, h / 2, z + d / 2, w, h, t, materials.glass, { castShadow: false, receiveShadow: false });
  }
  if (doorSide === 'north') {
    addDoorWall(parent, x, z - d / 2, w, 'x', h, t, materials.glass, materials.metal, 2.4);
  } else {
    addBox(parent, x, h / 2, z - d / 2, w, h, t, materials.glass, { castShadow: false, receiveShadow: false });
  }
  if (doorSide === 'west') {
    addDoorWall(parent, x - w / 2, z, d, 'z', h, t, materials.glass, materials.metal, 2.4);
  } else {
    addBox(parent, x - w / 2, h / 2, z, t, h, d, materials.glass, { castShadow: false, receiveShadow: false });
  }
  if (doorSide === 'east') {
    addDoorWall(parent, x + w / 2, z, d, 'z', h, t, materials.glass, materials.metal, 2.4);
  } else {
    addBox(parent, x + w / 2, h / 2, z, t, h, d, materials.glass, { castShadow: false, receiveShadow: false });
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(parent, x + (sx * w) / 2, h / 2, z + (sz * d) / 2, 0.12, h, 0.12, materials.metal);
    }
  }
  addBox(parent, x, h + 0.04, z, w + 0.1, 0.08, d + 0.1, materials.metal, { castShadow: false });
}

function addConferenceRoom(parent, sign, materials, models = {}) {
  const x = sign * 41;
  const z = 0;
  const w = 10;
  const d = 17.5;
  addGlassRoom(parent, x, z, w, d, materials, sign < 0 ? 'east' : 'west');
  addRoomSign(parent, 'CONFERENCE ROOM', x - sign * (w / 2 + 0.08), 2.95, z, sign < 0 ? Math.PI / 2 : -Math.PI / 2);

  // Executive walnut conference table + 10 chairs
  addBox(parent, x, 0.84, z, 3.6, 0.14, 9.8, materials.wood);
  addBox(parent, x, 0.42, z - 2.6, 1.4, 0.84, 0.3, materials.metal);
  addBox(parent, x, 0.42, z + 2.6, 1.4, 0.84, 0.3, materials.metal);
  for (const dz of [-3.6, -1.8, 0, 1.8, 3.6]) {
    for (const side of [-1, 1]) {
      const chairX = x + side * 2.55;
      if (models.modern_arm_chair_01) {
        addModel(parent, models.modern_arm_chair_01, chairX, z + dz, {
          width: 1.05,
          depth: 1.1,
          rotation: side < 0 ? -Math.PI / 2 : Math.PI / 2
        });
      } else {
        addChair(parent, chairX, z + dz, materials, side < 0 ? -Math.PI / 2 : Math.PI / 2);
      }
    }
  }
  // Wall-mounted 4K presentation screen + credenza
  addBox(parent, x + sign * 4.4, 1.85, z, 0.12, 1.65, 3.4, materials.monitor);
  addBox(parent, x + sign * 4.1, 0.45, z, 0.75, 0.9, 3.8, materials.wood);
}

function addPantry(parent, sign, materials) {
  const x = sign * 16.5;
  const z = -25;
  const w = 10.5;
  const d = 13;
  const wallMat = new THREE.MeshStandardMaterial({ color: '#e6e1d8', roughness: 0.82 });
  const tileMat = new THREE.MeshStandardMaterial({ color: '#cfd5d8', roughness: 0.45 });
  const counterMat = new THREE.MeshStandardMaterial({ color: '#f3f1ec', roughness: 0.25 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#aeb7be', metalness: 0.75, roughness: 0.25 });

  // Tiled pantry floor
  const tile = new THREE.Mesh(new THREE.PlaneGeometry(w, d), tileMat);
  tile.rotation.x = -Math.PI / 2;
  tile.position.set(x, 0.055, z);
  tile.receiveShadow = true;
  parent.add(tile);

  // Partition walls with open doorway on south face
  addDoorWall(parent, x, z + d / 2, w, 'x', 3.4, 0.18, materials.glass, materials.metal, 2.6);
  addBox(parent, x - w / 2, 1.7, z, 0.18, 3.4, d, wallMat);
  addBox(parent, x + w / 2, 1.7, z, 0.18, 3.4, d, wallMat);
  addBox(parent, x, 1.7, z - d / 2, w, 3.4, 0.18, wallMat);
  addRoomSign(parent, 'PANTRY & CAFE', x, 2.95, z + d / 2 + 0.14, 0);

  // Kitchen counter along north wall + sink + upper cabinets + fridge
  addBox(parent, x - 0.8, 0.45, z - 5.2, 6.8, 0.9, 1.3, materials.wood);
  addBox(parent, x - 0.8, 0.94, z - 5.2, 6.9, 0.08, 1.38, counterMat);
  addBox(parent, x - 2.2, 0.99, z - 5.2, 1.1, 0.04, 0.75, steelMat);
  addBox(parent, x - 2.2, 1.25, z - 5.5, 0.08, 0.45, 0.08, steelMat);
  addBox(parent, x + 0.4, 1.22, z - 5.2, 0.85, 0.5, 0.65, materials.metal); // Espresso machine
  addBox(parent, x - 0.8, 2.45, z - 5.45, 6.8, 0.95, 0.75, materials.wood);
  addBox(parent, x + 3.6, 1.1, z - 5.1, 1.5, 2.2, 1.4, steelMat); // Tall refrigerator

  // Bistro café tables & stools
  for (const bx of [x - 2.1, x + 2.1]) {
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 20), materials.wood);
    tableTop.position.set(bx, 0.92, z + 0.8);
    tableTop.castShadow = true;
    parent.add(tableTop);
    addBox(parent, bx, 0.46, z + 0.8, 0.15, 0.92, 0.15, materials.metal);
    addChair(parent, bx - 1.3, z + 0.8, materials, -Math.PI / 2);
    addChair(parent, bx + 1.3, z + 0.8, materials, Math.PI / 2);
  }
}

function addITServerRoom(parent, sign, materials) {
  const x = sign * 28;
  const z = -25;
  const w = 10.5;
  const d = 13;
  const wallMat = new THREE.MeshStandardMaterial({ color: '#d8dde2', roughness: 0.8 });
  const raisedFloor = new THREE.MeshStandardMaterial({ color: '#1b242c', roughness: 0.6, metalness: 0.15 });
  const rackMat = new THREE.MeshStandardMaterial({ color: '#111820', metalness: 0.65, roughness: 0.35 });
  const ledMat = new THREE.MeshBasicMaterial({ color: '#38e8b0' });
  const ledCyan = new THREE.MeshBasicMaterial({ color: '#47c4ff' });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), raisedFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(x, 0.055, z);
  floor.receiveShadow = true;
  parent.add(floor);

  // Secure partitioned room with glass observation + door on south face
  addDoorWall(parent, x, z + d / 2, w, 'x', 3.4, 0.2, materials.glass, materials.metal, 2.2);
  addBox(parent, x - w / 2, 1.7, z, 0.2, 3.4, d, wallMat);
  addBox(parent, x + w / 2, 1.7, z, 0.2, 3.4, d, wallMat);
  addBox(parent, x, 1.7, z - d / 2, w, 3.4, 0.2, wallMat);
  addRoomSign(parent, 'IT / SERVER ROOM', x, 2.95, z + d / 2 + 0.15, 0);

  // 4x 19-inch server racks with glowing status LEDs
  for (const rx of [x - 3.0, x - 1.0, x + 1.0, x + 3.0]) {
    addBox(parent, rx, 1.15, z - 3.2, 1.35, 2.3, 1.5, rackMat);
    for (let ly = 0.5; ly <= 1.9; ly += 0.35) {
      addBox(parent, rx - 0.35, ly, z - 2.44, 0.35, 0.04, 0.02, ly > 1.2 ? ledCyan : ledMat, { castShadow: false });
    }
  }
  // IT Admin Desk
  addBox(parent, x - 2.0, 0.85, z + 2.2, 2.6, 0.12, 1.2, materials.wood);
  addBox(parent, x - 2.0, 1.35, z + 2.0, 1.2, 0.65, 0.06, materials.monitor);
  addChair(parent, x - 2.0, z + 3.3, materials, Math.PI);
}

function addRestrooms(parent, materials) {
  const wallMat = new THREE.MeshStandardMaterial({ color: '#e4dfd6', roughness: 0.82 });
  const tileMat = new THREE.MeshStandardMaterial({ color: '#d5dce0', roughness: 0.35 });
  const cubicleMat = new THREE.MeshStandardMaterial({ color: '#536878', roughness: 0.55 });
  const porcelainMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.15 });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: '#b9d4e3', metalness: 0.9, roughness: 0.08 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 20), tileMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.055, -24);
  floor.receiveShadow = true;
  parent.add(floor);

  // Outer perimeter & center dividing wall
  addBox(parent, -9.25, 1.7, -24, 0.22, 3.4, 20, wallMat);
  addBox(parent, 9.25, 1.7, -24, 0.22, 3.4, 20, wallMat);
  addBox(parent, 0, 1.7, -34, 18.5, 3.4, 0.22, wallMat);
  addBox(parent, 0, 1.7, -24, 0.24, 3.4, 20, wallMat);
  addDoorWall(parent, -4.6, -14, 9.1, 'x', 3.4, 0.22, wallMat, materials.metal, 2.2);
  addDoorWall(parent, 4.6, -14, 9.1, 'x', 3.4, 0.22, wallMat, materials.metal, 2.2);
  addRoomSign(parent, 'RESTROOMS', 0, 2.95, -13.85, 0);

  for (const side of [-1, 1]) {
    const cx = side * 4.6;
    // Vanity counter + mirrors + basins
    addBox(parent, cx + side * 3.1, 0.45, -18.5, 1.2, 0.9, 5.2, wallMat);
    addBox(parent, cx + side * 3.65, 1.65, -18.5, 0.06, 1.2, 4.6, mirrorMat, { castShadow: false });
    for (const bz of [-19.8, -17.2]) {
      addBox(parent, cx + side * 3.0, 0.93, bz, 0.75, 0.12, 0.95, porcelainMat);
    }
    // 3 Toilet Cubicles
    for (const [idx, cz] of [
      [0, -24.5],
      [1, -27.5],
      [2, -30.5]
    ]) {
      addBox(parent, cx - side * 2.2, 1.15, cz + 1.4, 3.6, 2.3, 0.08, cubicleMat);
      if (idx === 2) addBox(parent, cx - side * 2.2, 1.15, cz - 1.4, 3.6, 2.3, 0.08, cubicleMat);
      addBox(parent, cx - side * 0.45, 1.15, cz, 0.08, 2.3, 2.2, cubicleMat);
      addBox(parent, cx - side * 3.2, 0.35, cz, 0.85, 0.7, 0.65, porcelainMat);
    }
  }
}

function addWingPartitions(parent, materials) {
  const matDark = new THREE.MeshStandardMaterial({ color: '#1a232c', roughness: 0.9 });
  for (const sign of [-1, 1]) {
    const x = sign * 10.6;
    const officeName = sign < 0 ? 'OFFICE 1 ENTRANCE' : 'OFFICE 2 ENTRANCE';
    // Glass partition separating Central Lobby from Office 1 / Office 2 with open double-door portals
    addDoorWall(parent, x, 22, 22, 'z', 3.4, 0.1, materials.glass, materials.metal, 3.4, 0);
    addRoomSign(parent, officeName, x - sign * 0.12, 2.95, 22, sign < 0 ? Math.PI / 2 : -Math.PI / 2);
    addBox(parent, x, 0.052, 22, 2.4, 0.02, 3.4, matDark, { castShadow: false });
    addDoorWall(parent, x, -12, 18, 'z', 3.4, 0.1, materials.glass, materials.metal, 3.2, 0);
  }
}

function addPlant(parent, x, z, materials, models = {}) {
  if (models.potted_plant_01) {
    addModel(parent, models.potted_plant_01, x, z, { height: 2.35 });
    return;
  }
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.42, 0.9, 12), materials.pot);
  pot.position.set(x, 0.45, z);
  pot.castShadow = true;
  parent.add(pot);
  for (const [dx, dz, scale] of [
    [0, 0, 1],
    [-0.45, 0.2, 0.72],
    [0.45, -0.1, 0.75]
  ]) {
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.75 * scale, 10, 8), materials.plant);
    leaves.position.set(x + dx, 1.45 + scale * 0.45, z + dz);
    leaves.castShadow = true;
    parent.add(leaves);
  }
}

function addReception(parent, x, z, materials, models = {}) {
  addBox(parent, x, 0.75, z, 5, 1.5, 1.5, materials.accent);
  addBox(parent, x, 1.56, z, 5.2, 0.12, 1.75, materials.wood);
  addRoomSign(parent, 'RECEPTION', x, 2.75, z - 0.8, 0);
  for (const dx of [-1.6, 1.6]) {
    if (models.modern_arm_chair_01) {
      addModel(parent, models.modern_arm_chair_01, x + dx, z + 2.4, {
        width: 1.25,
        depth: 1.3,
        rotation: Math.PI
      });
    } else {
      addChair(parent, x + dx, z + 2.3, materials, Math.PI);
    }
  }
}

function addStorage(parent, x, z, materials, models = {}) {
  if (models.modern_wooden_cabinet) {
    addModel(parent, models.modern_wooden_cabinet, x, z, { width: 4, depth: 1.5 });
    return;
  }
  addBox(parent, x, 1, z, 4, 2, 1.25, materials.wood);
}

function furnishOffice(group, office, fitout, selected, models = {}) {
  const sign = office === 'Office 1' ? -1 : 1;
  const materials = {
    wood: new THREE.MeshStandardMaterial({ color: '#b48354', roughness: 0.62, metalness: 0.05 }),
    metal: new THREE.MeshStandardMaterial({ color: '#273440', roughness: 0.35, metalness: 0.65 }),
    monitor: new THREE.MeshStandardMaterial({ color: '#0d1a24', roughness: 0.22, metalness: 0.2 }),
    chair: new THREE.MeshStandardMaterial({
      color: selected ? '#c88c32' : office === 'Office 1' ? '#255570' : '#246c6d',
      roughness: 0.75
    }),
    accent: new THREE.MeshStandardMaterial({
      color: selected ? '#d6a44e' : office === 'Office 1' ? '#2e7ba3' : '#358c7e',
      roughness: 0.55
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#a7deed',
      transparent: true,
      opacity: 0.26,
      roughness: 0.08,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false
    }),
    pot: new THREE.MeshStandardMaterial({ color: '#797d77', roughness: 0.85 }),
    plant: new THREE.MeshStandardMaterial({ color: '#2f7959', roughness: 0.9 })
  };

  const officeGroup = new THREE.Group();
  officeGroup.name = `unit_${office}`;
  group.add(officeGroup);

  // Core back-of-house & executive rooms present in all fit-outs
  addConferenceRoom(officeGroup, sign, materials, models);
  addPantry(officeGroup, sign, materials);
  addITServerRoom(officeGroup, sign, materials);
  addReception(officeGroup, sign * 15.5, 23, materials, models);
  addStorage(officeGroup, sign * 15.5, 15, materials, models);

  if (fitout === 'cabins') {
    const cabinCoords = [
      [sign * 27, 25],
      [sign * 40, 25],
      [sign * 40, -24]
    ];
    for (const [cx, cz] of cabinCoords) {
      addGlassRoom(officeGroup, cx, cz, 9.5, 10.5, materials, cz > 0 ? 'north' : 'south');
      addDesk(officeGroup, cx, cz - 0.5, materials, 0, models);
      addPlant(officeGroup, cx + 3.2, cz + 3.2, materials, models);
    }
  } else {
    const southXs = sign < 0 ? [-42, -35, -26] : [26, 35, 42];
    for (const x of southXs) {
      for (const z of [20, 28]) {
        addDesk(officeGroup, x, z, materials, z > 24 ? Math.PI : 0, models);
      }
    }
    const northXs = sign < 0 ? [-42, -37] : [37, 42];
    for (const x of northXs) {
      for (const z of [-28, -20]) {
        addDesk(officeGroup, x, z, materials, z > -24 ? Math.PI : 0, models);
      }
    }
    for (const [x, z] of [
      [sign * 12.5, 16],
      [sign * 44, 13]
    ]) {
      addPlant(officeGroup, x, z, materials, models);
    }
  }
}

export class PropertyViewer {
  constructor(container, onPick, { onHoverFloor } = {}) {
    this.container = container;
    this.onPick = onPick;
    this.onHoverFloor = onHoverFloor;
    this.atmosphere = 'day';
    this.interiorLights = [];
    this.windowGlowMaterials = [];
    this.floorHoverOverlays = new Map();
    this.hoveredFloorId = null;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1500);
    this.camera.position.set(12, 11, 16);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 320;

    this.hemiLight = new THREE.HemisphereLight('#e8f4ff', '#7a8a92', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8ec', 2.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight('#9ec4db', 0.45);
    this.fillLight.position.set(-45, 30, -40);
    this.scene.add(this.fillLight);

    this.applyAtmosphere('day');

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.loader = new GLTFLoader();

    this.onCanvasClick = this.onCanvasClick.bind(this);
    this.onCanvasPointerMove = this.onCanvasPointerMove.bind(this);
    this.onWalkPointerDown = this.onWalkPointerDown.bind(this);
    this.onWalkPointerMove = this.onWalkPointerMove.bind(this);
    this.onWalkPointerUp = this.onWalkPointerUp.bind(this);
    this.onWalkKeyDown = this.onWalkKeyDown.bind(this);
    this.onWalkKeyUp = this.onWalkKeyUp.bind(this);

    this.walkKeys = new Set();
    this.walkMode = false;
    this.walkYaw = 0;
    this.walkPitch = 0;
    this.walkVelocity = new THREE.Vector3();
    this.cameraTween = null;
    this.clock = new THREE.Clock();
    this.resize = this.resize.bind(this);

    const dom = this.renderer.domElement;
    dom.addEventListener('click', this.onCanvasClick);
    dom.addEventListener('pointermove', this.onCanvasPointerMove);
    dom.addEventListener('pointerdown', this.onWalkPointerDown);
    dom.addEventListener('pointermove', this.onWalkPointerMove);
    dom.addEventListener('pointerup', this.onWalkPointerUp);
    dom.addEventListener('pointercancel', this.onWalkPointerUp);
    document.addEventListener('keydown', this.onWalkKeyDown);
    document.addEventListener('keyup', this.onWalkKeyUp);

    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(container);
    this.resize();
    this.animate();
  }

  applyAtmosphere(mode) {
    const atmos = ATMOSPHERES[mode] || ATMOSPHERES.day;
    this.atmosphere = mode;

    const skyTex = createSkyTexture(atmos.skyTop, atmos.skyHorizon, atmos.ground);
    if (this.scene.background?.isTexture) this.scene.background.dispose();
    this.scene.background = skyTex;
    this.scene.fog = new THREE.FogExp2(atmos.fogColor, atmos.fogDensity);

    if (this.envRT) this.envRT.dispose();
    this.envRT = createProceduralEnv(this.renderer, atmos);
    this.scene.environment = this.envRT.texture;

    this.hemiLight.color.set(atmos.hemiSky);
    this.hemiLight.groundColor.set(atmos.hemiGround);
    this.hemiLight.intensity = atmos.hemiIntensity;

    this.sunLight.color.set(atmos.sunColor);
    this.sunLight.intensity = atmos.sunIntensity;
    this.sunLight.position.set(...atmos.sunPos);

    this.renderer.toneMappingExposure = atmos.exposure;

    for (const light of this.interiorLights) {
      light.intensity = atmos.interiorLight;
    }
    for (const mat of this.windowGlowMaterials) {
      mat.emissiveIntensity = atmos.windowEmissive;
    }
  }

  setAtmosphere(mode) {
    this.applyAtmosphere(mode);
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  clearCurrentModel() {
    this.interiorLights = [];
    this.windowGlowMaterials = [];
    this.floorHoverOverlays.clear();
    this.hoveredFloorId = null;
    this.frontGlassGroup = null;
    this.walkCeiling = null;
    if (this.model) {
      this.scene.remove(this.model);
      this.disposeModel(this.model);
      this.model = null;
    }
  }

  async load(url) {
    this.setWalkMode(false);
    this.floorSpec = null;
    this.selectedOffice = null;
    this.loadToken = (this.loadToken || 0) + 1;
    const token = this.loadToken;
    this.clearCurrentModel();
    if (!url) return;
    const gltf = await this.loader.loadAsync(url);
    if (this.disposed || token !== this.loadToken) {
      this.disposeModel(gltf.scene);
      return;
    }
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.model = gltf.scene;
    this.scene.add(this.model);
    this.fitModel();
  }

  async loadSpec(spec) {
    this.setWalkMode(false);
    if (spec?.kind === 'building-stack') {
      this.loadBuildingSpec(spec);
      return;
    }
    if (spec?.kind !== 'architectural-floor') throw new Error('Unsupported 3D floor specification.');
    this.floorSpec = spec;
    this.selectedOffice = spec.selected_office || null;
    this.loadToken = (this.loadToken || 0) + 1;
    const token = this.loadToken;
    this.clearCurrentModel();

    const texture = await new THREE.TextureLoader().loadAsync(spec.texture_url);
    if (this.disposed || token !== this.loadToken) {
      texture.dispose();
      return;
    }
    const [officeModels, floorMaps] = await Promise.all([
      loadOfficeModels(this.loader),
      loadFloorMaps()
    ]);
    if (this.disposed || token !== this.loadToken) {
      texture.dispose();
      floorMaps?.forEach((map) => map.dispose());
      return;
    }

    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const width = Number(spec.width);
    const depth = Number(spec.depth);
    if (!Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0) {
      texture.dispose();
      throw new Error('Invalid floor dimensions.');
    }

    const group = new THREE.Group();

    // Architectural concrete slab with dark bronze fascia trim
    addBox(group, 0, -0.35, 0, width, 0.7, depth, new THREE.MeshStandardMaterial({ color: '#cbd6dc', roughness: 0.85 }));
    addBox(group, 0, -0.35, depth / 2 + 0.08, width + 0.2, 0.72, 0.16, new THREE.MeshStandardMaterial({ color: '#1e2832', metalness: 0.7, roughness: 0.3 }));

    // Drawing plate underneath
    const plan = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false })
    );
    plan.rotation.x = -Math.PI / 2;
    plan.position.y = 0.015;
    group.add(plan);

    // Laminate timber finish for Office 1 & Office 2
    const finish = floorMaps
      ? new THREE.MeshStandardMaterial({
          map: floorMaps[0],
          normalMap: floorMaps[1],
          roughnessMap: floorMaps[2],
          roughness: 0.72
        })
      : new THREE.MeshStandardMaterial({ color: '#c4a67e', roughness: 0.75 });
    for (const x of [-0.255, 0.255]) {
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.44, depth * 0.84), finish);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(x * width, 0.04, 0);
      floor.receiveShadow = true;
      group.add(floor);
    }

    // Central elevator lobby travertine stone floor
    const lobbyFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(width * 0.14, depth * 0.84),
      new THREE.MeshStandardMaterial({ color: '#dfd9ce', roughness: 0.35, metalness: 0.05 })
    );
    lobbyFloor.rotation.x = -Math.PI / 2;
    lobbyFloor.position.set(0, 0.042, 0);
    lobbyFloor.receiveShadow = true;
    group.add(lobbyFloor);

    // Curtain wall perimeter (front glass hidden in orbit, shown in walkthrough)
    this.frontGlassGroup = addFacade(group, width, depth, 4.2, { cutaway: true, fullGlassInWalk: false });

    // Architectural service cores with plaster walls, wood slat accent, & elevator doors
    const plaster = new THREE.MeshStandardMaterial({ color: '#eae6de', roughness: 0.85 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#1f2b36', metalness: 0.75, roughness: 0.28 });
    const woodSlat = new THREE.MeshStandardMaterial({ color: '#8d5f3b', roughness: 0.65 });

    const addWall = (x, z, w, d, h = 3.6, mat = plaster) => addBox(group, x, h / 2, z, w, h, d, mat);
    const addCore = (x, z, w, d, isMain = false) => {
      const t = 0.55;
      addWall(x, z - d / 2, w, t);
      addWall(x, z + d / 2, w, t);
      addWall(x - w / 2, z, t, d);
      addWall(x + w / 2, z, t, d);
      if (isMain) {
        // Elevator doors & wood slat lobby feature wall
        for (const ex of [-4.5, 4.5]) {
          addBox(group, x + ex, 1.35, z - d / 2 - 0.32, 2.4, 2.7, 0.08, darkMetal);
        }
        for (let sx = -7; sx <= 7; sx += 0.75) {
          addBox(group, x + sx, 1.8, z + d / 2 + 0.32, 0.25, 3.6, 0.14, woodSlat);
        }
      }
    };
    addCore(0, 2, 20, 20, true);
    addCore(-28, 3, 12, 21);
    addCore(28, 3, 12, 21);

    const partitionMats = {
      metal: darkMetal,
      glass: new THREE.MeshPhysicalMaterial({
        color: '#a7deed',
        transparent: true,
        opacity: 0.26,
        roughness: 0.08,
        metalness: 0.05,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    };
    addWingPartitions(group, partitionMats);
    addRestrooms(group, partitionMats);

    // Subtle office zone highlight borders
    for (const [office, x] of [
      ['Office 1', -0.255],
      ['Office 2', 0.255]
    ]) {
      const selected = spec.selected_office === office;
      const zone = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.44, 0.03, depth * 0.84),
        new THREE.MeshBasicMaterial({
          color: selected ? '#e4a948' : '#3a9dc9',
          transparent: true,
          opacity: selected ? 0.18 : 0.06,
          depthWrite: false
        })
      );
      zone.position.set(x * width, 0.075, 0);
      zone.name = `unit_${office}`;
      group.add(zone);
    }

    for (const office of ['Office 1', 'Office 2']) {
      furnishOffice(group, office, spec.fitout === 'cabins' ? 'cabins' : 'open', spec.selected_office === office, officeModels);
    }

    this.walkCeiling = addWalkCeiling(group, width, depth, this.interiorLights);
    this.roomCallouts = this.buildRoomCallouts(group);
    this.applyAtmosphere(this.atmosphere);

    this.model = group;
    this.scene.add(group);
    this.fitModel();
    if (spec.selected_office) this.focusOffice(spec.selected_office, true);
  }

  buildRoomCallouts(parent) {
    const group = new THREE.Group();
    group.visible = this.labelsVisible !== false;
    parent.add(group);
    const items = [
      ['LOBBY', 0, 22],
      ['RESTROOMS', 0, -24],
      ['OFFICE 1 · RECEPTION', -15.5, 23],
      ['OFFICE 1 · CONFERENCE', -41, 0],
      ['OFFICE 1 · PANTRY', -16.5, -25],
      ['OFFICE 1 · IT / SERVER', -28, -25],
      ['OFFICE 2 · RECEPTION', 15.5, 23],
      ['OFFICE 2 · CONFERENCE', 41, 0],
      ['OFFICE 2 · PANTRY', 16.5, -25],
      ['OFFICE 2 · IT / SERVER', 28, -25]
    ];
    for (const [text, x, z] of items) {
      const canvas = document.createElement('canvas');
      canvas.width = 440;
      canvas.height = 76;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'rgba(7, 16, 25, 0.88)';
      ctx.beginPath();
      ctx.roundRect(4, 4, 432, 68, 34);
      ctx.fill();
      ctx.strokeStyle = '#d8ad58';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#f2f6fa';
      ctx.font = '700 24px Manrope, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 220, 39);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
      sprite.position.set(x, 4.9, z);
      sprite.scale.set(9.2, 1.6, 1);
      group.add(sprite);
    }
    return group;
  }

  setLabelsVisible(visible) {
    this.labelsVisible = !!visible;
    if (this.roomCallouts) this.roomCallouts.visible = this.labelsVisible && !this.walkMode;
  }

  loadBuildingSpec(spec) {
    this.selectedOffice = null;
    this.floorSpec = null;
    this.loadToken = (this.loadToken || 0) + 1;
    this.clearCurrentModel();

    const levels = spec.levels || [];
    const total = Number(spec.total_floors) || 16;
    if (!levels.length || total < Math.max(...levels.map((level) => level.number))) {
      throw new Error('Invalid building levels.');
    }

    const building = new THREE.Group();
    const story = 3.9;

    // Ground site plaza & urban context
    const plazaMat = new THREE.MeshStandardMaterial({ color: '#39434b', roughness: 0.88 });
    const podiumMat = new THREE.MeshStandardMaterial({ color: '#cfc8bc', roughness: 0.75 });
    const darkTrim = new THREE.MeshStandardMaterial({ color: '#1b242d', metalness: 0.72, roughness: 0.3 });
    const grassMat = new THREE.MeshStandardMaterial({ color: '#385843', roughness: 0.92 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: '#2b593c', roughness: 0.88 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4f3b2c', roughness: 0.9 });
    const contextMat = new THREE.MeshStandardMaterial({ color: '#23313d', roughness: 0.85, transparent: true, opacity: 0.55 });

    // Ground plane
    const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 48), plazaMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2.42;
    ground.receiveShadow = true;
    building.add(ground);

    // Stepped podium & entrance plaza + reflecting water feature & bollards
    addBox(building, 0, -1.2, 0, 74, 2.4, 58, podiumMat);
    addBox(building, 0, -2.15, 0, 86, 0.5, 70, new THREE.MeshStandardMaterial({ color: '#6b7278', roughness: 0.82 }));
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#1f4f66',
      roughness: 0.08,
      metalness: 0.15,
      reflectivity: 0.95
    });
    for (const sx of [-1, 1]) {
      addBox(building, sx * 21, -1.85, 31.5, 16, 0.18, 6.5, waterMat, { castShadow: false });
      for (const bx of [11, 16, 21, 26]) {
        addBox(building, sx * bx, -1.35, 35.5, 0.28, 1.1, 0.28, darkTrim);
        addBox(building, sx * bx, -0.82, 35.5, 0.3, 0.14, 0.3, canopyGlow, { castShadow: false });
      }
    }

    // Entrance canopy
    addBox(building, 0, 3.6, 26.5, 18, 0.45, 7.5, darkTrim);
    const canopyGlow = new THREE.MeshStandardMaterial({
      color: '#ffe4b5',
      emissive: '#ffcf86',
      emissiveIntensity: 0.65
    });
    this.windowGlowMaterials.push(canopyGlow);
    addBox(building, 0, 3.35, 26.5, 16.5, 0.06, 6.2, canopyGlow, { castShadow: false });

    // Landscape planters & trees around podium
    for (const [px, pz] of [
      [-33, 26],
      [-22, 28],
      [22, 28],
      [33, 26],
      [-33, -24],
      [33, -24]
    ]) {
      addBox(building, px, -1.75, pz, 5.5, 0.6, 5.5, grassMat);
      addBox(building, px, -0.3, pz, 0.45, 2.6, 0.45, trunkMat);
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1, 1), foliageMat);
      crown.position.set(px, 1.8, pz);
      crown.castShadow = true;
      building.add(crown);
    }

    // Subtle distant urban context blocks
    for (const [cx, cz, cw, ch, cd] of [
      [-95, -45, 34, 26, 28],
      [98, -35, 30, 32, 32],
      [-88, 65, 28, 18, 24],
      [92, 70, 36, 22, 26],
      [0, -95, 50, 28, 28]
    ]) {
      addBox(building, cx, ch / 2 - 2.4, cz, cw, ch, cd, contextMat, { castShadow: false, receiveShadow: false });
    }

    // Stepped tower blocks
    const blocks = [
      { first: 1, last: 4, width: 60, depth: 45 },
      { first: 5, last: 8, width: 58, depth: 43 },
      { first: 9, last: 12, width: 56, depth: 41 },
      { first: 13, last: 16, width: 54, depth: 39 }
    ];

    for (const block of blocks) {
      const section = new THREE.Group();
      section.position.y = (block.first - 1) * story;
      building.add(section);
      addFacade(section, block.width, block.depth, (block.last - block.first + 1) * story);

      for (let number = block.first; number <= Math.min(block.last, total); number++) {
        const y = (number - block.first + 1) * story;
        addBox(section, 0, y - 0.15, 0, block.width + 0.7, 0.3, block.depth + 0.7, podiumMat);

        // Subtle interior glowing floorplate core for realism
        const coreGlow = new THREE.MeshStandardMaterial({
          color: '#ffdfaa',
          emissive: '#ffcf82',
          emissiveIntensity: 0.12,
          roughness: 0.9
        });
        this.windowGlowMaterials.push(coreGlow);
        addBox(section, 0, y - story * 0.5, 0, block.width * 0.78, story * 0.65, block.depth * 0.74, coreGlow, {
          castShadow: false,
          receiveShadow: false
        });

        const level = levels.find((item) => item.number === number);
        if (!level) continue;

        // Interactive hover/select glow plate for selectable floors
        const highlightMat = new THREE.MeshBasicMaterial({
          color: '#e6b450',
          transparent: true,
          opacity: 0.14,
          depthWrite: false
        });
        const highlight = new THREE.Mesh(
          new THREE.BoxGeometry(block.width + 1.1, story * 0.88, block.depth + 1.1),
          highlightMat
        );
        highlight.position.set(0, y - story * 0.5, 0);
        highlight.name = `floor_${number}`;
        section.add(highlight);
        this.floorHoverOverlays.set(String(number), highlightMat);

        const label = floorLabel(level.label, number);
        label.position.set(0, y - story * 0.5, block.depth / 2 + 2.2);
        label.name = `floor_${number}`;
        section.add(label);

        const pick = new THREE.Mesh(
          new THREE.PlaneGeometry(block.width + 2, story * 0.9),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
        );
        pick.position.set(0, y - story * 0.5, block.depth / 2 + 0.9);
        pick.name = `floor_${number}`;
        section.add(pick);
      }
    }

    // Architectural roof crown & mechanical penthouse
    const top = total * story;
    const topWidth = 54;
    const topDepth = 39;
    addBox(building, 0, top + 0.15, 0, topWidth + 1.6, 0.7, topDepth + 1.6, darkTrim);
    addBox(building, 0, top + 2.1, -3, 24, 3.4, 16, podiumMat);
    addBox(building, 0, top + 4.1, -3, 25, 0.5, 17, darkTrim);

    const parapet = new THREE.MeshStandardMaterial({ color: '#d0cbc0', roughness: 0.8 });
    addBox(building, 0, top + 0.9, -topDepth / 2, topWidth + 1.6, 1.1, 0.45, parapet);
    addBox(building, 0, top + 0.9, topDepth / 2, topWidth + 1.6, 1.1, 0.45, parapet);
    addBox(building, -topWidth / 2, top + 0.9, 0, 0.45, 1.1, topDepth + 1.6, parapet);
    addBox(building, topWidth / 2, top + 0.9, 0, 0.45, 1.1, topDepth + 1.6, parapet);

    building.userData.buildingPreview = true;
    this.model = building;
    this.scene.add(building);
    this.applyAtmosphere(this.atmosphere);
    this.fitModel();
  }

  focusOffice(office, immediate = false) {
    const sign = office === 'Office 1' ? -1 : 1;
    const target = new THREE.Vector3(sign * 25, 0, 0);
    const pos = target.clone().add(new THREE.Vector3(-sign * 30, 48, 58));
    this.controls.minDistance = 10;
    this.controls.maxDistance = 260;
    if (immediate) {
      this.controls.target.copy(target);
      this.camera.position.copy(pos);
      this.controls.update();
    } else {
      this.orbitTween = {
        startPos: this.camera.position.clone(),
        endPos: pos,
        startTarget: this.controls.target.clone(),
        endTarget: target,
        t: 0
      };
    }
  }

  setWalkMode(enabled) {
    if (enabled && (!this.model || !this.floorSpec)) return;
    if (!enabled) this.stopGuidedTour();
    this.walkMode = !!enabled;
    this.cameraTween = null;
    this.orbitTween = null;
    if (this.roomCallouts) this.roomCallouts.visible = !this.walkMode && this.labelsVisible !== false;
    if (this.walkCeiling) this.walkCeiling.visible = this.walkMode;
    if (this.frontGlassGroup) {
      this.frontGlassGroup.traverse((obj) => {
        if (obj.isMesh) obj.visible = this.walkMode;
      });
    }
    this.walkKeys.clear();
    this.walkVelocity.set(0, 0, 0);
    this.controls.enabled = !this.walkMode;
    this.renderer.domElement.style.touchAction = this.walkMode ? 'none' : '';
    this.renderer.domElement.style.cursor = this.walkMode ? 'grab' : '';

    if (this.walkMode) {
      const isOffice = Boolean(this.selectedOffice);
      const sign = this.selectedOffice === 'Office 2' ? 1 : -1;
      // Full-floor walkthrough allows walking across Lobby + Office 1 + Office 2!
      this.walkBounds = isOffice
        ? { minX: sign < 0 ? -47 : 4, maxX: sign < 0 ? -4 : 47, minZ: -35, maxZ: 35 }
        : { minX: -47, maxX: 47, minZ: -35, maxZ: 35 };

      const startPos = isOffice ? new THREE.Vector3(sign * 27, 1.72, 29) : new THREE.Vector3(0, 1.72, 29);
      const startYaw = isOffice ? (sign < 0 ? 0.34 : -0.34) : 0;

      this.camera.near = 0.08;
      this.camera.far = 500;
      this.camera.fov = 66;
      this.camera.updateProjectionMatrix();

      this.camera.position.copy(startPos);
      this.walkYaw = startYaw;
      this.walkPitch = 0;
      this.updateWalkLook();
    } else if (this.model) {
      this.camera.fov = 40;
      this.camera.updateProjectionMatrix();
      this.fitModel();
      if (this.selectedOffice) this.focusOffice(this.selectedOffice);
    }
    this.onWalkChange?.(this.walkMode);
  }

  setAutoRotate(enabled) {
    this.controls.autoRotate = !!enabled;
    this.controls.autoRotateSpeed = 0.7;
  }

  startGuidedTour() {
    if (!this.walkMode) this.setWalkMode(true);
    if (!this.walkMode) return;
    this.stopGuidedTour();
    const stops = ['lobby', 'entrance', 'reception', 'conference', 'workstations', 'pantry', 'itroom', 'toilets', 'window'];
    let idx = 0;
    const step = () => {
      if (!this.walkMode || this.disposed) {
        this.stopGuidedTour();
        return;
      }
      const key = stops[idx];
      this.flyToWaypoint(key);
      this.onTourChange?.(key);
      idx = (idx + 1) % stops.length;
    };
    step();
    this.tourTimer = setInterval(step, 4000);
  }

  stopGuidedTour() {
    if (this.tourTimer) {
      clearInterval(this.tourTimer);
      this.tourTimer = null;
      this.onTourChange?.(null);
    }
  }

  flyToWaypoint(waypoint) {
    if (!this.walkMode) return;
    const sign = this.selectedOffice === 'Office 2' ? 1 : -1;
    const waypoints = {
      lobby: { pos: new THREE.Vector3(0, 1.72, 26), yaw: 0, pitch: 0 },
      entrance: { pos: new THREE.Vector3(sign * 3.5, 1.72, 22), yaw: sign < 0 ? Math.PI / 2 : -Math.PI / 2, pitch: -0.02 },
      reception: { pos: new THREE.Vector3(sign * 15.5, 1.72, 31), yaw: 0, pitch: -0.02 },
      conference: { pos: new THREE.Vector3(sign * 34.8, 1.72, 0), yaw: sign < 0 ? Math.PI / 2 : -Math.PI / 2, pitch: -0.04 },
      workstations: { pos: new THREE.Vector3(sign * 34, 1.72, 15.5), yaw: Math.PI, pitch: -0.04 },
      pantry: { pos: new THREE.Vector3(sign * 16.5, 1.72, -16), yaw: 0, pitch: -0.03 },
      itroom: { pos: new THREE.Vector3(sign * 28, 1.72, -16), yaw: 0, pitch: -0.03 },
      toilets: { pos: new THREE.Vector3(0, 1.72, -10.5), yaw: 0, pitch: -0.03 },
      window: { pos: new THREE.Vector3(sign * 42, 1.72, 28), yaw: sign < 0 ? 0.75 : -0.75, pitch: -0.02 }
    };
    const target = waypoints[waypoint];
    if (!target) return;
    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos: target.pos,
      startYaw: this.walkYaw,
      endYaw: target.yaw,
      startPitch: this.walkPitch,
      endPitch: target.pitch,
      t: 0
    };
  }

  updateWalkLook() {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.walkPitch, this.walkYaw, 0);
  }

  walkStep(direction, amount = 2.4) {
    if (!this.walkMode) return;
    this.cameraTween = null;
    const forward = new THREE.Vector3(-Math.sin(this.walkYaw), 0, -Math.cos(this.walkYaw));
    const right = new THREE.Vector3(Math.cos(this.walkYaw), 0, -Math.sin(this.walkYaw));
    if (direction === 'forward') this.camera.position.addScaledVector(forward, amount);
    if (direction === 'back') this.camera.position.addScaledVector(forward, -amount);
    if (direction === 'left') this.camera.position.addScaledVector(right, -amount);
    if (direction === 'right') this.camera.position.addScaledVector(right, amount);
    const b = this.walkBounds;
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, b.minX, b.maxX);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, b.minZ, b.maxZ);
  }

  walkTurn(direction) {
    if (this.walkMode) {
      this.cameraTween = null;
      this.walkYaw += direction === 'left' ? 0.22 : -0.22;
      this.updateWalkLook();
    }
  }

  onWalkPointerDown(event) {
    if (!this.walkMode) return;
    this.cameraTween = null;
    this.walkPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  onWalkPointerMove(event) {
    if (!this.walkMode || this.walkPointer?.id !== event.pointerId) return;
    this.walkYaw -= (event.clientX - this.walkPointer.x) * 0.0042;
    this.walkPitch = THREE.MathUtils.clamp(this.walkPitch - (event.clientY - this.walkPointer.y) * 0.0042, -1.15, 1.15);
    this.walkPointer.x = event.clientX;
    this.walkPointer.y = event.clientY;
    this.updateWalkLook();
  }

  onWalkPointerUp(event) {
    if (this.walkPointer?.id === event.pointerId) {
      this.walkPointer = null;
      if (this.walkMode) this.renderer.domElement.style.cursor = 'grab';
    }
  }

  onWalkKeyDown(event) {
    if (!this.walkMode) return;
    if (event.key === 'Escape') {
      this.setWalkMode(false);
      return;
    }
    if (event.target?.closest?.('input,textarea,select,dialog')) return;
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      this.cameraTween = null;
      this.walkKeys.add(key);
      event.preventDefault();
    }
  }

  onWalkKeyUp(event) {
    this.walkKeys.delete(event.key.toLowerCase());
  }

  fitModel() {
    if (!this.model) return;
    const box = new THREE.Box3().setFromObject(this.model);
    if (box.isEmpty()) return;
    if (this.model.userData.buildingPreview) {
      const target = new THREE.Vector3(0, 28, 0);
      this.controls.target.copy(target);
      this.camera.position.set(78, 54, 96);
      this.camera.near = 0.5;
      this.camera.far = 1500;
      this.camera.updateProjectionMatrix();
      this.controls.minDistance = 42;
      this.controls.maxDistance = 240;
      this.controls.update();
      return;
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 1);
    this.controls.target.copy(center);
    this.camera.position.copy(center).add(new THREE.Vector3(radius * 0.68, radius * 0.85, radius * 0.92));
    this.camera.near = Math.max(0.05, radius / 1000);
    this.camera.far = Math.max(1000, radius * 20);
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = radius * 0.28;
    this.controls.maxDistance = radius * 6;
    this.controls.update();
  }

  onCanvasPointerMove(event) {
    if (!this.model || this.walkMode || !this.floorHoverOverlays.size) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    let foundFloor = null;
    for (const hit of this.raycaster.intersectObject(this.model, true)) {
      let object = hit.object;
      while (object && object !== this.model) {
        if (object.name?.startsWith('floor_')) {
          foundFloor = object.name.slice(6);
          break;
        }
        object = object.parent;
      }
      if (foundFloor) break;
    }
    if (foundFloor !== this.hoveredFloorId) {
      this.hoveredFloorId = foundFloor;
      for (const [id, mat] of this.floorHoverOverlays) {
        mat.opacity = id === foundFloor ? 0.42 : 0.14;
      }
      this.renderer.domElement.style.cursor = foundFloor ? 'pointer' : '';
      this.onHoverFloor?.(foundFloor);
    }
  }

  onCanvasClick(event) {
    if (!this.model || this.walkMode) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    for (const hit of this.raycaster.intersectObject(this.model, true)) {
      let object = hit.object;
      while (object && object !== this.model) {
        const name = object.name || '';
        if (name.startsWith('unit_')) {
          this.onPick('unit', name.slice(5));
          return;
        }
        if (name.startsWith('floor_')) {
          this.onPick('floor', name.slice(6));
          return;
        }
        object = object.parent;
      }
    }
  }

  zoom(direction) {
    if (this.walkMode) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.multiplyScalar(direction > 0 ? 0.8 : 1.25);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  reset() {
    if (this.walkMode) {
      this.setWalkMode(false);
      this.setWalkMode(true);
      return;
    }
    this.fitModel();
    if (this.selectedOffice) this.focusOffice(this.selectedOffice);
  }

  animate() {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.walkMode) {
      if (this.cameraTween) {
        this.cameraTween.t = Math.min(1, this.cameraTween.t + dt * 1.4);
        const ease = 1 - Math.pow(1 - this.cameraTween.t, 3);
        this.camera.position.lerpVectors(this.cameraTween.startPos, this.cameraTween.endPos, ease);
        this.walkYaw = THREE.MathUtils.lerp(this.cameraTween.startYaw, this.cameraTween.endYaw, ease);
        this.walkPitch = THREE.MathUtils.lerp(this.cameraTween.startPitch, this.cameraTween.endPitch, ease);
        this.updateWalkLook();
        if (this.cameraTween.t >= 1) this.cameraTween = null;
      } else {
        const forward =
          Number(this.walkKeys.has('w') || this.walkKeys.has('arrowup')) -
          Number(this.walkKeys.has('s') || this.walkKeys.has('arrowdown'));
        const sideways =
          Number(this.walkKeys.has('d') || this.walkKeys.has('arrowright')) -
          Number(this.walkKeys.has('a') || this.walkKeys.has('arrowleft'));
        if (forward || sideways) {
          this.stopGuidedTour();
          const length = Math.hypot(forward, sideways);
          if (forward) this.walkStep('forward', (forward / length) * dt * 10);
          if (sideways) this.walkStep('right', (sideways / length) * dt * 10);
          this.walkBobPhase = (this.walkBobPhase || 0) + dt * 11;
          this.camera.position.y = 1.72 + Math.sin(this.walkBobPhase) * 0.032;
        } else {
          this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, 1.72, dt * 8);
        }
      }
      this.onWalkPosition?.({
        x: this.camera.position.x,
        z: this.camera.position.z,
        yaw: this.walkYaw
      });
    } else {
      if (this.orbitTween) {
        this.orbitTween.t = Math.min(1, this.orbitTween.t + dt * 1.8);
        const ease = 1 - Math.pow(1 - this.orbitTween.t, 3);
        this.camera.position.lerpVectors(this.orbitTween.startPos, this.orbitTween.endPos, ease);
        this.controls.target.lerpVectors(this.orbitTween.startTarget, this.orbitTween.endTarget, ease);
        if (this.orbitTween.t >= 1) this.orbitTween = null;
      }
      this.controls.update();
    }

    this.renderer.render(this.scene, this.camera);
  }

  disposeModel(model) {
    model.traverse((object) => {
      if (object.userData.sharedExternal) return;
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value?.isTexture) value.dispose();
        }
        material.dispose();
      }
    });
  }

  destroy() {
    this.disposed = true;
    this.stopGuidedTour();
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('click', this.onCanvasClick);
    dom.removeEventListener('pointermove', this.onCanvasPointerMove);
    dom.removeEventListener('pointerdown', this.onWalkPointerDown);
    dom.removeEventListener('pointermove', this.onWalkPointerMove);
    dom.removeEventListener('pointerup', this.onWalkPointerUp);
    dom.removeEventListener('pointercancel', this.onWalkPointerUp);
    document.removeEventListener('keydown', this.onWalkKeyDown);
    document.removeEventListener('keyup', this.onWalkKeyUp);
    this.controls.dispose();
    if (this.envRT) this.envRT.dispose();
    if (this.scene.background?.isTexture) this.scene.background.dispose();
    this.clearCurrentModel();
    this.renderer.dispose();
    dom.remove();
  }
}
