import { strToU8, Zip, ZipDeflate } from 'fflate';

// Use the STL's actual Float32, bed-oriented coordinates, including Pixel relief.
export function threeMF(bytes, orient, ribs=[]) {
  const stl=new DataView(bytes), ids=new Map();
  const count=stl.getUint32(80,true);
  if (!count || bytes.byteLength!==84+50*count) throw Error('Invalid mesh');
  const chunks=[];
  let length=0;
  const zip=new Zip((error,chunk)=>{
    if(error) throw error;
    chunks.push(chunk);
    length+=chunk.length;
  });
  function entry(name) {
    const file=new ZipDeflate(name,{level:4});
    zip.add(file);
    return file;
  }
  entry('[Content_Types].xml').push(strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),true);
  entry('_rels/.rels').push(strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'),true);
  const model=entry('3D/3dmodel.model');
  let xml='<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>';
  function write(text) {
    xml+=text;
    if(xml.length>=65536) {
      model.push(strToU8(xml));
      xml='';
    }
  }
  // Vertices precede faces in 3MF. Keep only the indices, never the full XML.
  const faces=new Uint32Array(count*3);
  for (let i=0;i<count;i++) {
    for(let j=0;j<3;j++) {
      const start=96+i*50+j*12;
      const point=[0,4,8].map(k=>stl.getFloat32(start+k,true));
      const key=point.join(',');
      if (!ids.has(key)) {
        ids.set(key,ids.size);
        const [x,y,z]=orient ? orient(point) : point;
        write(`<vertex x="${x}" y="${y}" z="${z}"/>`);
      }
      faces[3*i+j]=ids.get(key);
    }
  }
  const firstRib=ids.size;
  ids.clear();
  // Separate closed shells in one object preserve registration on import.
  for (const {x,y,w,d,h} of ribs) {
    for (const z of [0,h]) for (const [a,b] of [[x,y],[x+w,y],[x+w,y+d],[x,y+d]]) {
      write(`<vertex x="${a}" y="${b}" z="${z}"/>`);
    }
  }
  write('</vertices><triangles>');
  for(let i=0;i<faces.length;i+=3) {
    const a=faces[i],b=faces[i+1],c=faces[i+2];
    if (a===b || b===c || c===a) throw Error('Collapsed facet');
    write(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
  }
  const box=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
  for (let i=0;i<ribs.length;i++) {
    const start=firstRib+i*8;
    for (const [a,b,c,d] of box) {
      write(`<triangle v1="${start+a}" v2="${start+b}" v3="${start+c}"/><triangle v1="${start+a}" v2="${start+c}" v3="${start+d}"/>`);
    }
  }
  model.push(strToU8(xml+'</triangles></mesh></object></resources><build><item objectid="1"/></build></model>'),true);
  zip.end();
  const result=new Uint8Array(length);
  let offset=0;
  for(const chunk of chunks) { result.set(chunk,offset);offset+=chunk.length; }
  return result.buffer;
}
