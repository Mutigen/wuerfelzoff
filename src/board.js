// Brettgeometrie: Vieleck mit N Armen (4 = Quadrat, 5 = Fuenfeck, 6 = Sechseck). Reine Rechnung, ohne DOM und ohne three.js.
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

  // Das Brett ist ein Vieleck mit so vielen Seiten wie Armen: Quadrat, Fuenfeck, Sechseck.
  // Die Arme zeigen auf die Seitenmitten, die Haeuser (Startbereiche) liegen in den Ecken.
  const square = N === 4;
  const half = Math.PI / N;
  const sh = Math.sin(half), ch = Math.cos(half), tn = Math.tan(half);
  const halfW = tipR + 0.65;                 // Abstand Mitte -> Seitenmitte
  const vertexR = halfW / ch;                // Abstand Mitte -> Ecke
  const margin = square ? 0.45 : 0.75;       // Abstand des Hauses zu den Brettkanten (Platz fuer den Namen)
  // Radius des Hauses: beim Quadrat wie bisher, sonst so gross, wie Ecke und Nachbararme es zulassen
  const baseR = square
    ? Math.min(2.3, ((tipR + 0.6) * sh - 1.62) / (1 + sh))
    : Math.min(2.3, ((halfW - margin) * tn - 1.62) / (1 + tn));
  const bd = (halfW - baseR - margin) / ch;  // Abstand Mitte -> Hausmitte
  // Zielgasse als Treppe (j = 0 aussen, steigt nach innen), Turm in der Mitte
  const rise = 1.05 / Math.max(1, homeLen);
  const stepH = (j) => (j + 1) * rise;
  // Mitte -> Turmwand. Schlank, solange niemand oben steht; breiter und etwas niedriger, wenn im
  // Fuenf- oder Sechseck bis zu 24 Figuren auf dem Turm Platz brauchen (Ziel in der Mitte).
  const wide = !square && hasGoal;
  const towerHalf = wide ? Math.min(1.9, apothem - 0.36) : Math.min(1.12, apothem - 0.36);
  const towerH = wide ? 2.15 : 2.35;

  const corridor = [];
  const goal = [];
  const base = [];
  const baseCenter = [];
  const baseAngle = [];
  for (let k = 0; k < N; k++) {
    const c = [];
    for (let j = 0; j < homeLen; j++) c.push(at(k, apothem + (A - 2 - j) + 0.5, 0));
    corridor.push(c);

    // Plaetze oben auf dem Turm, jeder im Keil des eigenen Arms
    const g = [];
    if (!wide) {
      const d1 = 1.5 * 0.66, d2 = 1.5 * 0.34;
      const w1 = Math.min(0.62, 1.5 * 0.36), w2 = Math.min(0.3, 1.5 * 0.16);
      g.push(at(k, d1, -w1), at(k, d1, w1), at(k, d2, -w2), at(k, d2, w2));
    } else {
      const d1 = towerHalf - 0.36, d2 = towerHalf - 0.92;
      g.push(at(k, d1, -0.33), at(k, d1, 0.33), at(k, d2, -0.27), at(k, d2, 0.27));
    }
    goal.push(g);

    const a = armAngle(k) + half;
    const cx = Math.sin(a) * bd, cz = Math.cos(a) * bd;
    baseCenter.push({ x: cx, z: cz });
    baseAngle.push(a);
    const o = baseR * 0.4;
    const ux = Math.sin(a), uz = Math.cos(a);
    const wx = Math.sin(a + Math.PI / 2), wz = Math.cos(a + Math.PI / 2);
    base.push([[-o, -o], [-o, o], [o, -o], [o, o]].map(([du, dw]) => ({
      x: cx + ux * du + wx * dw,
      z: cz + uz * du + wz * dw,
    })));
  }

  return {
    arms: N, sides: N, armLen: A, seg, T, apothem, tipR, radius: halfW, baseR, homeLen, hasGoal, pieces,
    square, half: halfW, vertexR, margin, rise, stepH, towerHalf, towerH,
    track, corridor, goal, base, baseCenter, baseAngle, armAngle: Array.from({ length: N }, (_, k) => armAngle(k)),
  };
}
