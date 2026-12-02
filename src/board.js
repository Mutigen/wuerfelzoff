// Brettgeometrie: Stern mit N Armen. Reine Rechnung, ohne DOM und ohne three.js.
// Einheit: 1 = eine Feldbreite. Ebene: x nach rechts, z zum Betrachter.
// Winkel a wird von +z in Richtung +x gemessen: Punkt = (r*sin a, r*cos a).

export function seatsFor(n) {
  if (n === 2) return [0, 2];
  if (n === 3) return [0, 1, 2];
  return Array.from({ length: n }, (_, i) => i);
}

export function armsFor(n) {
  return Math.max(4, n);
}

export function buildLayout({ arms, armLen, homeLen, hasGoal, pieces = 4 }) {
  const N = arms, A = armLen;
  const seg = 2 * A + 1;
  const T = N * seg;
  const apothem = 1.5 / Math.tan(Math.PI / N);
  const tipR = apothem + A;
  const armAngle = (k) => (2 * Math.PI * k) / N;

  const at = (k, dist, side) => {
    const a = armAngle(k);
    const ux = Math.sin(a), uz = Math.cos(a);
    // w = u um +90 Grad gedreht (in Richtung des naechsten Arms)
    const wx = Math.sin(a + Math.PI / 2), wz = Math.cos(a + Math.PI / 2);
    return { x: ux * dist + wx * side, z: uz * dist + wz * side };
  };

  const track = new Array(T);
  for (let k = 0; k < N; k++) {
    const base = k * seg;
    for (let r = 0; r < A; r++) {
      track[base + r] = { ...at(k, apothem + r + 0.5, -1), arm: k, row: r, col: -1 };
    }
    track[base + A] = { ...at(k, apothem + A - 0.5, 0), arm: k, row: A - 1, col: 0, tip: true };
    for (let r = A - 1; r >= 0; r--) {
      track[base + A + 1 + (A - 1 - r)] = { ...at(k, apothem + r + 0.5, 1), arm: k, row: r, col: 1 };
    }
  }

  const corridor = [];
  const goal = [];
  const base = [];
  const baseCenter = [];
  const baseAngle = [];
  // Platz fuer die Startbereiche zwischen den Armen
  const half = Math.PI / N;
  // Der Kreis soll genau zwischen zwei Arme passen und darf aussen 0,6 ueber die Armspitzen ragen.
  const sh = Math.sin(half);
  const rb = Math.min(2.3, ((tipR + 0.6) * sh - 1.62) / (1 + sh));
  const br = Math.min(tipR + 0.6 - rb, (rb + 1.62) / sh);
  const baseR = rb;
  for (let k = 0; k < N; k++) {
    const c = [];
    for (let j = 0; j < homeLen; j++) c.push(at(k, apothem + (A - 2 - j) + 0.5, 0));
    corridor.push(c);

    const g = [];
    const d1 = apothem * 0.66, d2 = apothem * 0.34;
    const w1 = Math.min(0.62, apothem * 0.36), w2 = Math.min(0.3, apothem * 0.16);
    g.push(at(k, d1, -w1), at(k, d1, w1), at(k, d2, -w2), at(k, d2, w2));
    goal.push(g);

    const a = armAngle(k) + half;
    const cx = Math.sin(a) * br, cz = Math.cos(a) * br;
    baseCenter.push({ x: cx, z: cz });
    baseAngle.push(a);
    const o = baseR * 0.4;
    const ux = Math.sin(a), uz = Math.cos(a);
    const wx = Math.sin(a + Math.PI / 2), wz = Math.cos(a + Math.PI / 2);
    const slots = [[-o, -o], [-o, o], [o, -o], [o, o]].map(([du, dw]) => ({
      x: cx + ux * du + wx * dw,
      z: cz + uz * du + wz * dw,
    }));
    base.push(slots);
  }

  const radius = Math.max(tipR + 0.55, br + baseR + 0.45);
  return {
    arms: N, armLen: A, seg, T, apothem, tipR, radius, baseR, homeLen, hasGoal, pieces,
    track, corridor, goal, base, baseCenter, baseAngle, armAngle: Array.from({ length: N }, (_, k) => armAngle(k)),
  };
}
