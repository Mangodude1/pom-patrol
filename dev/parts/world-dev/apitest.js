(() => {
  const w = world, out = {};
  const B = w.bounds;
  const counts = {};
  let n = 0;
  for (let x = B.minX - 2; x <= B.maxX + 2; x += 1.5) for (let z = B.minZ - 2; z <= B.maxZ + 2; z += 1.5) {
    const r = w.isBuildable(x, z, 1.2); counts[r.ok ? 'OK' : r.reason] = (counts[r.ok ? 'OK' : r.reason] || 0) + 1; n++;
  }
  out.reasons = counts;
  // path sanity
  const P = w.path, L = w.pathLength;
  const p0 = P.getPointAt(0), p1 = P.getPointAt(1);
  out.spawn = [p0.x.toFixed(1), p0.y.toFixed(2), p0.z.toFixed(1)];
  out.end = [p1.x.toFixed(1), p1.y.toFixed(2), p1.z.toFixed(1)];
  out.den = [w.denPosition.x.toFixed(1), w.denPosition.y.toFixed(2), w.denPosition.z.toFixed(1)];
  out.endToDen = Math.hypot(p1.x - w.denPosition.x, p1.z - w.denPosition.z).toFixed(2);
  out.pathLength = L.toFixed(1);
  // road surface vs ground along the path (should be about +0.05 except bridges)
  let maxAbove = 0, maxBelow = 0, onRoad = 0;
  for (let u = 0; u <= 1; u += 0.002) { const p = P.getPointAt(u); const d = p.y - w.heightAt(p.x, p.z); maxAbove = Math.max(maxAbove, d); maxBelow = Math.min(maxBelow, d); if (!w.isBuildable(p.x, p.z, 0.1).ok && w.isBuildable(p.x, p.z, 0.1).reason === 'road') onRoad++; }
  out.pathMinusGround = [maxBelow.toFixed(2), maxAbove.toFixed(2)];
  out.pathPointsFlaggedRoad = onRoad + '/501';
  // path self distance check (non-adjacent parts)
  const pts = P.getSpacedPoints(Math.round(L));
  let minGap = 1e9;
  for (let i = 0; i < pts.length; i++) for (let j = i + 24; j < pts.length; j++) { const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z); if (d < minGap) minGap = d; }
  out.minGapBetweenRoadParts = minGap.toFixed(2);
  let inside = true; for (const p of pts.slice(20)) if (Math.abs(p.x) > B.maxX || Math.abs(p.z) > B.maxZ) inside = false;
  out.pathInsideAfterEntry = inside;
  out.spawnOutsideEdge = Math.abs(p0.x) > B.maxX || Math.abs(p0.z) > B.maxZ;
  out.hash = pts.reduce((a, p) => a + p.x * 1.3 + p.z * 0.7 + p.y, 0).toFixed(4);
  out.stats = { lights: w.stats.lights, bridges: w.stats.bridges, features: w.stats.roadFeatures.join(','), timings: w.stats.timings, counts: w.stats.counts };
  return JSON.stringify(out);
})()
