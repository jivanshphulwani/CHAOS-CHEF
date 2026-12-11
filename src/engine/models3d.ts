import * as THREE from 'three';
import {
  ChefOutfit,
  CustomerOrder,
  INGREDIENTS,
  IngredientType,
  KitchenItem,
  STATION_COORDS,
} from '../shared/gameTypes';
import {
  createCheckerFloorTexture,
  createSubwayTileTexture,
  createWoodTexture,
} from './proceduralTextures';

export interface ChefRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  apronMat: THREE.MeshStandardMaterial;
  hatBandMat: THREE.MeshStandardMaterial;
  neckerchiefMat: THREE.MeshStandardMaterial;
  leftShoulder: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  leftUpperArm: THREE.Mesh;
  leftForearm: THREE.Mesh;
  leftHandGroup: THREE.Group;
  rightUpperArm: THREE.Mesh;
  rightForearm: THREE.Mesh;
  rightHandGroup: THREE.Group;
  rightKnife: THREE.Group;
  leftRing: THREE.Mesh;
  rightRing: THREE.Mesh;
}

export function createChefRig(outfit: ChefOutfit): ChefRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7c5a3, roughness: 0.65 });
  const coatMat = new THREE.MeshStandardMaterial({ color: 0xfefcf8, roughness: 0.55 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.35, metalness: 0.15 });
  const apronMat = new THREE.MeshStandardMaterial({ color: outfit.apronColor, roughness: 0.62 });
  const hatBandMat = new THREE.MeshStandardMaterial({ color: outfit.hatBandColor, roughness: 0.45 });
  const neckerchiefMat = new THREE.MeshStandardMaterial({ color: outfit.neckerchiefColor, roughness: 0.5 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.75 });
  const buttonMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.4 });

  // Grounded boots
  for (const side of [-1, 1]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.24), bootMat);
    boot.position.set(side * 0.13, 0.06, 0.03);
    boot.castShadow = true;
    root.add(boot);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.075, 0.5, 12), pantsMat);
    leg.position.set(side * 0.13, 0.35, 0);
    leg.castShadow = true;
    root.add(leg);
  }

  // Torso group (can lean toward active hands)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.6, 0);
  root.add(torsoGroup);

  const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.68, 16), coatMat);
  belly.position.y = 0.36;
  belly.castShadow = true;
  belly.receiveShadow = true;
  torsoGroup.add(belly);

  // Double-breasted buttons
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), buttonMat);
      btn.position.set(side * 0.065, 0.25 + i * 0.14, -0.24);
      torsoGroup.add(btn);
    }
  }

  // Apron front & waist tie
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.06), apronMat);
  apron.position.set(0, 0.24, -0.25);
  apron.castShadow = true;
  torsoGroup.add(apron);

  const waistBand = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.06, 16), apronMat);
  waistBand.position.y = 0.38;
  torsoGroup.add(waistBand);

  // Neckerchief
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 20), neckerchiefMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.7;
  torsoGroup.add(scarf);

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.94, 0);
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // Big cartoon nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshStandardMaterial({ color: 0xf4978e, roughness: 0.55 }));
  nose.position.set(0, -0.01, -0.22);
  headGroup.add(nose);

  // Expressive eyes
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), eyeWhiteMat);
    eye.position.set(side * 0.08, 0.05, -0.19);
    headGroup.add(eye);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), pupilMat);
    pupil.position.set(side * 0.08, 0.05, -0.22);
    headGroup.add(pupil);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.018, 0.02), hairMat);
    brow.position.set(side * 0.085, 0.1, -0.2);
    brow.rotation.z = side * -0.12;
    headGroup.add(brow);
  }

  // Handlebar Mustache (2 curled halves)
  for (const side of [-1, 1]) {
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.07, 4, 8), hairMat);
    stache.rotation.z = Math.PI / 2 + side * 0.35;
    stache.position.set(side * 0.055, -0.065, -0.21);
    headGroup.add(stache);
  }

  // Tall Pleated Chef Toque Hat
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.18, 0);
  headGroup.add(hatGroup);

  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.205, 0.08, 18), hatBandMat);
  hatBand.position.y = 0.04;
  hatBand.castShadow = true;
  hatGroup.add(hatBand);

  const hatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.16, 18), coatMat);
  hatBase.position.y = 0.14;
  hatBase.castShadow = true;
  hatGroup.add(hatBase);

  const hatPuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), coatMat);
  hatPuff.scale.set(1.05, 0.72, 1.05);
  hatPuff.position.y = 0.28;
  hatPuff.castShadow = true;
  hatGroup.add(hatPuff);

  // Articulated Arms & Hands
  const leftHandMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.42 });
  const rightHandMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });

  const buildArm = (handMat: THREE.MeshStandardMaterial, ringColor: number) => {
    const upperGeo = new THREE.CylinderGeometry(0.055, 0.05, 1, 10);
    const upperArm = new THREE.Mesh(upperGeo, sleeveMat);
    upperArm.castShadow = true;
    root.add(upperArm);

    const foreGeo = new THREE.CylinderGeometry(0.05, 0.042, 1, 10);
    const forearm = new THREE.Mesh(foreGeo, skinMat);
    forearm.castShadow = true;
    root.add(forearm);

    const handGroup = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), handMat);
    palm.scale.set(1.05, 0.72, 1.2);
    palm.castShadow = true;
    handGroup.add(palm);

    // Thumb & fingers mitt
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.045, 4, 8), handMat);
    thumb.position.set(0.07, 0.01, -0.02);
    thumb.rotation.z = -0.6;
    handGroup.add(thumb);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.07, 12), coatMat);
    cuff.position.z = 0.07;
    cuff.rotation.x = Math.PI / 2;
    handGroup.add(cuff);

    root.add(handGroup);

    // Subtle ground/counter target ring under each hand
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.15, 24),
      new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    root.add(ring);

    return { upperArm, forearm, handGroup, ring };
  };

  const leftArm = buildArm(leftHandMat, 0x38bdf8);
  const rightArm = buildArm(rightHandMat, 0xf97316);

  // Mini Chef Knife prop attached to Right Hand (shown during chopping)
  const rightKnife = new THREE.Group();
  const kBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.016, 0.06, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.18 })
  );
  kBlade.position.set(0, -0.02, -0.14);
  const kHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.1, 8),
    new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.6 })
  );
  kHandle.rotation.x = Math.PI / 2;
  kHandle.position.set(0, -0.02, 0.0);
  rightKnife.add(kBlade, kHandle);
  rightKnife.visible = false;
  rightArm.handGroup.add(rightKnife);

  return {
    root,
    torsoGroup,
    headGroup,
    apronMat,
    hatBandMat,
    neckerchiefMat,
    leftShoulder: new THREE.Vector3(-0.31, 1.32, 0),
    rightShoulder: new THREE.Vector3(0.31, 1.32, 0),
    leftUpperArm: leftArm.upperArm,
    leftForearm: leftArm.forearm,
    leftHandGroup: leftArm.handGroup,
    rightUpperArm: rightArm.upperArm,
    rightForearm: rightArm.forearm,
    rightHandGroup: rightArm.handGroup,
    rightKnife,
    leftRing: leftArm.ring,
    rightRing: rightArm.ring,
  };
}

export interface KitchenEnvironmentRefs {
  root: THREE.Group;
  blenderBlades: THREE.Group;
  stoveGlows: THREE.Mesh[];
  ovenGlow: THREE.Mesh;
  fryerOil: THREE.Mesh;
  pingMarker: THREE.Group;
  stationInteractables: THREE.Object3D[];
}

export function createKitchenEnvironment(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): KitchenEnvironmentRefs {
  const root = new THREE.Group();
  const stationInteractables: THREE.Object3D[] = [];

  const checkerTex = createCheckerFloorTexture(maxAnisotropy);
  const woodTex = createWoodTexture(maxAnisotropy, '#c48a52');
  const darkWoodTex = createWoodTexture(maxAnisotropy, '#8b5a2b');
  const subwayTex = createSubwayTileTexture(maxAnisotropy);

  // Kitchen Floor (grounded at y = 0)
  const kitchenFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 5.8),
    new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.55, metalness: 0.05 })
  );
  kitchenFloor.rotation.x = -Math.PI / 2;
  kitchenFloor.receiveShadow = true;
  root.add(kitchenFloor);

  // Dining Floor (offset slightly below y=-0.02 to prevent Z-fighting, extending outward)
  const diningFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 16),
    new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.65 })
  );
  diningFloor.rotation.x = -Math.PI / 2;
  diningFloor.position.set(0, -0.015, 2.2);
  diningFloor.receiveShadow = true;
  root.add(diningFloor);

  // Back wall with subway tiles (z = -2.1)
  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(6.6, 3.2, 0.22),
    new THREE.MeshStandardMaterial({ map: subwayTex, roughness: 0.38 })
  );
  backWall.position.set(0, 1.6, -2.1);
  backWall.receiveShadow = true;
  root.add(backWall);

  // Left side partial wall (x = -2.35)
  const leftWall = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 3.2, 4.4),
    new THREE.MeshStandardMaterial({ map: subwayTex, roughness: 0.4 })
  );
  leftWall.position.set(-2.35, 1.6, -0.1);
  leftWall.receiveShadow = true;
  root.add(leftWall);

  // Right side partial wall (x = 2.35)
  const rightWall = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 3.2, 4.4),
    new THREE.MeshStandardMaterial({ color: 0xf4e8d8, roughness: 0.72 })
  );
  rightWall.position.set(2.35, 1.6, -0.1);
  rightWall.receiveShadow = true;
  root.add(rightWall);

  // Counter helper
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x3b6e5c, roughness: 0.55 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xf8f4ec, roughness: 0.25, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.28, metalness: 0.8 });

  const addCounterBlock = (x: number, z: number, w: number, d: number, h = 0.92) => {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.08, d), cabinetMat);
    base.position.y = (h - 0.08) / 2;
    base.castShadow = true;
    base.receiveShadow = true;
    grp.add(base);

    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.08, d + 0.05), counterTopMat);
    top.position.y = h - 0.04;
    top.castShadow = true;
    top.receiveShadow = true;
    grp.add(top);

    root.add(grp);
    return grp;
  };

  // U-shaped wrap-around counters + Front Pass
  addCounterBlock(-1.62, -0.15, 0.82, 3.25); // Left Wing (Fridge & Bins)
  addCounterBlock(0.0, -1.52, 3.9, 0.76); // Back Counter (Produce, Board, Plate, Stove)
  addCounterBlock(1.62, 0.05, 0.82, 3.15); // Right Wing (Fryer, Oven, Blender, Sink)
  addCounterBlock(0.0, 1.25, 2.75, 0.66, 0.92); // Front Serving Pass & Bakery

  // --- STATION 1: Stainless Steel Fridge Backdrop on Left Wing ---
  const fridgeGroup = new THREE.Group();
  fridgeGroup.position.set(-1.95, 0, 0.15);
  const fridgeBody = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.05, 1.25), steelMat);
  fridgeBody.position.y = 1.025;
  fridgeBody.castShadow = true;
  fridgeGroup.add(fridgeBody);
  for (const dz of [-0.28, 0.28]) {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), brassMat);
    handle.position.set(0.24, 1.38, dz);
    fridgeGroup.add(handle);
  }
  root.add(fridgeGroup);

  // Ingredient Tray Pads (every ingredient has a visible 3D tray & sample prop!)
  for (const spec of Object.values(INGREDIENTS)) {
    const trayGroup = new THREE.Group();
    trayGroup.position.set(spec.binPosition.x, 0.94, spec.binPosition.z);

    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.05, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
    );
    tray.castShadow = true;
    trayGroup.add(tray);

    const iconOrb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.1, 0.05, 14),
      new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.45 })
    );
    iconOrb.position.y = 0.04;
    trayGroup.add(iconOrb);

    trayGroup.userData.stationId = spec.station;
    stationInteractables.push(trayGroup);
    root.add(trayGroup);
  }

  // --- STATION 2: Cutting Board ---
  const boardGroup = new THREE.Group();
  boardGroup.position.set(
    STATION_COORDS.cutting_board.position.x,
    0.92,
    STATION_COORDS.cutting_board.position.z
  );
  const boardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.045, 0.42),
    new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.65 })
  );
  boardMesh.position.y = 0.022;
  boardMesh.receiveShadow = true;
  boardGroup.add(boardMesh);
  boardGroup.userData.stationId = 'cutting_board';
  stationInteractables.push(boardGroup);
  root.add(boardGroup);

  // --- STATION 3: Assembly Plate Stack ---
  const plateGroup = new THREE.Group();
  plateGroup.position.set(
    STATION_COORDS.assembly_plate.position.x,
    0.92,
    STATION_COORDS.assembly_plate.position.z
  );
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.08 });
  const plateRim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.03, 24), plateMat);
  plateRim.position.y = 0.016;
  plateRim.receiveShadow = true;
  plateGroup.add(plateRim);
  plateGroup.userData.stationId = 'assembly_plate';
  stationInteractables.push(plateGroup);
  root.add(plateGroup);

  // --- STATION 4: Stove & Skillet + Range Hood ---
  const stoveGroup = new THREE.Group();
  stoveGroup.position.set(
    STATION_COORDS.stove_pan.position.x,
    0.92,
    STATION_COORDS.stove_pan.position.z
  );
  const stoveBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.06, 0.54),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.65 })
  );
  stoveBase.position.y = 0.03;
  stoveGroup.add(stoveBase);

  const stoveGlows: THREE.Mesh[] = [];
  for (const bx of [-0.14, 0.14]) {
    const burner = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.015, 8, 20),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.5,
      })
    );
    burner.rotation.x = Math.PI / 2;
    burner.position.set(bx, 0.065, 0);
    stoveGroup.add(burner);
    stoveGlows.push(burner);
  }

  // Skillet pan
  const panBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.15, 0.055, 20),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.78 })
  );
  panBody.position.set(-0.08, 0.095, 0);
  panBody.castShadow = true;
  stoveGroup.add(panBody);
  const panHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.02, 0.24, 8),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 })
  );
  panHandle.rotation.z = Math.PI / 2;
  panHandle.position.set(-0.32, 0.11, 0);
  stoveGroup.add(panHandle);

  // Overhead stainless range hood
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.45, 4), steelMat);
  hood.rotation.y = Math.PI / 4;
  hood.position.set(0, 1.45, -0.05);
  stoveGroup.add(hood);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.8, 0.26), steelMat);
  chimney.position.set(0, 1.95, -0.05);
  stoveGroup.add(chimney);

  stoveGroup.userData.stationId = 'stove_pan';
  stationInteractables.push(stoveGroup);
  root.add(stoveGroup);

  // --- STATION 5: Deep Fryer ---
  const fryerGroup = new THREE.Group();
  fryerGroup.position.set(STATION_COORDS.fryer.position.x, 0.92, STATION_COORDS.fryer.position.z);
  const fryerBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.44), steelMat);
  fryerBox.position.y = 0.07;
  fryerGroup.add(fryerBox);
  const fryerOil = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.04, 0.34),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.4, roughness: 0.15 })
  );
  fryerOil.position.y = 0.135;
  fryerGroup.add(fryerOil);
  fryerGroup.userData.stationId = 'fryer';
  stationInteractables.push(fryerGroup);
  root.add(fryerGroup);

  // --- STATION 6: Brick Pizza Oven ---
  const ovenGroup = new THREE.Group();
  ovenGroup.position.set(STATION_COORDS.oven.position.x + 0.12, 0.92, STATION_COORDS.oven.position.z);
  const ovenDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 })
  );
  ovenDome.position.y = 0.05;
  ovenDome.castShadow = true;
  ovenGroup.add(ovenDome);

  const ovenGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.16, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xf97316,
      emissiveIntensity: 1.6,
    })
  );
  ovenGlow.position.set(-0.22, 0.11, 0);
  ovenGroup.add(ovenGlow);
  ovenGroup.userData.stationId = 'oven';
  stationInteractables.push(ovenGroup);
  root.add(ovenGroup);

  // --- STATION 7: Blender ---
  const blenderGroup = new THREE.Group();
  blenderGroup.position.set(STATION_COORDS.blender.position.x, 0.92, STATION_COORDS.blender.position.z);
  const blenderBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.14, 16),
    new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.3, metalness: 0.4 })
  );
  blenderBase.position.y = 0.07;
  blenderGroup.add(blenderBase);

  const pitcherMat = new THREE.MeshPhysicalMaterial({
    color: 0xe0f2fe,
    roughness: 0.08,
    metalness: 0,
    transmission: isSoftwareGl ? 0 : 0.78,
    transparent: true,
    opacity: isSoftwareGl ? 0.45 : 1,
    thickness: 0.3,
    ior: 1.5,
  });
  const pitcher = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.28, 16), pitcherMat);
  pitcher.position.y = 0.28;
  blenderGroup.add(pitcher);

  const blenderBlades = new THREE.Group();
  blenderBlades.position.y = 0.18;
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.025), steelMat);
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.012, 0.12), steelMat);
  blenderBlades.add(blade1, blade2);
  blenderGroup.add(blenderBlades);

  const blenderLid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.115, 0.035, 16),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
  );
  blenderLid.position.y = 0.43;
  blenderGroup.add(blenderLid);
  blenderGroup.userData.stationId = 'blender';
  stationInteractables.push(blenderGroup);
  root.add(blenderGroup);

  // --- STATION 8: Wash Sink ---
  const sinkGroup = new THREE.Group();
  sinkGroup.position.set(STATION_COORDS.sink.position.x, 0.92, STATION_COORDS.sink.position.z);
  const sinkBasin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.36), steelMat);
  sinkBasin.position.y = 0.02;
  sinkGroup.add(sinkBasin);
  const water = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.02, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, transparent: true, opacity: 0.75 })
  );
  water.position.y = 0.035;
  sinkGroup.add(water);
  const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.24, 10), steelMat);
  faucet.position.set(0, 0.14, 0.14);
  sinkGroup.add(faucet);
  sinkGroup.userData.stationId = 'sink';
  stationInteractables.push(sinkGroup);
  root.add(sinkGroup);

  // --- STATION 9: Trash Bin ---
  const trashGroup = new THREE.Group();
  trashGroup.position.set(STATION_COORDS.trash.position.x, 0, STATION_COORDS.trash.position.z);
  const trashBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.18, 0.68, 16),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.3 })
  );
  trashBody.position.y = 0.34;
  trashBody.castShadow = true;
  trashGroup.add(trashBody);
  const trashRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.21, 0.025, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  trashRim.rotation.x = Math.PI / 2;
  trashRim.position.y = 0.68;
  trashGroup.add(trashRim);
  trashGroup.userData.stationId = 'trash';
  stationInteractables.push(trashGroup);
  root.add(trashGroup);

  // --- STATION 10: Serving Pass Window & Order Bell ---
  const passGroup = new THREE.Group();
  passGroup.position.set(STATION_COORDS.serving_pass.position.x, 0.92, STATION_COORDS.serving_pass.position.z);
  const passMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.3 });
  const passTray = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.035, 0.45), passMat);
  passTray.position.y = 0.018;
  passGroup.add(passTray);
  // Brass order bell
  const bellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.025, 16), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
  bellBase.position.set(-0.36, 0.045, 0);
  const bellDome = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), brassMat);
  bellDome.position.set(-0.36, 0.055, 0);
  passGroup.add(bellBase, bellDome);
  passGroup.userData.stationId = 'serving_pass';
  stationInteractables.push(passGroup);
  root.add(passGroup);

  // --- DINING TABLES (3 tables facing the Serving Pass at z = 2.95) ---
  const tableXs = [-1.6, 0.0, 1.6];
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.72 });
  const tableWoodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.55 });
  for (const tx of tableXs) {
    const tGrp = new THREE.Group();
    tGrp.position.set(tx, 0, 2.95);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.72, 12), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 }));
    leg.position.y = 0.36;
    leg.castShadow = true;
    tGrp.add(leg);

    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 22), tableWoodMat);
    top.position.y = 0.75;
    top.castShadow = true;
    top.receiveShadow = true;
    tGrp.add(top);

    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.01, 1.05), clothMat);
    runner.position.y = 0.785;
    tGrp.add(runner);

    // Chair
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), tableWoodMat);
    chairSeat.position.set(0, 0.45, 0.72);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.06), tableWoodMat);
    chairBack.position.set(0, 0.7, 0.91);
    tGrp.add(chairSeat, chairBack);

    root.add(tGrp);
  }

  // Camera Director Ping Beacon
  const pingMarker = new THREE.Group();
  const pingRing = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.34, 28),
    new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide })
  );
  pingRing.rotation.x = -Math.PI / 2;
  const pingCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.32, 12),
    new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x7e22ce, emissiveIntensity: 0.9 })
  );
  pingCone.rotation.x = Math.PI;
  pingCone.position.y = 0.35;
  pingMarker.add(pingRing, pingCone);
  pingMarker.visible = false;
  root.add(pingMarker);

  return {
    root,
    blenderBlades,
    stoveGlows,
    ovenGlow,
    fryerOil,
    pingMarker,
    stationInteractables,
  };
}

export function createItemMesh(item: KitchenItem): THREE.Group {
  const grp = new THREE.Group();
  const isBurnt = item.state === 'burnt';
  const isChopped = item.state === 'chopped';
  const isCooked = item.state === 'cooked' || item.state === 'blended';

  const burntMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.95 });

  if (item.type === 'dish') {
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.13, 0.025, 20),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18 })
    );
    plate.castShadow = true;
    grp.add(plate);

    if (item.dishId === 'burger') {
      const bBot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.035, 16), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 }));
      bBot.position.y = 0.03;
      const patty = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 16), new THREE.MeshStandardMaterial({ color: 0x5c2612, roughness: 0.7 }));
      patty.position.y = 0.06;
      const letLeaf = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.1, 0.018, 12), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 }));
      letLeaf.position.y = 0.085;
      const tom = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.015, 12), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
      tom.position.y = 0.1;
      const bTop = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 }));
      bTop.position.y = 0.105;
      grp.add(bBot, patty, letLeaf, tom, bTop);
    } else if (item.dishId === 'pizza') {
      const crustColor = isBurnt ? 0x1c1917 : isCooked ? 0xd97706 : 0xfef08a;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 22), new THREE.MeshStandardMaterial({ color: crustColor, roughness: 0.65 }));
      base.position.y = 0.025;
      const sauce = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.01, 20), new THREE.MeshStandardMaterial({ color: isBurnt ? 0x292524 : 0xdc2626, roughness: 0.4 }));
      sauce.position.y = 0.038;
      const cheese = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.008, 18), new THREE.MeshStandardMaterial({ color: isBurnt ? 0x44403c : 0xfacc15, roughness: 0.35 }));
      cheese.position.y = 0.044;
      grp.add(base, sauce, cheese);
    } else if (item.dishId === 'sandwich') {
      for (let i = 0; i < 4; i++) {
        const cols = [0xfde68a, 0x22c55e, 0xef4444, 0xfde68a];
        const slice = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.16), new THREE.MeshStandardMaterial({ color: cols[i], roughness: 0.55 }));
        slice.position.y = 0.025 + i * 0.022;
        grp.add(slice);
      }
    } else if (item.dishId === 'fries') {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
      cup.position.y = 0.07;
      grp.add(cup);
      for (let i = 0; i < 6; i++) {
        const fry = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.12, 0.018), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 }));
        fry.position.set(((i % 3) - 1) * 0.03, 0.13, (Math.floor(i / 3) - 0.5) * 0.03);
        fry.rotation.z = (i - 2.5) * 0.08;
        grp.add(fry);
      }
    } else if (item.dishId === 'pancakes') {
      for (let i = 0; i < 3; i++) {
        const cake = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.024, 16), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.55 }));
        cake.position.y = 0.025 + i * 0.025;
        grp.add(cake);
      }
      const butter = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.04), new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.3 }));
      butter.position.y = 0.095;
      grp.add(butter);
    } else if (item.dishId === 'milkshake') {
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.055, 0.2, 16),
        new THREE.MeshStandardMaterial({ color: isCooked ? 0xf472b6 : 0xfbcfe8, roughness: 0.25 })
      );
      glass.position.y = 0.11;
      const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 8), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
      straw.position.set(0.02, 0.23, 0);
      straw.rotation.z = -0.22;
      grp.add(glass, straw);
    }
    return grp;
  }

  const ing = item.type as IngredientType;
  const spec = INGREDIENTS[ing];
  const baseColor = isBurnt
    ? burntMat
    : new THREE.MeshStandardMaterial({
        color:
          ing === 'patty' && isCooked
            ? 0x5c2612
            : ing === 'flour' && isCooked
            ? 0xd97706
            : ing === 'potato' && isCooked
            ? 0xfacc15
            : spec?.color || '#ffffff',
        roughness: 0.55,
      });

  if (isChopped) {
    // Chopped pieces cluster!
    for (let i = 0; i < 4; i++) {
      const bit = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.055), baseColor);
      bit.position.set((i % 2 === 0 ? -1 : 1) * 0.04, 0.02, (i < 2 ? -1 : 1) * 0.04);
      bit.rotation.y = i * 0.6;
      bit.castShadow = true;
      grp.add(bit);
    }
    return grp;
  }

  // Unchopped multi-part silhouettes
  if (ing === 'tomato' || ing === 'strawberry') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 12), baseColor);
    body.position.y = 0.07;
    body.castShadow = true;
    const stem = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.03, 6), new THREE.MeshStandardMaterial({ color: 0x16a34a }));
    stem.position.y = 0.145;
    grp.add(body, stem);
  } else if (ing === 'milk') {
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 12), baseColor);
    bottle.position.y = 0.08;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
    cap.position.y = 0.175;
    grp.add(bottle, cap);
  } else if (ing === 'bun' || ing === 'dough') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), baseColor);
    dome.position.y = 0.02;
    dome.castShadow = true;
    grp.add(dome);
  } else {
    const block = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.065, 14), baseColor);
    block.position.y = 0.035;
    block.castShadow = true;
    grp.add(block);
  }

  return grp;
}

export function createCustomerMesh(customer: CustomerOrder): THREE.Group {
  const grp = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: customer.shirtColor, roughness: 0.55 });
  const hairMat = new THREE.MeshStandardMaterial({ color: customer.hairColor, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.48, 14), shirtMat);
  torso.position.y = 0.72;
  torso.castShadow = true;
  grp.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), skinMat);
  head.position.y = 1.14;
  head.castShadow = true;
  grp.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.y = 1.16;
  grp.add(hair);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeMat);
    eye.position.set(side * 0.065, 1.15, -0.16);
    grp.add(eye);
  }

  return grp;
}
