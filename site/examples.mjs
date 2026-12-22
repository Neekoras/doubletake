// Original fitted cutouts, in the same format as a reopened artwork link.
function cutout(kind, width, ink) {
  const mask = Array.from({length:42}, (_, y) =>
    Array.from({length:width}, (_, x) => ink(x,y) ? '#' : '.').join(''));
  return {kind, mask, aspect:Math.round(width/42*1e6)/1e6};
}

const key = cutout('image',32,(x,y)=>{
  const r = ((x-15.5)/16)**2 + ((y-10)/10.7)**2;
  if (r<=1) return ((x-15.5)/7.3)**2+((y-8)/4.5)**2>1;
  return y>=18 && x>=11 && (x<=17 || (y>=25 && y<=28 && x<=24) ||
    (y>=31 && y<=34 && x<=21) || (y>=37 && y<=40 && x<=23));
});
const roofs = [[9,25],[19,18],[23,29],[26,12],[29,6],[32,0],[35,6],[38,12],[39,32],[49,22],[52,31]];
const city = cutout('draw',52,(x,y)=>y>=roofs.find(([end])=>x<end)[1]);
const sail = cutout('image',52,(x,y)=>
  (y<=34 && x>=24 && x<=26) || (y>=2 && y<=29 && x>=26 && x<=26+.77*(y-2)) ||
  (y>=8 && y<=29 && x<=24 && x>=24-.94*(y-8)) ||
  (y>=33 && x>=(y-33)*1.2 && x<=51-(y-33)*1.2));
const beacon = cutout('image',34,(x,y)=>{
  const dx = Math.abs(x-16.5);
  if (y<7) return dx<=.6+1.5*y;
  if (y<14) return dx<=6 && (dx>=4 || dx<=1);
  if (y<17) return dx<=10;
  return y>=39 || (dx<=5+(y-17)*.26 && !(dx<2 && y>=23 && y<=26));
});

// The two lanterns deliberately start above the pavement. A selective
// repair doubles as a lamp stand without changing the fir's outline.
const square = cutout('draw',56,(x,y)=>{
  const tower = Math.abs(x-27.5), lamp = Math.abs(tower-20);
  if (y>=38 || (y>=29 && tower<11)) return true;
  if (y<14 && tower<1.5+y*.5) return true;
  if (y>=12 && tower<5) return !(y>=16 && y<=21 && tower<2);
  if (y<16) return lamp<=y-11;
  if (y<=22) return lamp<=4 && !(lamp<2 && y>=17 && y<=20);
  return y===23 && lamp<=2;
});
const fir = cutout('draw',38,(x,y)=>{
  const d = Math.abs(x-18.5);
  return d<=2 || (y<=15 && d<=1+y*.72) || (y<=25 && d<=5+(y-14)*.84) ||
    (y<=35 && d<=7+(y-23)) || y>=40;
});

const shore = [[29,34],[28,36],[25,38],[21,42],[15,51],[8,55],[3,60]];
const kites = cutout('draw',62,(x,y)=>{
  if (y>=35) return x>=shore[y-35][0] && x<=shore[y-35][1];
  const tier = y<=13 ? 0 : y<=21 ? 7 : y<=29 ? 15 : 22;
  if (Math.abs(x-31.5)<=(y<2 ? .5 : 1.5)+Math.floor((y-tier)*.61)) return true;
  function kite(center,top,width) {
    const row=y-top;
    const spread=row<7 ? row/6 : (16-row)/10;
    return row>=0 && row<=16 && Math.abs(x-center)<=1+Math.floor(spread*(width-1));
  }
  return kite(11,4,8) || kite(52,11,9);
});
const light = cutout('draw',36,(x,y)=>{
  const d=Math.abs(x-17.5);
  if (y<7) return d<=.5+y;
  if (y<13) return d<=6.5 && !(y>=8 && y<=11 && d>=2.5 && d<=4.5);
  if (y<15) return d<=8.5;
  if (y<32) return d<=4.5+Math.floor((y-15)/6);
  return x>=43-y && x<=25+2*(y-32);
});

export const examples = {
  'KEY/CITY': {art:[key,city], title:'Key to the City', caption:'A key cutout turns into a hand-drawn skyline. The tallest spire meets the top of the key.'},
  'SAIL/LIGHT': {art:[sail,beacon], title:'Safe Passage', caption:'Two image cutouts share a horizon. Turn the sailboat to find the lighthouse.'},
  'LAMPS/FIR': {art:[square,fir], inspect:true, title:'Winter Square', caption:'Two lanterns float beside the tower. Give each one a stand in Print Check, then turn to see the fir tree.'},
  'KITES/LIGHT': {art:[kites,light], inspect:true, title:'High Tide', caption:'Anchor the kites to the headland in Print Check. Their strings hide inside the lighthouse when you turn.'},
  'ECHO/QUIET': {font:'editorial', inspect:true, base:true, title:'Echo / Quiet', caption:'One small fragment floats above the base. Try attaching it in Print Check.'},
};
