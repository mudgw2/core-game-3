/**
 * Deterministic Keplerian orbital mechanics.
 * Canonical elements remain in AU/radians/degrees; visual compression is
 * applied only when converting physical positions to the system-map scene.
 */
export function solveKepler(meanAnomaly, eccentricity) {
  const e = Math.max(0, Math.min(0.95, Number(eccentricity) || 0));
  const M = ((meanAnomaly % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 12; i++) {
    const delta = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  return E;
}

export function visualOrbitRadius(au, compression = 0.22) {
  const a = Math.max(0, Number(au) || 0);
  const k = Math.max(0.001, Number(compression) || 0.22);
  return Math.log1p(a / k) * k * 8;
}

export function orbitalPosition(body, eccentricAnomaly, sceneScale = 1, compression = 1) {
  const a = Math.max(0, Number(body.orbit_au) || 0);
  const e = Math.max(0, Math.min(0.95, Number(body.eccentricity) || 0));
  const E = Number(eccentricAnomaly) || 0;
  const x = a * (Math.cos(E) - e);
  const z = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const O = THREElessRad(body.longitude_ascending_node_deg);
  const i = THREElessRad(body.inclination_deg);
  const w = THREElessRad(body.argument_periapsis_deg);
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(i), si = Math.sin(i);
  const px = x * cw - z * sw;
  const pz = x * sw + z * cw;
  const X = (cO * px - sO * ci * pz) * sceneScale;
  const Y = (si * pz) * sceneScale;
  const Z = (sO * px + cO * ci * pz) * sceneScale;
  return { x: X, y: Y, z: Z };
}
function THREElessRad(degrees) { return (Number(degrees) || 0) * Math.PI / 180; }
