// Include the expected fixed-height planes even when the slicer skips one.
// Preserve extra support planes and the actual Z values from the file.
export function planeRows(layer,step,rows) {
  const result=[...rows];
  for (let n=1;n<=3 && n<layer;n++) {
    const z=Number(((layer-n)*step).toFixed(8));
    if (!rows.some(row=>Math.abs(row.z-z)<.0001)) result.push({z,missing:true});
  }
  return result.sort((a,b)=>b.z-a.z);
}
