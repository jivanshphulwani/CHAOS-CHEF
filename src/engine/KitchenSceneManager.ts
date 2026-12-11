import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraState,
  CHEF_OUTFITS,
  CustomerOrder,
  INGREDIENTS,
  KitchenItem,
  PlayerRole,
  RoomGameState,
  STATION_COORDS,
  Vec3,
} from '../shared/gameTypes';
import {
  ChefRig,
  createChefRig,
  createCustomerMesh,
  createItemMesh,
  createKitchenEnvironment,
  KitchenEnvironmentRefs,
} from './models3d';
import { detectSoftwareWebGL } from './proceduralTextures';

export interface ProjectedBubble {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  customer: CustomerOrder;
}

export interface ProjectedStationBar {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  label: string;
  progress: number;
  burnProgress: number;
  state: string;
}

export interface ProjectedPing {
  x: number;
  y: number;
  visible: boolean;
  label: string;
}

export interface ProjectedIngredientHint {
  id: string;
  name: string;
  x: number;
  y: number;
  visible: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

// Pre-allocated math helpers (zero GC inside render loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vElbow = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _proj = new THREE.Vector3();
const _handPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.06);

export class KitchenSceneManager {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private chef: ChefRig;
  private env: KitchenEnvironmentRefs;

  private itemMeshes = new Map<string, { group: THREE.Group; stateKey: string }>();
  private customerMeshes = new Map<string, THREE.Group>();
  private assemblyGroup = new THREE.Group();
  private assemblyKey = '';

  private particles: Particle[] = [];
  private particleGeo = new THREE.SphereGeometry(0.035, 6, 6);

  // Smoothed local targets
  private smoothLeftHand = new THREE.Vector3(-0.65, 1.15, -0.55);
  private smoothRightHand = new THREE.Vector3(0.65, 1.15, -0.55);
  private targetCamera: CameraState = {
    yaw: 0,
    pitch: 0.62,
    zoom: 5.8,
    focusX: 0,
    focusY: 1.0,
    focusZ: 0,
  };
  private currentCamera: CameraState = { ...this.targetCamera };

  private latestState: RoomGameState | null = null;
  private localRole: PlayerRole | null = null;
  private showcaseMode = true;
  private currentOutfitId = 'classic_white';

  // Camera drag & raycasting
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private isDragging = false;
  private dragMoved = false;
  private lastPointer = { x: 0, y: 0 };

  // Callbacks to React / Networking
  public onCameraChange?: (cam: CameraState) => void;
  public onCameraPing?: (pos: Vec3, label: string) => void;
  public onPointerMoveHand?: (pos: Vec3) => void;
  public onHudProjection?: (data: {
    bubbles: ProjectedBubble[];
    stationBars: ProjectedStationBar[];
    ping: ProjectedPing | null;
    nearestHint: ProjectedIngredientHint | null;
  }) => void;

  private lastEmitCamMs = 0;
  private hudProjectionTick = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x211813);
    this.scene.fog = new THREE.FogExp2(0x211813, 0.042);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 60);

    // Mandatory Studio RoomEnvironment Reflection
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3-Point Warm/Cool Studio Lighting Rig (<= 3 shadow casters)
    const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3b4859, 0.85);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.9);
    keyLight.position.set(3.8, 6.5, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    const d = 4.8;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
    rimLight.position.set(-4, 4, -4.5);
    this.scene.add(rimLight);

    const ovenPoint = new THREE.PointLight(0xfb923c, 1.4, 4.2, 2);
    ovenPoint.position.set(1.3, 1.35, 0.25);
    this.scene.add(ovenPoint);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.env = createKitchenEnvironment(maxAniso, this.isSoftwareGl);
    this.scene.add(this.env.root);

    this.chef = createChefRig(CHEF_OUTFITS[0]);
    this.scene.add(this.chef.root);

    this.assemblyGroup.position.set(
      STATION_COORDS.assembly_plate.position.x,
      0.96,
      STATION_COORDS.assembly_plate.position.z
    );
    this.scene.add(this.assemblyGroup);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  public setShowcaseMode(enabled: boolean): void {
    this.showcaseMode = enabled;
  }

  public setLocalRole(role: PlayerRole | null): void {
    this.localRole = role;
  }

  public applyOutfit(outfitId: string): void {
    if (this.currentOutfitId === outfitId) return;
    const outfit = CHEF_OUTFITS.find((o) => o.id === outfitId) ?? CHEF_OUTFITS[0];
    this.currentOutfitId = outfit.id;
    this.chef.apronMat.color.set(outfit.apronColor);
    this.chef.hatBandMat.color.set(outfit.hatBandColor);
    this.chef.neckerchiefMat.color.set(outfit.neckerchiefColor);
  }

  public setGameState(state: RoomGameState): void {
    this.latestState = state;
    this.applyOutfit(state.outfitId);
    this.targetCamera = { ...state.camera };
    this.syncItems(state.items);
    this.syncAssemblyParts(state);
    this.syncCustomers(state.customers);
  }

  public getCurrentCameraState(): CameraState {
    return { ...this.currentCamera };
  }

  public setLocalCameraPreview(cam: Partial<CameraState>): void {
    this.targetCamera = { ...this.targetCamera, ...cam };
  }

  public spawnBurst(x: number, y: number, z: number, colorHex: number, count = 8): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.4,
          0.9 + Math.random() * 1.3,
          (Math.random() - 0.5) * 1.4
        ),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
      });
    }
  }

  private syncItems(items: KitchenItem[]): void {
    const activeIds = new Set(items.map((i) => i.id));
    for (const [id, entry] of this.itemMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.group);
        this.itemMeshes.delete(id);
      }
    }

    for (const item of items) {
      const stateKey = `${item.type}:${item.dishId || ''}:${item.state}`;
      const existing = this.itemMeshes.get(item.id);
      if (!existing || existing.stateKey !== stateKey) {
        if (existing) this.scene.remove(existing.group);
        const mesh = createItemMesh(item);
        mesh.position.set(item.position.x, item.position.y, item.position.z);
        this.scene.add(mesh);
        this.itemMeshes.set(item.id, { group: mesh, stateKey });
      } else {
        existing.group.position.set(item.position.x, item.position.y, item.position.z);
      }
    }
  }

  private syncAssemblyParts(state: RoomGameState): void {
    const key = state.assemblyParts.map((p) => `${p.type}:${p.state}`).join('|');
    if (key === this.assemblyKey) return;
    this.assemblyKey = key;

    while (this.assemblyGroup.children.length > 0) {
      this.assemblyGroup.remove(this.assemblyGroup.children[0]);
    }

    state.assemblyParts.forEach((part, idx) => {
      const spec = INGREDIENTS[part.type];
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.025, 14),
        new THREE.MeshStandardMaterial({ color: spec?.color || '#ffffff', roughness: 0.5 })
      );
      disc.position.y = 0.025 + idx * 0.028;
      this.assemblyGroup.add(disc);
    });
  }

  private syncCustomers(customers: CustomerOrder[]): void {
    const ids = new Set(customers.map((c) => c.id));
    for (const [id, mesh] of this.customerMeshes.entries()) {
      if (!ids.has(id)) {
        this.scene.remove(mesh);
        this.customerMeshes.delete(id);
      }
    }

    const tableXs = [-1.6, 0.0, 1.6];
    for (const c of customers) {
      let mesh = this.customerMeshes.get(c.id);
      if (!mesh) {
        mesh = createCustomerMesh(c);
        this.scene.add(mesh);
        this.customerMeshes.set(c.id, mesh);
      }
      const tx = tableXs[c.seatIndex % 3];
      mesh.position.set(tx, 0, 3.65);
    }
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onPointerDown = (e: PointerEvent) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (this.isDragging && (this.localRole === 'camera' || this.showcaseMode)) {
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) this.dragMoved = true;
        this.lastPointer = { x: e.clientX, y: e.clientY };

        this.targetCamera.yaw -= dx * 0.008;
        this.targetCamera.pitch = THREE.MathUtils.clamp(
          this.targetCamera.pitch + dy * 0.006,
          0.25,
          1.25
        );

        const now = performance.now();
        if (this.localRole === 'camera' && now - this.lastEmitCamMs > 45) {
          this.lastEmitCamMs = now;
          this.onCameraChange?.({ ...this.targetCamera });
        }
      } else if (
        !this.showcaseMode &&
        (this.localRole === 'left_hand' || this.localRole === 'right_hand') &&
        e.buttons === 1
      ) {
        // Optional click-drag hand steering!
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        if (this.raycaster.ray.intersectPlane(_handPlane, _vA)) {
          this.onPointerMoveHand?.({ x: _vA.x, y: 1.08, z: _vA.z });
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.isDragging && !this.dragMoved && this.localRole === 'camera') {
        const rect = canvas.getBoundingClientRect();
        this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        const hits = this.raycaster.intersectObjects(this.env.stationInteractables, true);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          while (obj && !obj.userData.stationId) obj = obj.parent;
          const stId = obj?.userData?.stationId as keyof typeof STATION_COORDS | undefined;
          const label = stId && STATION_COORDS[stId] ? STATION_COORDS[stId].label : 'Look here!';
          this.onCameraPing?.(
            { x: hits[0].point.x, y: 1.05, z: hits[0].point.z },
            label
          );
        }
      }
      this.isDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (this.localRole !== 'camera' && !this.showcaseMode) return;
      this.targetCamera.zoom = THREE.MathUtils.clamp(
        this.targetCamera.zoom + e.deltaY * 0.0035,
        3.0,
        9.5
      );
      if (this.localRole === 'camera') {
        this.onCameraChange?.({ ...this.targetCamera });
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: true });
    canvas.addEventListener('webglcontextlost', onContextLost);

    this.cleanupEvents = () => {
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onContextLost);
    };
  }

  private cleanupEvents: () => void = () => {};

  private solveArmLimb(
    shoulder: THREE.Vector3,
    handWorld: THREE.Vector3,
    upperMesh: THREE.Mesh,
    foreMesh: THREE.Mesh,
    sideSign: number
  ): void {
    // Midpoint pushed slightly downward and outward for expressive cartoon elbow bend
    _vMid.addVectors(shoulder, handWorld).multiplyScalar(0.5);
    const dist = shoulder.distanceTo(handWorld);
    const bend = Math.max(0.08, 0.42 - dist * 0.14);
    _vElbow.set(_vMid.x + sideSign * bend * 0.55, _vMid.y - bend, _vMid.z + 0.12);

    // Upper arm segment
    const upperLen = Math.max(0.05, shoulder.distanceTo(_vElbow));
    _vMid.addVectors(shoulder, _vElbow).multiplyScalar(0.5);
    upperMesh.position.copy(_vMid);
    upperMesh.scale.set(1, upperLen, 1);
    _vDir.subVectors(_vElbow, shoulder).normalize();
    _quat.setFromUnitVectors(_vUp, _vDir);
    upperMesh.quaternion.copy(_quat);

    // Forearm segment
    const foreLen = Math.max(0.05, _vElbow.distanceTo(handWorld));
    _vMid.addVectors(_vElbow, handWorld).multiplyScalar(0.5);
    foreMesh.position.copy(_vMid);
    foreMesh.scale.set(1, foreLen, 1);
    _vDir.subVectors(handWorld, _vElbow).normalize();
    _quat.setFromUnitVectors(_vUp, _vDir);
    foreMesh.quaternion.copy(_quat);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      if (this.showcaseMode || !this.latestState) {
        // Gentle atmospheric pan around the chef & kitchen on Title Screen
        this.currentCamera.yaw = Math.sin(elapsed * 0.22) * 0.75;
        this.currentCamera.pitch = 0.56;
        this.currentCamera.zoom = 5.4;
        this.currentCamera.focusX = 0;
        this.currentCamera.focusY = 1.05;
        this.currentCamera.focusZ = 0;

        this.smoothLeftHand.set(-0.65 + Math.sin(elapsed * 1.8) * 0.18, 1.12 + Math.cos(elapsed * 2.4) * 0.08, -0.55);
        this.smoothRightHand.set(0.65 + Math.cos(elapsed * 1.5) * 0.18, 1.16 + Math.sin(elapsed * 2.2) * 0.1, -0.55);
      } else {
        // Exponential camera damping
        this.currentCamera.yaw = THREE.MathUtils.damp(this.currentCamera.yaw, this.targetCamera.yaw, 9, dt);
        this.currentCamera.pitch = THREE.MathUtils.damp(this.currentCamera.pitch, this.targetCamera.pitch, 9, dt);
        this.currentCamera.zoom = THREE.MathUtils.damp(this.currentCamera.zoom, this.targetCamera.zoom, 9, dt);
        this.currentCamera.focusX = THREE.MathUtils.damp(this.currentCamera.focusX, this.targetCamera.focusX, 9, dt);
        this.currentCamera.focusY = THREE.MathUtils.damp(this.currentCamera.focusY, this.targetCamera.focusY, 9, dt);
        this.currentCamera.focusZ = THREE.MathUtils.damp(this.currentCamera.focusZ, this.targetCamera.focusZ, 9, dt);

        const lh = this.latestState.leftHand;
        const rh = this.latestState.rightHand;
        this.smoothLeftHand.x = THREE.MathUtils.damp(this.smoothLeftHand.x, lh.position.x, 16, dt);
        this.smoothLeftHand.y = THREE.MathUtils.damp(this.smoothLeftHand.y, lh.position.y, 16, dt);
        this.smoothLeftHand.z = THREE.MathUtils.damp(this.smoothLeftHand.z, lh.position.z, 16, dt);

        this.smoothRightHand.x = THREE.MathUtils.damp(this.smoothRightHand.x, rh.position.x, 16, dt);
        this.smoothRightHand.y = THREE.MathUtils.damp(this.smoothRightHand.y, rh.position.y, 16, dt);
        this.smoothRightHand.z = THREE.MathUtils.damp(this.smoothRightHand.z, rh.position.z, 16, dt);
      }

      // Position Hands & Solve Articulated Arms
      const chopBounce =
        this.latestState?.rightHand.actionState === 'chopping' ? Math.abs(Math.sin(elapsed * 28)) * 0.14 : 0;
      const waveLeft =
        this.latestState?.leftHand.actionState === 'waving' ? Math.sin(elapsed * 22) * 0.14 : 0;

      this.chef.leftHandGroup.position.set(
        this.smoothLeftHand.x,
        this.smoothLeftHand.y + waveLeft,
        this.smoothLeftHand.z
      );
      this.chef.rightHandGroup.position.set(
        this.smoothRightHand.x,
        this.smoothRightHand.y + chopBounce,
        this.smoothRightHand.z
      );
      this.chef.rightKnife.visible = this.latestState?.rightHand.actionState === 'chopping';

      this.chef.leftRing.position.set(this.smoothLeftHand.x, 0.965, this.smoothLeftHand.z);
      this.chef.rightRing.position.set(this.smoothRightHand.x, 0.965, this.smoothRightHand.z);

      // Lean torso gently toward center of both hands
      const avgX = (this.smoothLeftHand.x + this.smoothRightHand.x) * 0.5;
      const avgZ = (this.smoothLeftHand.z + this.smoothRightHand.z) * 0.5;
      this.chef.torsoGroup.rotation.y = THREE.MathUtils.damp(
        this.chef.torsoGroup.rotation.y,
        Math.atan2(-avgX, -avgZ) * 0.45,
        8,
        dt
      );
      this.chef.headGroup.rotation.y = this.chef.torsoGroup.rotation.y * 0.5;
      this.chef.headGroup.position.y = 0.94 + Math.sin(elapsed * 3.2) * 0.015;

      // Update world shoulders roughly based on torso rotation
      _vA.copy(this.chef.leftShoulder).applyAxisAngle(_vUp, this.chef.torsoGroup.rotation.y);
      this.solveArmLimb(_vA, this.chef.leftHandGroup.position, this.chef.leftUpperArm, this.chef.leftForearm, -1);

      _vB.copy(this.chef.rightShoulder).applyAxisAngle(_vUp, this.chef.torsoGroup.rotation.y);
      this.solveArmLimb(_vB, this.chef.rightHandGroup.position, this.chef.rightUpperArm, this.chef.rightForearm, 1);

      // Spin blender blades if active
      const blenderActive = this.latestState?.items.some((i) => i.stationId === 'blender' && i.state === 'cooking');
      if (blenderActive) {
        this.env.blenderBlades.rotation.y += dt * 22;
      }

      // Ping marker bounce
      if (this.latestState?.ping) {
        this.env.pingMarker.visible = true;
        this.env.pingMarker.position.set(
          this.latestState.ping.x,
          1.0 + Math.abs(Math.sin(elapsed * 6)) * 0.16,
          this.latestState.ping.z
        );
        this.env.pingMarker.rotation.y += dt * 2.5;
      } else {
        this.env.pingMarker.visible = false;
      }

      // Animate customers & spawn occasional smoke/steam particles
      if (this.latestState) {
        for (const c of this.latestState.customers) {
          const m = this.customerMeshes.get(c.id);
          if (!m) continue;
          if (c.status === 'happy') {
            m.position.y = Math.abs(Math.sin(elapsed * 12)) * 0.25;
          } else if (c.patience < 0.35) {
            m.rotation.z = Math.sin(elapsed * 18) * 0.08;
          } else {
            m.position.y = 0;
            m.rotation.z = 0;
          }
        }

        // Cooking steam / smoke bursts
        if (Math.random() < dt * 6) {
          for (const item of this.latestState.items) {
            if (!item.heldBy && (item.state === 'cooking' || (item.state === 'cooked' && item.burnProgress > 0.35))) {
              const col = item.burnProgress > 0.35 ? 0x334155 : 0xf8fafc;
              this.spawnBurst(item.position.x, item.position.y + 0.1, item.position.z, col, 1);
            }
          }
        }
      }

      // Update pooled particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.scene.remove(p.mesh);
          this.particles.splice(i, 1);
          continue;
        }
        p.mesh.position.addScaledVector(p.vel, dt);
        const s = 1 - p.life / p.maxLife;
        p.mesh.scale.setScalar(Math.max(0.1, s));
      }

      // Orbit Camera Placement
      const horiz = Math.cos(this.currentCamera.pitch) * this.currentCamera.zoom;
      const vert = Math.sin(this.currentCamera.pitch) * this.currentCamera.zoom;
      this.camera.position.set(
        this.currentCamera.focusX + Math.sin(this.currentCamera.yaw) * horiz,
        this.currentCamera.focusY + vert,
        this.currentCamera.focusZ + Math.cos(this.currentCamera.yaw) * horiz
      );
      this.camera.lookAt(
        this.currentCamera.focusX,
        this.currentCamera.focusY,
        this.currentCamera.focusZ
      );

      this.renderer.render(this.scene, this.camera);

      // Update projected screen-space bubbles for HUD every 2nd frame
      this.hudProjectionTick++;
      if (!this.showcaseMode && this.latestState && this.onHudProjection && this.hudProjectionTick % 2 === 0) {
        this.emitHudProjections();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private emitHudProjections(): void {
    if (!this.latestState || !this.onHudProjection) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const tableXs = [-1.6, 0.0, 1.6];

    const bubbles: ProjectedBubble[] = this.latestState.customers
      .filter((c) => c.status === 'seated' || c.status === 'happy')
      .map((c) => {
        _proj.set(tableXs[c.seatIndex % 3], 1.72, 3.65).project(this.camera);
        return {
          id: c.id,
          x: ((_proj.x + 1) / 2) * w,
          y: (-(_proj.y - 1) / 2) * h,
          visible: _proj.z < 1,
          customer: c,
        };
      });

    const stationBars: ProjectedStationBar[] = this.latestState.items
      .filter(
        (i) =>
          !i.heldBy &&
          ((i.stationId === 'cutting_board' && i.chopProgress > 0 && i.chopProgress < 1) ||
            ((i.stationId === 'stove_pan' ||
              i.stationId === 'fryer' ||
              i.stationId === 'oven' ||
              i.stationId === 'blender') &&
              (i.state === 'cooking' || i.state === 'cooked' || i.state === 'burnt')))
      )
      .map((i) => {
        _proj.set(i.position.x, i.position.y + 0.35, i.position.z).project(this.camera);
        return {
          id: i.id,
          x: ((_proj.x + 1) / 2) * w,
          y: (-(_proj.y - 1) / 2) * h,
          visible: _proj.z < 1,
          label: i.stationId === 'cutting_board' ? 'Chopping' : i.state === 'burnt' ? 'BURNT!' : i.state === 'cooked' ? 'READY!' : 'Cooking',
          progress: i.stationId === 'cutting_board' ? i.chopProgress : i.cookProgress,
          burnProgress: i.burnProgress,
          state: i.state,
        };
      });

    let ping: ProjectedPing | null = null;
    if (this.latestState.ping) {
      _proj
        .set(this.latestState.ping.x, 1.55, this.latestState.ping.z)
        .project(this.camera);
      ping = {
        x: ((_proj.x + 1) / 2) * w,
        y: (-(_proj.y - 1) / 2) * h,
        visible: _proj.z < 1,
        label: this.latestState.ping.label,
      };
    }

    // Show nearest ingredient bin label for the player's controlled hand!
    let nearestHint: ProjectedIngredientHint | null = null;
    if (this.localRole === 'left_hand' || this.localRole === 'right_hand') {
      const hand =
        this.localRole === 'left_hand'
          ? this.latestState.leftHand
          : this.latestState.rightHand;
      let bestDist = 0.45;
      for (const spec of Object.values(INGREDIENTS)) {
        const dx = hand.position.x - spec.binPosition.x;
        const dz = hand.position.z - spec.binPosition.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < bestDist) {
          bestDist = dist;
          _proj.set(spec.binPosition.x, 1.32, spec.binPosition.z).project(this.camera);
          nearestHint = {
            id: spec.id,
            name: spec.name,
            x: ((_proj.x + 1) / 2) * w,
            y: (-(_proj.y - 1) / 2) * h,
            visible: _proj.z < 1,
          };
        }
      }
    }

    this.onHudProjection({ bubbles, stationBars, ping, nearestHint });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupEvents();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
