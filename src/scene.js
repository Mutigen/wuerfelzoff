// 3D-Darstellung: Brett, Figuren, Wuerfel, Animationen. Nutzt three.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const ease = {
  lin: (t) => t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
};

class Tweens {
  constructor() { this.list = []; }
  add(dur, fn, e = ease.lin) {
    return new Promise((resolve) => {
      if (dur <= 0) { fn(1); resolve(); return; }
      this.list.push({ t: 0, dur, fn, e, resolve });
    });
  }
  update(dt) {
    const l = this.list;
    for (let k = l.length - 1; k >= 0; k--) {
      const w = l[k];
      w.t += dt;
      const u = Math.min(1, w.t / w.dur);
      w.fn(w.e(u), u);
      if (u >= 1) { l.splice(k, 1); w.resolve(); }
    }
  }
  get busy() { return this.list.length > 0; }
}

function hex(c) { return '#' + new THREE.Color(c).getHexString(); }
function mix(c1, c2, t) { return '#' + new THREE.Color(c1).lerp(new THREE.Color(c2), t).getHexString(); }

function star(ctx, x, y, r, n = 5) {
  ctx.beginPath();
  for (let k = 0; k < n * 2; k++) {
    const rr = k % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (k * Math.PI) / n;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const TEXT_FONT = 'ui-rounded,"SF Pro Rounded","Avenir Next","Helvetica Neue",Arial,sans-serif';

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.tweens = new Tweens();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.autoClear = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
    this.diceScene = new THREE.Scene();
    this.diceCam = new THREE.PerspectiveCamera(28, 1, 0.5, 100);
    this.diceCam.position.set(0, 12, 6.5);
    this.diceCam.lookAt(0, 0, 0);

    const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x1a1830, 1.25);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff2dc, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    const fill = new THREE.DirectionalLight(0x7fa8ff, 0.7);
    fill.position.set(-8, 10, -6);
    this.scene.add(fill);

    this.diceScene.add(new THREE.HemisphereLight(0xffffff, 0x554466, 1.5));
    const dl = new THREE.DirectionalLight(0xffffff, 2.2);
    dl.position.set(3, 10, 5);
    this.diceScene.add(dl);

    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);
    this.pieces = [];
    this.markers = [];
    this.bursts = [];
    this.insets = { top: 0, bottom: 0, left: 0, right: 0 };
    this.view = { x: 0, y: 0, w: 1, h: 1 };
    this.cam = { az: 0, el: 1.02, dist: 40, mode: 'tilt' };
    this.camTarget = { az: 0, el: 1.02 };
    this.time = 0;
    this.picker = null;
    this.speed = 1;
    this.onStep = null;

    this._buildDie();
    this._last = performance.now();
    this._raf = this._raf.bind(this);
    this.running = true;
    requestAnimationFrame(this._raf);
    canvas.addEventListener('pointerdown', (e) => this._pointer(e));
  }

  // ---------- Aufbau ----------
  build({ layout, game, players }) {
    this.L = layout;
    this.game = game;
    this.players = players;
    this.clearMoves();
    const g = this.boardGroup;
    while (g.children.length) {
      const c = g.children.pop();
      c.traverse?.((o) => { o.geometry?.dispose?.(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose?.(); m.dispose?.(); }); });
    }
    this.pieces = [];
    const R = layout.radius + 0.75;
    this.R = R;

    const tex = new THREE.CanvasTexture(this._drawBoard(R));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const top = new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.02 }));
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    g.add(top);

    const rim = new THREE.Mesh(
      new THREE.LatheGeometry([
        new THREE.Vector2(R, 0), new THREE.Vector2(R + 0.22, -0.06), new THREE.Vector2(R + 0.34, -0.22),
        new THREE.Vector2(R + 0.34, -0.6), new THREE.Vector2(R + 0.2, -0.78), new THREE.Vector2(0, -0.78),
      ], 96),
      new THREE.MeshPhysicalMaterial({ color: 0x231b3d, roughness: 0.35, metalness: 0.3, clearcoat: 0.6 }),
    );
    rim.castShadow = true; rim.receiveShadow = true;
    g.add(rim);
    const band = new THREE.Mesh(new THREE.TorusGeometry(R + 0.12, 0.07, 12, 120), new THREE.MeshStandardMaterial({ color: 0xffc857, roughness: 0.25, metalness: 0.85 }));
    band.rotation.x = Math.PI / 2; band.position.y = -0.01;
    g.add(band);

    const ground = new THREE.Mesh(new THREE.CircleGeometry(R * 2.2, 48), new THREE.ShadowMaterial({ opacity: 0.38 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.8; ground.receiveShadow = true;
    g.add(ground);

    // Ring um den Startbereich der Person am Zug
    this.activeRing = new THREE.Mesh(
      new THREE.RingGeometry(layout.baseR - 0.03, layout.baseR + 0.12, 72),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.activeRing.rotation.x = -Math.PI / 2; this.activeRing.position.y = 0.012; this.activeRing.visible = false;
    g.add(this.activeRing);

    // Figuren
    const profile = [
      [0, 0], [0.36, 0], [0.385, 0.035], [0.37, 0.09], [0.29, 0.17], [0.215, 0.27], [0.2, 0.36],
      [0.235, 0.43], [0.3, 0.49], [0.315, 0.55], [0.3, 0.6], [0.27, 0.625], [0, 0.625],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    this.pieceGeo = new THREE.LatheGeometry(profile, 40);
    this.capGeo = new THREE.CircleGeometry(0.262, 40);
    players.forEach((pl, p) => {
      const mat = new THREE.MeshPhysicalMaterial({ color: pl.color, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25 });
      const capTex = new THREE.CanvasTexture(this._drawCap(pl));
      capTex.colorSpace = THREE.SRGBColorSpace;
      capTex.anisotropy = 4;
      const capMat = new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.5 });
      const seat = game.s.seats[p];
      const arr = [];
      for (let i = 0; i < game.rules.pieces; i++) {
        const grp = new THREE.Group();
        const body = new THREE.Mesh(this.pieceGeo, mat);
        body.castShadow = true; body.receiveShadow = true;
        const cap = new THREE.Mesh(this.capGeo, capMat);
        cap.rotation.x = -Math.PI / 2; cap.position.y = 0.628;
        cap.rotation.z = layout.baseAngle[seat];
        grp.add(body, cap);
        g.add(grp);
        arr.push({ grp, p, i, scale: 1 });
      }
      this.pieces.push(arr);
    });

    this.sun.position.set(R * 0.5, R * 1.5, R * 0.55);
    const sc = this.sun.shadow.camera;
    sc.left = -R * 1.25; sc.right = R * 1.25; sc.top = R * 1.25; sc.bottom = -R * 1.25; sc.near = 1; sc.far = R * 4;
    sc.updateProjectionMatrix();
    this.arrange(game, true);
    this.cam.az = this.camTarget.az = 0;
    this._fit();
  }

  _drawCap(pl) {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(70, 60, 10, 80, 80, 80);
    gr.addColorStop(0, mix(pl.color, '#ffffff', 0.75));
    gr.addColorStop(1, mix(pl.color, '#ffffff', 0.35));
    x.fillStyle = gr; x.fillRect(0, 0, 160, 160);
    x.font = `104px ${EMOJI_FONT}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(pl.avatar, 80, 88);
    return c;
  }

  _drawBoard(R) {
    const L = this.L, game = this.game, players = this.players;
    const S = 2048, k = S / (2 * R), cx = S / 2, cy = S / 2;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d');
    const X = (v) => cx + v * k, Y = (v) => cy + v * k;
    const seatPlayer = new Map();
    game.s.seats.forEach((seat, p) => seatPlayer.set(seat, p));
    const colorOf = (arm) => (seatPlayer.has(arm) ? players[seatPlayer.get(arm)].color : null);

    // Grund
    const bg = x.createRadialGradient(cx, cy, S * 0.05, cx, cy, S * 0.52);
    bg.addColorStop(0, '#2d2a55'); bg.addColorStop(0.6, '#1f1c40'); bg.addColorStop(1, '#141230');
    x.fillStyle = bg; x.fillRect(0, 0, S, S);
    // feine Sterne
    let sd = 7;
    const rr = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let n = 0; n < 420; n++) {
      x.fillStyle = `rgba(255,255,255,${0.04 + rr() * 0.16})`;
      x.beginPath(); x.arc(rr() * S, rr() * S, 0.6 + rr() * 2.2, 0, TAU); x.fill();
    }
    x.strokeStyle = 'rgba(255,255,255,0.10)'; x.lineWidth = 3;
    x.beginPath(); x.arc(cx, cy, (R - 0.18) * k, 0, TAU); x.stroke();

    const armPt = (a, dist, side) => {
      const ux = Math.sin(a), uz = Math.cos(a), wx = Math.sin(a + Math.PI / 2), wz = Math.cos(a + Math.PI / 2);
      return [X(ux * dist + wx * side), Y(uz * dist + wz * side)];
    };
    // Arme
    for (let arm = 0; arm < L.arms; arm++) {
      const a = L.armAngle[arm];
      const col = colorOf(arm);
      const pts = [armPt(a, L.apothem - 0.02, -1.5), armPt(a, L.tipR + 0.08, -1.5), armPt(a, L.tipR + 0.08, 1.5), armPt(a, L.apothem - 0.02, 1.5)];
      x.beginPath(); pts.forEach(([px, py], n) => (n ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath();
      x.fillStyle = col ? mix(col, '#1c1a3c', 0.86) : '#24224a';
      x.lineJoin = 'round'; x.lineWidth = 0.3 * k; x.strokeStyle = x.fillStyle;
      x.stroke(); x.fill();
    }
    // Mitte
    const vr = L.apothem / Math.cos(Math.PI / L.arms);
    for (let arm = 0; arm < L.arms; arm++) {
      const a = L.armAngle[arm], h = Math.PI / L.arms;
      const col = colorOf(arm);
      x.beginPath(); x.moveTo(cx, cy);
      x.lineTo(X(Math.sin(a - h) * vr), Y(Math.cos(a - h) * vr));
      x.lineTo(X(Math.sin(a + h) * vr), Y(Math.cos(a + h) * vr));
      x.closePath();
      if (L.hasGoal) x.fillStyle = col ? mix(col, '#ffffff', 0.12) : '#3a3866';
      else x.fillStyle = col ? mix(col, '#1c1a3c', 0.55) : '#2c2a55';
      x.fill();
      x.strokeStyle = 'rgba(20,18,48,0.9)'; x.lineWidth = 0.06 * k; x.stroke();
    }
    x.fillStyle = '#141230';
    x.beginPath(); x.arc(cx, cy, Math.min(0.5, L.apothem * 0.22) * k, 0, TAU); x.fill();
    x.fillStyle = '#ffc857'; star(x, cx, cy, Math.min(0.36, L.apothem * 0.16) * k); x.fill();

    const cell = (pt, fill, ring, r = 0.43) => {
      x.beginPath(); x.arc(X(pt.x), Y(pt.z), r * k, 0, TAU);
      x.fillStyle = fill; x.fill();
      x.lineWidth = 0.05 * k; x.strokeStyle = ring; x.stroke();
    };
    // Laufbahn
    const exitOf = new Map();
    game.exitIdx.forEach((gidx, p) => exitOf.set(gidx, p));
    const A = L.armLen, off = game.rules.exitOffset;
    for (let i = 0; i < L.T; i++) {
      const pt = L.track[i];
      const isExit = (i - (pt.arm * L.seg + A + 1 + off) + L.T) % L.T === 0 && i >= pt.arm * L.seg && i < (pt.arm + 1) * L.seg;
      const p = exitOf.get(i);
      const safe = game.isSafe(i);
      if (p != null) cell(pt, players[p].color, '#ffffff');
      else if (safe) cell(pt, '#b9c4e8', '#8fa0d6');
      else cell(pt, '#f4f1e8', '#cfc9b6');
      if (p != null) {
        const nx = L.track[(i + 1) % L.T];
        const ang = Math.atan2(nx.z - pt.z, nx.x - pt.x);
        x.save(); x.translate(X(pt.x), Y(pt.z)); x.rotate(ang);
        x.fillStyle = 'rgba(255,255,255,0.95)';
        x.beginPath(); x.moveTo(0.2 * k, 0); x.lineTo(-0.12 * k, -0.17 * k); x.lineTo(-0.12 * k, 0.17 * k); x.closePath(); x.fill();
        x.restore();
      } else if (safe) {
        x.fillStyle = '#5b6bb0'; star(x, X(pt.x), Y(pt.z), 0.24 * k); x.fill();
      } else if (isExit) {
        x.fillStyle = '#d9d3c0'; x.beginPath(); x.arc(X(pt.x), Y(pt.z), 0.12 * k, 0, TAU); x.fill();
      }
    }
    // Zielgassen
    for (let arm = 0; arm < L.arms; arm++) {
      const col = colorOf(arm);
      L.corridor[arm].forEach((pt, j) => {
        if (col) cell(pt, mix(col, '#ffffff', 0.25 + 0.08 * j), mix(col, '#000000', 0.25));
        else cell(pt, '#2b2952', '#3a3868', 0.36);
      });
    }
    // Startbereiche mit Namen
    game.s.seats.forEach((seat, p) => {
      const pl = players[p];
      const bc = L.baseCenter[seat];
      const gx = X(bc.x), gy = Y(bc.z), br = L.baseR * k;
      const gr = x.createRadialGradient(gx, gy, br * 0.1, gx, gy, br);
      gr.addColorStop(0, mix(pl.color, '#ffffff', 0.18)); gr.addColorStop(1, mix(pl.color, '#000000', 0.18));
      x.beginPath(); x.arc(gx, gy, br, 0, TAU); x.fillStyle = gr; x.fill();
      x.lineWidth = 0.09 * k; x.strokeStyle = 'rgba(255,255,255,0.85)'; x.stroke();
      for (let i = 0; i < game.rules.pieces; i++) {
        const sl = L.base[seat][i];
        x.beginPath(); x.arc(X(sl.x), Y(sl.z), Math.min(0.42, L.baseR * 0.27) * k, 0, TAU);
        x.fillStyle = 'rgba(255,255,255,0.88)'; x.fill();
        x.lineWidth = 0.04 * k; x.strokeStyle = mix(pl.color, '#000000', 0.3); x.stroke();
      }
      // Name im Bogen am aeusseren Rand, von aussen lesbar
      const name = pl.name.length > 14 ? pl.name.slice(0, 13) + '…' : pl.name;
      const fs = Math.min(0.5, L.baseR * 0.3) * k;
      x.font = `700 ${fs}px ${TEXT_FONT}`;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      const rad = br + fs * 0.9;
      const chars = [...name];
      const widths = chars.map((ch) => x.measureText(ch).width + fs * 0.04);
      const total = widths.reduce((a, b) => a + b, 0);
      // Richtung nach aussen im Canvas: (sin a, cos a)
      const out = Math.atan2(Math.cos(L.baseAngle[seat]), Math.sin(L.baseAngle[seat]));
      let acc = -total / 2;
      x.fillStyle = '#ffffff';
      chars.forEach((ch, n) => {
        const mid = acc + widths[n] / 2; acc += widths[n];
        const th = out - mid / rad; // von aussen gesehen laeuft die Schrift nach rechts
        x.save();
        x.translate(gx + Math.cos(th) * rad, gy + Math.sin(th) * rad);
        x.rotate(th - Math.PI / 2);
        x.fillText(ch, 0, 0);
        x.restore();
      });
    });
    return c;
  }

  // ---------- Positionen ----------
  spot(p, pos, i, slot = 0) {
    const g = this.game, L = this.L, seat = g.s.seats[p];
    if (pos === -1) return L.base[seat][i];
    if (pos < g.P) return L.track[g.globalIdx(p, pos)];
    if (pos < g.P + g.H) return L.corridor[seat][pos - g.P];
    return L.goal[seat][slot % 4];
  }

  _targets(game) {
    const L = this.L;
    const groups = new Map();
    const out = [];
    game.s.pieces.forEach((arr, p) => arr.forEach((pc, i) => {
      let key;
      if (pc.pos === -1) key = `b${p}_${i}`;
      else if (pc.pos < game.P) key = `t${game.globalIdx(p, pc.pos)}`;
      else key = `h${p}_${pc.pos}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ p, i, pos: pc.pos, stamp: pc.stamp });
    }));
    for (const [, list] of groups) {
      list.sort((a, b) => a.stamp - b.stamp);
      list.forEach((it, n) => {
        const seat = game.s.seats[it.p];
        let { x, z } = this.spot(it.p, it.pos, it.i, n);
        let scale = 1;
        if (game.rules.hasGoal && it.pos === game.G) scale = Math.min(0.66, L.apothem * 0.36);
        else if (it.pos === -1) scale = Math.min(1, (L.baseR * 0.4) / 0.42);
        else if (list.length > 1) {
          scale = 0.74;
          let a;
          if (it.pos < game.P) a = L.armAngle[L.track[game.globalIdx(it.p, it.pos)].arm];
          else a = L.armAngle[seat];
          const d = (n === 0 ? -0.27 : 0.27);
          x += Math.sin(a) * d; z += Math.cos(a) * d;
        }
        out.push({ p: it.p, i: it.i, x, z, scale });
      });
    }
    return out;
  }

  arrange(game, instant = false) {
    this.game = game;
    const jobs = [];
    for (const t of this._targets(game)) {
      const pc = this.pieces[t.p][t.i];
      const g = pc.grp;
      if (instant) {
        g.position.set(t.x, 0, t.z); g.scale.setScalar(t.scale); pc.scale = t.scale;
        continue;
      }
      const x0 = g.position.x, z0 = g.position.z, s0 = g.scale.x;
      if (Math.abs(x0 - t.x) + Math.abs(z0 - t.z) + Math.abs(s0 - t.scale) < 0.002) continue;
      pc.scale = t.scale;
      jobs.push(this.tweens.add(0.22 / this.speed, (e) => {
        g.position.x = x0 + (t.x - x0) * e; g.position.z = z0 + (t.z - z0) * e; g.position.y = 0;
        g.scale.setScalar(s0 + (t.scale - s0) * e);
      }, ease.out));
    }
    return Promise.all(jobs);
  }

  // ---------- Animationen ----------
  async animateMove(ev) {
    const pc = this.pieces[ev.p][ev.i];
    const g = pc.grp;
    const n = ev.path.length;
    const dur = (n > 8 ? 0.085 : ev.from === -1 ? 0.42 : 0.19) / this.speed;
    const goalSlot = this.game.doneCount(ev.p) - 1;
    for (let k = 0; k < n; k++) {
      const pos = ev.path[k];
      const to = this.spot(ev.p, pos, ev.i, Math.max(0, goalSlot));
      const x0 = g.position.x, z0 = g.position.z, s0 = g.scale.x;
      const s1 = this.game.rules.hasGoal && pos === this.game.G ? Math.min(0.66, this.L.apothem * 0.36) : 1;
      const h = ev.from === -1 ? 1.6 : n > 8 ? 0.45 : 0.6;
      this.onStep?.(k, n, ev);
      await this.tweens.add(dur, (e, u) => {
        g.position.x = x0 + (to.x - x0) * e; g.position.z = z0 + (to.z - z0) * e;
        g.position.y = Math.sin(Math.PI * u) * h;
        g.scale.setScalar(s0 + (s1 - s0) * e);
        g.rotation.z = Math.sin(Math.PI * u) * 0.12;
      }, ease.lin);
      g.position.y = 0; g.rotation.z = 0;
    }
    // kleiner Aufsetzer
    await this.tweens.add(0.12 / this.speed, (e, u) => { g.scale.y = g.scale.x * (1 - 0.18 * Math.sin(Math.PI * u)); });
    g.scale.y = g.scale.x;
  }

  async flyToBase(p, i, color) {
    const pc = this.pieces[p][i];
    const g = pc.grp;
    const seat = this.game.s.seats[p];
    const to = this.L.base[seat][i];
    const x0 = g.position.x, z0 = g.position.z, s0 = g.scale.x;
    const s1 = Math.min(1, (this.L.baseR * 0.4) / 0.42);
    this.burst(x0, 0.4, z0, color ?? this.players[p].color, 26);
    const d = Math.hypot(to.x - x0, to.z - z0);
    await this.tweens.add((0.45 + d * 0.02) / this.speed, (e, u) => {
      g.position.x = x0 + (to.x - x0) * e; g.position.z = z0 + (to.z - z0) * e;
      g.position.y = Math.sin(Math.PI * u) * (2.2 + d * 0.12);
      g.rotation.x = u * TAU * 2; g.rotation.z = u * TAU;
      g.scale.setScalar(s0 + (s1 - s0) * e);
    }, ease.inOut);
    g.position.y = 0; g.rotation.set(0, 0, 0);
    pc.scale = s1;
  }

  burst(x, y, z, color, count = 30, power = 1, scene = this.scene) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vel = [];
    for (let k = 0; k < count; k++) {
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      const a = Math.random() * TAU, up = 2.5 + Math.random() * 4.5, r = (1 + Math.random() * 3) * power;
      vel.push([Math.cos(a) * r, up * power, Math.sin(a) * r]);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size: 0.2, transparent: true, depthWrite: false, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    this.bursts.push({ pts, vel, life: 0, max: 0.95, scene });
  }

  confetti() {
    const cols = [0xff4d6d, 0xffc857, 0x3ddc97, 0x4dabf7, 0xb197fc, 0xffffff];
    const R = this.R || 10;
    for (let k = 0; k < 16; k++) {
      setTimeout(() => {
        if (!this.running) return;
        const a = Math.random() * TAU, r = Math.random() * R * 0.8;
        this.burst(Math.cos(a) * r, 0.5 + Math.random() * 2, Math.sin(a) * r, cols[k % cols.length], 46, 1.5);
      }, k * 170);
    }
  }

  setActive(p) {
    if (!this.activeRing) return;
    if (p == null) { this.activeRing.visible = false; return; }
    const seat = this.game.s.seats[p];
    const bc = this.L.baseCenter[seat];
    this.activeRing.position.x = bc.x; this.activeRing.position.z = bc.z;
    this.activeRing.visible = true;
    this.activeSeat = seat;
    if (this.cam.mode === 'follow') this._aimAt(this.L.baseAngle[seat]);
  }

  _aimAt(a) {
    // kuerzester Drehweg
    let d = (a - this.cam.az) % TAU;
    if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
    this.camTarget.az = this.cam.az + d;
  }

  setCameraMode(mode) {
    this.cam.mode = mode;
    this.camTarget.el = mode === 'top' ? 1.5606 : 1.02;
    if (mode === 'follow' && this.activeSeat != null) this._aimAt(this.L.baseAngle[this.activeSeat]);
    else this._aimAt(0);
  }

  // ---------- Zugauswahl ----------
  showMoves(moves, color, onPick) {
    this.clearMoves();
    const p = this.game.cur;
    const ringGeo = new THREE.RingGeometry(0.44, 0.58, 40);
    const dotGeo = new THREE.RingGeometry(0.2, 0.36, 32);
    const hitGeo = new THREE.CircleGeometry(0.4, 32); // Schlagen: ausgefuellte Scheibe statt Ring
    this.picker = { moves, onPick, p, items: [] };
    moves.forEach((m, idx) => {
      const pc = this.pieces[p][m.i];
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pc.grp.position.x, 0.02, pc.grp.position.z);
      ring.scale.setScalar(pc.grp.scale.x);
      const to = this.spot(p, m.to, m.i, this.game.doneCount(p));
      const dot = new THREE.Mesh(m.capture ? hitGeo : dotGeo, new THREE.MeshBasicMaterial({ color: m.capture ? 0xff2244 : color, transparent: true, opacity: m.capture ? 0.8 : 0.9, depthWrite: false }));
      dot.rotation.x = -Math.PI / 2; dot.position.set(to.x, m.capture ? 0.7 : 0.025, to.z);
      if (m.capture) dot.renderOrder = 5;
      this.boardGroup.add(ring, dot);
      this.markers.push(ring, dot);
      this.picker.items.push({ idx, pc, ring, dot, to });
    });
  }

  clearMoves() {
    for (const m of this.markers) { this.boardGroup.remove(m); m.geometry.dispose(); m.material.dispose(); }
    this.markers = [];
    if (this.picker) for (const it of this.picker.items) { it.pc.grp.position.y = 0; }
    this.picker = null;
  }

  _screen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return {
      x: r.left + this.view.x + (v.x * 0.5 + 0.5) * this.view.w,
      y: r.top + this.view.y + (-v.y * 0.5 + 0.5) * this.view.h,
    };
  }

  _pointer(e) {
    if (!this.picker) return;
    let best = null, bd = 1e9;
    const unit = this._screen(0, 0, 0), unit2 = this._screen(1, 0, 0);
    const cellPx = Math.max(8, Math.hypot(unit2.x - unit.x, unit2.y - unit.y));
    const limit = Math.max(34, cellPx * 0.95);
    for (const it of this.picker.items) {
      const a = this._screen(it.pc.grp.position.x, 0.35, it.pc.grp.position.z);
      const b = this._screen(it.to.x, 0, it.to.z);
      const d = Math.min(Math.hypot(a.x - e.clientX, a.y - e.clientY), Math.hypot(b.x - e.clientX, b.y - e.clientY) + 4);
      if (d < bd) { bd = d; best = it; }
    }
    if (best && bd <= limit) {
      const cb = this.picker.onPick, idx = best.idx;
      this.clearMoves();
      cb(idx);
    }
  }

  // ---------- Wuerfel ----------
  _buildDie() {
    this.dieMats = [];
    this.dieTex = [];
    for (let f = 0; f < 6; f++) {
      const c = document.createElement('canvas'); c.width = c.height = 192;
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      this.dieTex.push({ c, t });
      this.dieMats.push(new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.15 }));
    }
    // Reihenfolge der Materialien: +x, -x, +y, -y, +z, -z  ->  Augen 3, 4, 1, 6, 2, 5
    this.faceValues = [3, 4, 1, 6, 2, 5];
    this.die = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 6, 0.17), this.dieMats);
    this.die.visible = false;
    this.diceScene.add(this.die);
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const sx = sc.getContext('2d');
    const gr = sx.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = gr; sx.fillRect(0, 0, 128, 128);
    this.dieShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    this.dieShadow.rotation.x = -Math.PI / 2; this.dieShadow.visible = false;
    this.diceScene.add(this.dieShadow);
    this.dieColor = null;
    this._paintDie('#e23b4e');
    // Zielausrichtung je Augenzahl: Flaeche mit dem Wert zeigt nach oben
    const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
    this.faceQuat = { 1: q(0, 0, 0), 6: q(Math.PI, 0, 0), 2: q(-Math.PI / 2, 0, 0), 5: q(Math.PI / 2, 0, 0), 3: q(0, 0, Math.PI / 2), 4: q(0, 0, -Math.PI / 2) };
  }

  _paintDie(color) {
    if (this.dieColor === color) return;
    this.dieColor = color;
    const pips = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
    this.dieTex.forEach(({ c, t }, f) => {
      const x = c.getContext('2d');
      const gr = x.createRadialGradient(80, 70, 10, 96, 96, 140);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#ece6da');
      x.fillStyle = gr; x.fillRect(0, 0, 192, 192);
      const v = this.faceValues[f];
      for (const [px, py] of pips[v]) {
        const gx = 96 + px * 46, gy = 96 + py * 46;
        const pg = x.createRadialGradient(gx - 4, gy - 4, 2, gx, gy, 19);
        pg.addColorStop(0, mix(color, '#ffffff', 0.25)); pg.addColorStop(1, mix(color, '#000000', 0.25));
        x.fillStyle = pg; x.beginPath(); x.arc(gx, gy, v === 1 ? 24 : 18, 0, TAU); x.fill();
      }
      t.needsUpdate = true;
    });
  }

  _floorPoint(clientX, clientY, planeY = 0) {
    // Bildschirmpunkt -> Punkt auf der Wuerfelebene (y = 0)
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector3(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1), 0.5);
    ndc.unproject(this.diceCam);
    const o = this.diceCam.position, d = ndc.sub(o).normalize();
    const t = (planeY - o.y) / d.y;
    return new THREE.Vector3(o.x + d.x * t, 0, o.z + d.z * t);
  }

  _dieScale() {
    const r = this.canvas.getBoundingClientRect();
    const px = Math.max(62, Math.min(128, Math.min(r.width, r.height) * 0.17));
    const perUnit = r.height / (2 * Math.tan((this.diceCam.fov * Math.PI) / 360) * this.diceCam.position.length());
    return px / perUnit;
  }

  async rollDie(value, color, dockRect) {
    this._paintDie(hex(color));
    const die = this.die, sh = this.dieShadow;
    const sc = this._dieScale();
    const r = this.canvas.getBoundingClientRect();
    this._dock = null;
    const start = dockRect
      ? this._floorPoint(dockRect.left + dockRect.width / 2, dockRect.top + dockRect.height / 2)
      : this._floorPoint(r.left + r.width / 2, r.bottom - 60);
    const cx = r.left + r.width / 2 + (Math.random() - 0.5) * Math.min(120, r.width * 0.2);
    const cy = r.top + r.height * 0.5 + (Math.random() - 0.5) * Math.min(90, r.height * 0.12);
    const end = this._floorPoint(cx, cy);
    const half = 0.5 * sc;
    const qEnd = this.faceQuat[value].clone().premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * TAU));
    const ax1 = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize();
    const ax2 = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const turns1 = (4 + Math.random() * 2) * TAU, turns2 = (2 + Math.random() * 2) * TAU;
    // Huepfer: Hoehe und Dauer nehmen ab
    const hops = [[2.6, 0.42], [1.05, 0.27], [0.4, 0.17], [0.12, 0.1]];
    const total = hops.reduce((a, h) => a + h[1], 0);
    die.visible = true; sh.visible = true;
    die.scale.setScalar(sc);
    const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
    let lastHop = -1;
    const ds = this.speed > 3 ? this.speed : Math.min(this.speed, 1.6);
    await this.tweens.add(total / ds, (e, u) => {
      const t = u * total;
      let acc = 0, hi = 0, lu = 0;
      for (let k = 0; k < hops.length; k++) {
        if (t <= acc + hops[k][1] || k === hops.length - 1) { hi = k; lu = Math.min(1, (t - acc) / hops[k][1]); break; }
        acc += hops[k][1];
      }
      if (hi !== lastHop) { if (lastHop >= 0) this.onDiceHit?.(hi); lastHop = hi; }
      const m = ease.out(u);
      die.position.set(start.x + (end.x - start.x) * m, half + 4 * lu * (1 - lu) * hops[hi][0] * sc, start.z + (end.z - start.z) * m);
      const rest = Math.pow(1 - Math.min(1, u / 0.86), 2.2);
      q1.setFromAxisAngle(ax1, turns1 * rest); q2.setFromAxisAngle(ax2, turns2 * rest);
      die.quaternion.copy(qEnd).multiply(q1).multiply(q2);
      sh.position.set(die.position.x, 0.01, die.position.z);
      const hs = 1 + (die.position.y - half) * 0.25;
      sh.scale.setScalar(sc * hs); sh.material.opacity = 0.9 / hs;
    });
    this.onDiceHit?.(9);
    die.quaternion.copy(qEnd);
    await this.tweens.add(0.1 / Math.max(1, ds / 3), (e, u) => { die.scale.setScalar(sc * (1 + 0.14 * Math.sin(Math.PI * u))); });
    if (value === 6) {
      // Sechs: Funken und ein Freudensprung mit ganzer Drehung
      this.burst(die.position.x, half, die.position.z, 0xffd24a, 40, 0.55 * sc, this.diceScene);
      const y0 = die.position.y, qa = die.quaternion.clone(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      await this.tweens.add(0.42 / ds, (e, u) => {
        die.position.y = y0 + Math.sin(Math.PI * u) * 1.1 * sc;
        die.quaternion.copy(spin.setFromAxisAngle(up, e * TAU)).multiply(qa);
        sh.scale.setScalar(sc * (1 + Math.sin(Math.PI * u) * 0.3));
      }, ease.inOut);
      die.position.y = y0; die.quaternion.copy(qa);
    } else await this.tweens.add(0.36 / ds, () => {});
    if (dockRect) await this.dockDie(dockRect, ds);
  }

  async dockDie(dockRect, ds = 1) {
    const die = this.die, sh = this.dieShadow;
    if (!die.visible) return;
    const r = this.canvas.getBoundingClientRect();
    const perUnit = r.height / (2 * Math.tan((this.diceCam.fov * Math.PI) / 360) * this.diceCam.position.length());
    const s1 = (dockRect.width * 0.6) / perUnit;
    const to = this._floorPoint(dockRect.left + dockRect.width / 2, dockRect.top + dockRect.height / 2, s1 * 0.5);
    const p0 = die.position.clone(), s0 = die.scale.x;
    await this.tweens.add(0.3 / Math.max(1, ds), (e) => {
      const s = s0 + (s1 - s0) * e;
      die.scale.setScalar(s);
      die.position.set(p0.x + (to.x - p0.x) * e, s * 0.5, p0.z + (to.z - p0.z) * e);
      sh.position.set(die.position.x, 0.01, die.position.z); sh.scale.setScalar(s); sh.material.opacity = 0.6 * (1 - e);
    }, ease.inOut);
    sh.visible = false;
    this._dock = dockRect;
  }

  hideDie() { this.die.visible = false; this.dieShadow.visible = false; }

  // ---------- Kamera und Bild ----------
  setInsets(ins) { this.insets = { ...this.insets, ...ins }; this.resize(); }

  resize() {
    this._dirty = true;
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    const i = this.insets;
    this.view = { x: i.left, y: i.top, w: Math.max(50, w - i.left - i.right), h: Math.max(50, h - i.top - i.bottom) };
    this.full = { w, h };
    this.camera.aspect = this.view.w / this.view.h;
    this.camera.updateProjectionMatrix();
    this.diceCam.aspect = w / h;
    this.diceCam.updateProjectionMatrix();
    this._fit();
    if (this._dock && this.die.visible) {
      // Wuerfel nach Drehen des Geraets wieder an seinen Platz
      const el = this._dockEl?.();
      if (el && !this.tweens.busy) {
        const d = el.getBoundingClientRect();
        const perUnit = h / (2 * Math.tan((this.diceCam.fov * Math.PI) / 360) * this.diceCam.position.length());
        const s1 = (d.width * 0.6) / perUnit;
        const to = this._floorPoint(d.left + d.width / 2, d.top + d.height / 2, s1 * 0.5);
        this.die.scale.setScalar(s1); this.die.position.set(to.x, s1 * 0.5, to.z);
      }
    }
  }

  _placeCamera(dist, shift = this.cam.shift || 0) {
    const { az, el } = this.cam;
    const ce = Math.cos(el), se = Math.sin(el);
    // Blickpunkt etwas zur Kamera hin versetzt, damit das Brett trotz Perspektive mittig steht
    const tx = Math.sin(az) * shift, tz = Math.cos(az) * shift;
    this.camera.position.set(tx + Math.sin(az) * ce * dist, se * dist, tz + Math.cos(az) * ce * dist);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(tx, 0, tz);
    this.camera.updateMatrixWorld();
  }

  _fit() {
    if (!this.R) return;
    const R = this.R + 0.45;
    const v = new THREE.Vector3();
    const gain = Math.tan((this.camera.fov * Math.PI) / 360) / Math.max(0.3, Math.sin(this.cam.el));
    let shift = 0;
    const fits = (d) => {
      let ok = true;
      shift = 0;
      for (let pass = 0; pass < 5; pass++) {
        this._placeCamera(d, shift);
        let lo = 9, hi = -9;
        ok = true;
        for (let k = 0; k < 28; k++) {
          const a = (k / 28) * TAU;
          for (const y of [0, 0.75]) {
            v.set(Math.sin(a) * R, y, Math.cos(a) * R).project(this.camera);
            if (Math.abs(v.x) > 0.985 || Math.abs(v.y) > 0.985) ok = false;
            lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
          }
        }
        const mid = (lo + hi) / 2;
        if (Math.abs(mid) < 0.004) break;
        shift -= mid * d * gain;
      }
      return ok;
    };
    let lo = R * 0.8, hi = R * 14;
    for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    fits(hi);
    this.cam.dist = hi; this.cam.shift = shift;
    this._placeCamera(hi, shift);
  }

  _raf(now) {
    if (!this.running) return;
    requestAnimationFrame(this._raf);
    const dt = Math.min(this.speed > 3 ? 0.5 : 0.05, (now - this._last) / 1000);
    this._last = now;
    this.time += dt;
    this.tweens.update(dt);

    // Kamera weich nachfuehren
    const c = this.cam, t = this.camTarget;
    if (this.spin) t.az += dt * 0.1;
    if (Math.abs(c.az - t.az) > 0.0005 || Math.abs(c.el - t.el) > 0.0005) {
      const f = 1 - Math.exp(-dt * 4.5);
      c.az += (t.az - c.az) * f; c.el += (t.el - c.el) * f;
      this._fit();
    }
    // Hervorhebungen
    if (this.activeRing?.visible) {
      const s = 1 + 0.018 * Math.sin(this.time * 4);
      this.activeRing.scale.set(s, s, 1);
      this.activeRing.material.opacity = 0.65 + 0.3 * Math.sin(this.time * 4);
    }
    if (this.picker) {
      for (const it of this.picker.items) {
        const ph = this.time * 6 + it.idx;
        it.pc.grp.position.y = 0.1 + 0.1 * Math.sin(ph);
        const s = it.pc.grp.scale.x * (1 + 0.1 * Math.sin(ph));
        it.ring.scale.setScalar(s);
        it.dot.scale.setScalar(1 + 0.12 * Math.sin(ph + 1));
      }
    }
    for (let k = this.bursts.length - 1; k >= 0; k--) {
      const b = this.bursts[k];
      b.life += dt;
      const arr = b.pts.geometry.attributes.position.array;
      for (let n = 0; n < b.vel.length; n++) {
        const vv = b.vel[n];
        vv[1] -= 12 * dt;
        arr[n * 3] += vv[0] * dt; arr[n * 3 + 1] += vv[1] * dt; arr[n * 3 + 2] += vv[2] * dt;
      }
      b.pts.geometry.attributes.position.needsUpdate = true;
      b.pts.material.opacity = Math.max(0, 1 - b.life / b.max);
      if (b.life >= b.max) { b.scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); this.bursts.splice(k, 1); }
    }

    if (this.skipRender) return; // nur im Prueflauf: Partien ohne Zeichnen durchspielen
    // Ruht das Bild, reicht ein Drittel der Bilder: schont den Akku
    const moving = this.tweens.busy || this.bursts.length > 0 || this.spin || Math.abs(c.az - t.az) > 0.0005 || Math.abs(c.el - t.el) > 0.0005;
    this._frame = (this._frame || 0) + 1;
    if (!moving && !this._dirty && this._frame % 3 !== 0) return;
    this._dirty = false;
    const rd = this.renderer;
    const full = this.full || { w: 1, h: 1 };
    rd.setViewport(0, 0, full.w, full.h);
    rd.clear();
    if (this.R) {
      rd.setViewport(this.view.x, full.h - this.view.y - this.view.h, this.view.w, this.view.h);
      rd.render(this.scene, this.camera);
    }
    rd.setViewport(0, 0, full.w, full.h);
    rd.clearDepth();
    rd.render(this.diceScene, this.diceCam);
  }

  dispose() { this.running = false; this.renderer.dispose(); }
}
