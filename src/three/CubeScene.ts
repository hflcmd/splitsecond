import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FACES, parseMove, type Turn } from "../lib/cube";

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const HOME = new THREE.Quaternion()
  .setFromAxisAngle(AXES[0], 0.48)
  .multiply(new THREE.Quaternion().setFromAxisAngle(AXES[1], -0.65));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

interface Anim {
  turn: Turn;
  pivot: THREE.Group;
  start: number;
  duration: number;
  done?: () => void;
}

function roundedSquare(size: number, r: number) {
  const h = size / 2;
  const s = new THREE.Shape();
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

export class CubeScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private cube = new THREE.Group();
  private cubies: THREE.Mesh[] = [];
  private disposables: { dispose(): void }[] = [];
  private n = 3;
  private anim: Anim | null = null;
  private frame = 0;
  private spin = new THREE.Vector2();
  private homing = false;
  private distance = 11;
  private zoom = 1;
  private drag: null | { x: number; y: number; hit?: { normal: THREE.Vector3; point: THREE.Vector3; cubie: THREE.Mesh } } = null;
  private resizeObserver: ResizeObserver;
  paused = false;
  /** called after the user turns a layer by dragging */
  onUserTurn?: () => void;

  constructor(private host: HTMLElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className = "block h-full w-full touch-none cursor-grab active:cursor-grabbing";
    host.appendChild(r.domElement);

    const pmrem = new THREE.PMREMGenerator(r);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    room.dispose();
    pmrem.dispose();

    const key = new THREE.DirectionalLight("#fff8f0", 1.4);
    key.position.set(2, 5, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 5;
    key.shadow.bias = -0.0005;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    const rim = new THREE.DirectionalLight("#7aa8ff", 2);
    rim.position.set(-6, 2, -5);
    this.scene.add(key, rim);

    // soft studio contact shadow
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,.75)");
    grad.addColorStop(0.55, "rgba(0,0,0,.35)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.55;
    this.scene.add(floor, this.cube);
    this.cube.quaternion.copy(HOME);

    const el = r.domElement;
    el.addEventListener("pointerdown", this.pointerDown);
    el.addEventListener("pointermove", this.pointerMove);
    el.addEventListener("pointerup", this.pointerUp);
    el.addEventListener("pointercancel", this.pointerUp);
    el.addEventListener("wheel", this.wheel, { passive: false });
    el.addEventListener("dblclick", this.resetView);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
  }

  /** Rebuild a solved cube and apply moves instantly. */
  setState(n: number, moves: string[]) {
    this.finishAnim(false);
    if (n !== this.n || !this.cubies.length) this.build(n);
    const step = 3 / n;
    const e = n - 1;
    for (const m of this.cubies) {
      const h = m.userData.home as THREE.Vector3;
      m.userData.pos = h.clone();
      m.position.copy(h).multiplyScalar(step / 2);
      m.quaternion.identity();
    }
    for (const move of moves) {
      const t = parseMove(move, e + 1);
      if (t) this.bake(t);
    }
    this.invalidate();
  }

  /** Animate one move on top of the current state. */
  animate(turn: Turn, duration: number, done?: () => void) {
    this.finishAnim(true);
    const pivot = new THREE.Group();
    this.cube.add(pivot);
    for (const m of this.inLayer(turn)) pivot.add(m);
    this.anim = { turn, pivot, start: performance.now(), duration, done };
    this.invalidate();
  }

  private inLayer(t: Turn) {
    return this.cubies.filter((m) => {
      const v = (m.userData.pos as THREE.Vector3).getComponent(t.axis);
      return v >= t.min && v <= t.max;
    });
  }

  private bake(t: Turn) {
    const q = new THREE.Quaternion().setFromAxisAngle(AXES[t.axis], (t.q * Math.PI) / 2);
    for (const m of this.inLayer(t)) {
      const p = (m.userData.pos as THREE.Vector3).applyQuaternion(q).round();
      m.position.copy(p).multiplyScalar(1.5 / this.n);
      m.quaternion.premultiply(q).normalize();
    }
  }

  private finishAnim(apply: boolean) {
    const a = this.anim;
    if (!a) return;
    this.anim = null;
    for (const m of [...a.pivot.children]) this.cube.add(m);
    this.cube.remove(a.pivot);
    if (apply) this.bake(a.turn);
  }

  private build(n: number) {
    this.n = n;
    this.cube.clear();
    this.cubies = [];
    this.disposables.forEach((d) => d.dispose());
    const size = 3 / n;
    const body = new RoundedBoxGeometry(size * 0.985, size * 0.985, size * 0.985, 3, size * 0.09);
    const plastic = new THREE.MeshPhysicalMaterial({ color: "#0b0c0f", roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const sticker = new THREE.ExtrudeGeometry(roundedSquare(size * 0.82, size * 0.13), {
      depth: size * 0.008,
      bevelEnabled: true,
      bevelSize: size * 0.018,
      bevelThickness: size * 0.012,
      bevelSegments: 3,
      curveSegments: 6,
    });
    const mats = Object.values(FACES).map(
      (f) => new THREE.MeshPhysicalMaterial({ color: f.color, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.14, specularIntensity: 0.35 }),
    );
    this.disposables = [body, plastic, sticker, ...mats];
    const e = n - 1;
    const z = new THREE.Vector3(0, 0, 1);
    for (let x = -e; x <= e; x += 2)
      for (let y = -e; y <= e; y += 2)
        for (let w = -e; w <= e; w += 2) {
          if (Math.max(Math.abs(x), Math.abs(y), Math.abs(w)) !== e) continue;
          const cubie = new THREE.Mesh(body, plastic);
          cubie.castShadow = cubie.receiveShadow = true;
          const home = new THREE.Vector3(x, y, w);
          cubie.userData.home = home;
          Object.values(FACES).forEach((f, i) => {
            if (home.getComponent(f.axis) !== f.sign * e) return;
            const s = new THREE.Mesh(sticker, mats[i]);
            const normal = AXES[f.axis].clone().multiplyScalar(f.sign);
            s.position.copy(normal).multiplyScalar(size * 0.488);
            s.quaternion.setFromUnitVectors(z, normal);
            s.receiveShadow = true;
            cubie.add(s);
          });
          this.cube.add(cubie);
          this.cubies.push(cubie);
        }
  }

  resetView = () => {
    this.homing = true;
    this.zoom = 1;
    this.spin.set(0, 0);
    this.resize();
  };

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.distance = 11.2 / Math.min(1, w / h);
    this.camera.position.set(0, 0, this.distance * this.zoom);
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private rotateView(dx: number, dy: number) {
    const q = new THREE.Quaternion().setFromAxisAngle(AXES[1], dx * 0.009);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(AXES[0], dy * 0.009));
    this.cube.quaternion.premultiply(q);
  }

  private pointerDown = (e: PointerEvent) => {
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.spin.set(0, 0);
    this.homing = false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    this.scene.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const first = this.anim ? undefined : ray.intersectObjects(this.cubies, true)[0];
    let hit;
    if (first) {
      const point = this.cube.worldToLocal(first.point.clone());
      const a = [Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)];
      const axis = a.indexOf(Math.max(...a));
      const normal = AXES[axis].clone().multiplyScalar(Math.sign(point.getComponent(axis)));
      const obj = first.object as THREE.Mesh;
      const cubie = (this.cubies.includes(obj) ? obj : obj.parent) as THREE.Mesh;
      hit = { normal, point, cubie };
    }
    this.drag = { x: e.clientX, y: e.clientY, hit };
  };

  private pointerMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.hit) {
      if (Math.hypot(dx, dy) < 12) return;
      this.turnFromDrag(d.hit, dx, dy);
      this.drag = null;
      return;
    }
    this.rotateView(dx, dy);
    this.spin.set(dx, dy);
    d.x = e.clientX;
    d.y = e.clientY;
    this.invalidate();
  };

  private pointerUp = () => {
    this.drag = null;
    this.invalidate();
  };

  private turnFromDrag(hit: { normal: THREE.Vector3; point: THREE.Vector3; cubie: THREE.Mesh }, dx: number, dy: number) {
    const project = (v: THREE.Vector3) => {
      const p = this.cube.localToWorld(v.clone()).project(this.camera);
      return new THREE.Vector2(p.x * this.host.clientWidth, -p.y * this.host.clientHeight);
    };
    const drag = new THREE.Vector2(dx, dy).normalize();
    let best = { score: 0, axis: 0 as 0 | 1 | 2 };
    for (const axis of [0, 1, 2] as const) {
      if (hit.normal.getComponent(axis) !== 0) continue;
      const tangent = AXES[axis].clone().cross(hit.point).normalize().multiplyScalar(0.3);
      const dir = project(hit.point.clone().add(tangent)).sub(project(hit.point)).normalize();
      const score = dir.dot(drag);
      if (Math.abs(score) > Math.abs(best.score)) best = { score, axis };
    }
    const layer = (hit.cubie.userData.pos as THREE.Vector3).getComponent(best.axis);
    this.animate({ axis: best.axis, min: layer, max: layer, q: Math.sign(best.score) }, 160);
    this.onUserTurn?.();
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + Math.sign(e.deltaY) * 0.06), 0.7, 1.5);
    this.camera.position.z = this.distance * this.zoom;
    this.invalidate();
  };

  /** Render on demand: nothing runs while the cube is at rest. */
  invalidate() {
    if (!this.frame && !this.paused) this.frame = requestAnimationFrame(this.render);
  }

  private render = () => {
    this.frame = 0;
    if (this.paused) return;
    let again = false;
    const a = this.anim;
    if (a) {
      const k = Math.min(1, (performance.now() - a.start) / a.duration);
      a.pivot.quaternion.setFromAxisAngle(AXES[a.turn.axis], (a.turn.q * Math.PI * ease(k)) / 2);
      if (k === 1) {
        this.finishAnim(true);
        a.done?.();
      } else again = true;
    }
    if (!this.drag && this.spin.lengthSq() > 0.05) {
      this.rotateView(this.spin.x, this.spin.y);
      this.spin.multiplyScalar(0.92);
      again = true;
    }
    if (this.homing) {
      this.cube.quaternion.slerp(HOME, 0.15);
      if (this.cube.quaternion.angleTo(HOME) < 0.002) this.homing = false;
      else again = true;
    }
    this.renderer.render(this.scene, this.camera);
    if (again) this.invalidate();
  };

  dispose() {
    this.paused = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.disposables.forEach((d) => d.dispose());
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
