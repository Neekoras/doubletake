// One indexed mesh backs both renderers and the millimetre download.
export function* triangles({positions,indices}) {
  for (let i=0; i<indices.length; i+=3) {
    const corners = [0,1,2].map(j => {
      const k=3*indices[i+j];
      return [positions[k],positions[k+1],positions[k+2]];
    });
    const [a,b,c]=corners;
    const u=b.map((v,j)=>v-a[j]), v=c.map((n,j)=>n-a[j]);
    const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const length=Math.hypot(...cross);
    if (!length) continue;
    yield {corners,normal:cross.map(n=>n/length)};
  }
}

export function smoothSTL(mesh,factor) {
  const bytes=new ArrayBuffer(84+50*mesh.indices.length/3);
  const view=new DataView(bytes);
  const width=mesh.edges[0][1], depth=mesh.edges[2][1];
  let offset=84;
  function point(x,y,z) {
    for (const value of [x,-z,y]) {
      view.setFloat32(offset,value,true);
      offset+=4;
    }
  }
  for (const {corners,normal} of triangles(mesh)) {
    point(...normal);
    for (const [x,y,z] of corners) point((2*x-width)*factor,2*y*factor,(2*z-depth)*factor);
    offset+=2;
  }
  view.setUint32(80,(offset-84)/50,true);
  return bytes.slice(0,offset);
}
