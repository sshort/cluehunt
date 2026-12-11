// Lining a site plan up with the real map: pairs of the same spot on both (anchors) give the plan's
// scale, rotation and place. Two anchors fix it exactly (a similarity: no stretching); three or more
// are a least-squares fit (affine), which also absorbs a plan drawn a little out of proportion.
// Plan points are in the pins' 100 × 70 space (y down); places are latitude/longitude.

export interface GeoAnchor { x: number; y: number; lat: number; lng: number }
export interface PlanGeo {
  toMap: (x: number, y: number) => { lat: number; lng: number };
  toPlan: (lat: number, lng: number) => { x: number; y: number };
  /** The worst anchor's miss, in metres (0 for two anchors): how well the plan fits. */
  worstM: number;
  /** Metres per plan unit, roughly (for scale bars and sanity). */
  metresPerUnit: number;
}

const M_LAT = 110_540;
const mLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** A 3×3 linear solve (Cramer's rule); null when the points don't pin it down (in a line). */
function solve3(m: number[][], v: number[]): number[] | null {
  const det = (a: number[][]) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  if (Math.abs(d) < 1e-9) return null;
  return [0, 1, 2].map((c) => det(m.map((row, r) => row.map((x, k) => (k === c ? v[r] : x)))) / d);
}

export function planGeo(anchors: GeoAnchor[] | undefined): PlanGeo | null {
  const a = (anchors ?? []).filter((p) => [p.x, p.y, p.lat, p.lng].every(Number.isFinite));
  if (a.length < 2) return null;
  const lat0 = a[0].lat; const lng0 = a[0].lng; const kx = mLng(lat0);
  // Places as metres east (e) and north (n) of the first anchor.
  const en = a.map((p) => ({ e: (p.lng - lng0) * kx, n: (p.lat - lat0) * M_LAT }));
  const fromEn = (e: number, n: number) => ({ lat: +(lat0 + n / M_LAT).toFixed(7), lng: +(lng0 + e / kx).toFixed(7) });
  let fwd: (x: number, y: number) => { e: number; n: number };
  let back: (e: number, n: number) => { x: number; y: number };
  if (a.length === 2) {
    // Complex numbers: plan z = x − iy (so y-down keeps its handedness), map w = e + in; w = A·z + B.
    const z1 = { r: a[0].x, i: -a[0].y }; const z2 = { r: a[1].x, i: -a[1].y };
    const dz = { r: z2.r - z1.r, i: z2.i - z1.i }; const dw = { r: en[1].e - en[0].e, i: en[1].n - en[0].n };
    const q = dz.r * dz.r + dz.i * dz.i;
    if (q < 1e-9) return null;
    const A = { r: (dw.r * dz.r + dw.i * dz.i) / q, i: (dw.i * dz.r - dw.r * dz.i) / q };
    const B = { r: en[0].e - (A.r * z1.r - A.i * z1.i), i: en[0].n - (A.r * z1.i + A.i * z1.r) };
    const aa = A.r * A.r + A.i * A.i;
    if (aa < 1e-12) return null;
    fwd = (x, y) => ({ e: A.r * x - A.i * -y + B.r, n: A.r * -y + A.i * x + B.i });
    back = (e, n) => { const wr = e - B.r; const wi = n - B.i; const zr = (wr * A.r + wi * A.i) / aa; const zi = (wi * A.r - wr * A.i) / aa; return { x: zr, y: -zi }; };
  } else {
    // Least squares: e = p·x + q·y + r, n = s·x + t·y + u.
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; const ve = [0, 0, 0]; const vn = [0, 0, 0];
    a.forEach((p, k) => {
      const row = [p.x, p.y, 1];
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) S[i][j] += row[i] * row[j]; ve[i] += row[i] * en[k].e; vn[i] += row[i] * en[k].n; }
    });
    const ce = solve3(S, ve); const cn = solve3(S, vn);
    if (!ce || !cn) return null;
    fwd = (x, y) => ({ e: ce[0] * x + ce[1] * y + ce[2], n: cn[0] * x + cn[1] * y + cn[2] });
    const det = ce[0] * cn[1] - ce[1] * cn[0];
    if (Math.abs(det) < 1e-12) return null;
    back = (e, n) => { const de = e - ce[2]; const dn = n - cn[2]; return { x: (de * cn[1] - dn * ce[1]) / det, y: (dn * ce[0] - de * cn[0]) / det }; };
  }
  const worstM = Math.max(0, ...a.map((p, k) => { const w = fwd(p.x, p.y); return Math.hypot(w.e - en[k].e, w.n - en[k].n); }));
  const o = fwd(0, 0); const u = fwd(1, 0);
  return {
    toMap: (x, y) => { const w = fwd(x, y); return fromEn(w.e, w.n); },
    toPlan: (lat, lng) => { const p = back((lng - lng0) * kx, (lat - lat0) * M_LAT); return { x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 }; },
    worstM: Math.round(worstM * 10) / 10,
    metresPerUnit: Math.hypot(u.e - o.e, u.n - o.n),
  };
}
