export function canonicalBounds(metadata) {
  if (![2,3].includes(metadata?.schemaVersion) || metadata.validation?.passed !== true) return null;
  const {center,size,min,max}=metadata.bounds||{};
  if (![center,size,min,max].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))) return null;
  if (size.some((v,i)=>v<0||Math.abs(v-(max[i]-min[i]))>1e-5||Math.abs(center[i]-(max[i]+min[i])/2)>1e-5)) return null;
  const diagonal=Math.hypot(...size);if (!(diagonal>0))return null;
  return {center:[...center],size:[...size],diagonal,source:'metadata'};
}
export function orbitLimits(bounds,fov,iso=false) {
  const fit=bounds.diagonal/(2*Math.sin(fov*Math.PI/360));
  // At 1° the minimum spans ~1.75% of the model, outside its centered sphere.
  return {minRadius:bounds.diagonal*(iso?1:0.01),maxRadius:fit*3,fitRadius:fit};
}
export function clippingPlanes(diagonal,distanceToCenter) {
  const extent=diagonal*0.5*1.1;
  const epsilon=Math.max(diagonal*1e-4,1e-6);
  return {near:Math.max(epsilon,distanceToCenter-extent),far:Math.max(epsilon*2,distanceToCenter+extent)};
}
