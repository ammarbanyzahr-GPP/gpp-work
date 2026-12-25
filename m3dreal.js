// GPP Work · 3D tab, realistic look.
// The second visual of the 3D view (Ammar 23 Dec: "add a switch to change the visuals of the buildings, between the red/blue progress visual,
// and the realistic visuals with the material stated in the drawings"). Loaded by m3d.js the first time the switch is used; the progress look never needs it.
//
// How it works
//  - Same triangles, items, picking and pop-ups as the progress look. Only the material of each mesh is swapped, so switching back is instant and exact.
//  - Every vertex gets 8 more bytes: rn = normal + surface kind (K below), rc = colour + building map number. Built per mesh group, the first time a tab shows the group.
//  - Surfaces are drawn by one shader with small generated patterns (tile joints, ribs, plaster, concrete...). No image files.
//  - Walls: one wall passes many rooms and has a different finish on each side, so walls, columns and beams (K.ROOM) do not carry a colour. The shader looks 16 cm out of
//    the wall face into a room map (10 cm grid over every building, outside = the external finish) and takes the finish of the room it finds there: upper wall, lower wall
//    up to its level, skirting, and bare concrete above the false ceiling.
//  - Sun shadows come from one depth picture of the area in view, redrawn only when the view has moved on or another tab is shown.
//  - Rooms with fixtures are lit by them (lamps.js, All layer): uLA, uLB hold the light in lux on a face in six directions for the two nearest buildings, the shader turns it into brightness. Rooms without that keep the even lamp light. Outdoor fixtures shine after dark.
//  - While walking, sky.js draws the sun and the clouds and can put the sun where it is at this moment: uS, uSc, uAm and uHc are its light. Any other shader of this look must use them too, or its surfaces shine at night.
//
// Finishes and colours are from the finishing schedules, door and window schedules and elevations of 244601 to 244608, 244620, 244621, 232156 and standard 240006.
// Entries marked "assumed" have no material or colour on the drawings.

/* ---------- colours: screen values of the RAL numbers printed on the drawings (approximate, as on any screen) ---------- */
const RAL = { 1001: '#d0b084', 1014: '#ddc49a', 1015: '#e6d2b5', 6002: '#325928', 6005: '#114232', 7035: '#c5c7c4', 7040: '#9da3a6', 7047: '#c8c8c7', 9002: '#d7d5cb', 9003: '#ecece7', 9006: '#a1a1a0', 9010: '#f1ece1', 1003: '#f2a900', 3001: '#9b2423', 7016: '#383e42', 9007: '#878581', 1024: '#b8904d', 5009: '#2f5b78', 7032: '#b4afa0' };
const GREY = '#a3a8aa';                                          // epoxy "GREY" with no RAL number (244603, 244605): assumed close to RAL 7040
const CONCRETE = '#b3afa6', EARTH = '#a98a63', GALV = '#b4babd', SSTEEL = '#c3c6c8', CUT = '#a8a49b';

/* ---------- surface kinds of the shader ---------- */
const K = { PAINT: 1, TILE: 2, WTILE: 3, EPOXY: 4, VINYL: 5, RAISED: 6, CARPET: 7, MINERAL: 8, PERF: 9, STONE: 10, RIB: 11, PANEL: 12, CONC: 13, SCREED: 14, PAVER: 15, GRAVEL: 16, GALV: 17, STEEL: 18, GRES: 20, SAND: 22, ASPH: 23, CORR: 24, WOOD: 26, FABRIC: 27, FOOT: 28, DECK: 29, GLASS: 30, ROOM: 31, SOFFIT: 33, HOLD: 34, FLOOR: 32, EARTH: 35, GRASS: 36, LEAF: 37, BLOCK: 38, BANDS: 39, HIDE: 40, LAMP: 41 /* gives its own light: lamp faces, exit signs */ };

/* ---------- finishes of equipment and Early Works: key fi of a solid, else of its item, set by project files equipment/finish/eqfin.py ----------
   Ammar 25 Dec: "do that for all items in realistic only" (the material as per the design; grey stays in the Progress look). Colours: project colour schedule (painting specification 310008 rev 03, appendix 4) and the vendor drawings. */
const EQF = {
  s: [K.PAINT, RAL[9006]], d: [K.PAINT, RAL[9007]], w: [K.PAINT, RAL[9003]], p: [K.PAINT, RAL[7032]], l: [K.PAINT, RAL[7035]], b: [K.PAINT, RAL[5009]], r: [K.PAINT, RAL[3001]], y: [K.PAINT, RAL[1003]],   // equipment grey, hot parts, optic white, Siemens grey, cabinets, motors, fire red, rails and ladders
  g: [K.GALV, GALV], a: [K.STEEL, '#c2c6c9'], i: [K.STEEL, SSTEEL], c: [K.CONC, CONCRETE], x: [K.PAINT, '#6f7780'], h: [K.STEEL, '#2b2d2f'],                                                                   // galvanized, aluminium, stainless, concrete, pipe, black HDPE
  k: [K.PAINT, '#26282a'], K: [K.PAINT, '#4a4e51'], n: [K.STEEL, '#3c4a53'],                                                                                                                             // opening, dark grey parts, window pane
  P: [K.PANEL, RAL[9002]], R: [K.RIB, '#c9cbc9'], u: [K.PAINT, RAL[9010]], t: [K.CORR, GALV], q: [K.STEEL, RAL[7040]] };                                                                                 // camp: sandwich panel, roof sheet, painted block wall, corrugated sheet, door
const eqs = (f, a = 0.35) => 1 - (1 - (f || 1)) * a;                // f: the shade of a part in the grey look; painted in one colour the parts differ much less

/* ---------- finishes: [kind, colour]; fl floor, w wall, d lower wall [kind, colour, top level], sk skirting colour, ce ceiling or painted soffit ---------- */
const P = (c, k = K.PAINT) => [k, RAL[c] || c];
const F = (fl, w, ce, o) => ({ fl, w, ce, sk: fl[1], ...o });
const tile = c => P(c, K.TILE), wtile = c => P(c, K.WTILE), epoxy = c => P(c, K.EPOXY), mineral = P(9010, K.MINERAL), perf = P(9010, K.PERF), alu = P(9010, K.PANEL), panel = c => P(c, K.PANEL), raised = c => P(c, K.RAISED);
const wet = (floor, ce) => F(tile(floor), wtile(floor), ce);      // toilets: wall tiles to match the floor tiles
// pw: the lower wall finish is not on the outside walls of the room; o: a place in the open, in daylight
// per building: [test on the room name, finish], first match wins; the last entry (no test) is the typical finish, also used for the 35 rooms that match no line of the schedule (assumed)
const ROOMS = {
  ADM: [ // 244601 sheets 5, 6
    [/^Female Toilet \/ Air Lock|^Male Print/, F(tile(1001), P(9010), mineral)],
    [/^Paved gap/, F([K.PAVER, '#bab6ad'], P(9003, K.STONE), P(9010), { o: 1 })],   // outside, beside the transformer rooms
    [/Prayer/, F([K.CARPET, RAL[6002]], P(9010), mineral, { sk: RAL[9006] })],
    [/Toilet|Janitor|Changing/, wet(9002, alu)],
    [/HVAC|^Electrical Room|Water Tank|Diesel/, F(epoxy(7035), P(9010), P(9010))],
    [/Emergency Room$|^Ward|Air Lock-1|First Aid|Reception|Doctor|Examination|Waiting Room|Medical/, F([K.VINYL, RAL[9002]], wtile(9010), mineral)],   // vinyl "grey white (RAL 9008)": no such RAL colour, 9002 grey white used
    [/OTS|CFP-2|Instrument Engineering|Passage-2|Single Office-2|Emergency Response|^UPS|\(CTR\)|Central Control|Security Op|Main Telecom/, F(raised(9006), P(9010), mineral)],
    [/Conference/, F(tile(9002), P(9010), mineral)], [/Clean Agent/, F(tile(9002), P(9010), P(9010))],
    [/Battery/, F([K.GRES, RAL[1001]], P(9010), P(9010), { d: [K.GRES, RAL[1001], 101.5] })],
    [/Oil Storage/, F([K.SCREED, CONCRETE], P(9010), P(9010))],
    [/Transformer/, F([K.GRAVEL, '#a29b90'], P(9010), panel(9010), { sk: CONCRETE })],
    [null, F(tile(1001), P(9010), mineral)]],
  LAB: [ // 244602 sheet 7
    [/Toilet/, wet(9002, perf)],
    [/Analysis|Reagent|Sample/, F(epoxy(7035), P(1015), perf, { d: [K.WTILE, RAL[7035], 101.5] })],
    [/Gas Bottle/, F(epoxy(7035), P(9010), P(9010))], [/HVAC|Electrical/, F(epoxy(7035), P(1015), P(1015))],
    [null, F(tile(1001), P(1015), mineral)]],
  MW: [ // 244603 sheet 9
    [/Toilet|Shower|Change Room/, wet(9002, perf)], [/^Main Workshop Hall|Compressors|Washdown|Access Way/, F(epoxy(GREY), panel(9010), panel(9010))],
    [/^Locked/, F(epoxy(GREY), P(1015), P(9010))], [/^(Electrical|HVAC)\b(?!.*Workshop)/, F(epoxy(GREY), P(1015), panel(9010))],
    [/Workshop|Mechanical Tool/, F(epoxy(1001), P(1015), panel(9010))],
    [/Parking|Valve|Painting|Safe|Welding|HALL/, F(epoxy(GREY), panel(9010), panel(9010))],
    [null, F(tile(1001), P(1015), mineral)]],
  FS: [ // 244604 sheet 6
    [/Garage/, F(epoxy(7035), panel('#e2e2dd'), panel('#e2e2dd'))],   // metal cladding without a colour: off-white assumed
    [/Changing/, F(tile(9002), P(1015), perf)], [/Toilet|Shower/, wet(9002, perf)],
    [/Electrical/, F(raised(7035), P(9002), P(9002))], [/HVAC/, F(epoxy(7035), P(9002), P(9002))], [/Equipment|PPE/, F(epoxy(7035), P(9002), mineral)],
    [null, F(tile(1001), P(1015), mineral)]],
  LOG: [ // 244605 sheet 7
    [/Toilet/, wet(9002, alu)], [/HVAC|^Electrical/, F(epoxy(7035), P(1015), P(9010))],
    [/Secure|Enclosed/, F(epoxy(1001), P(1015), P(1015))],
    [/Reception|Storage|HALL/, F(epoxy(7035), panel(9010), panel(9010))],
    [null, F(tile(1001), P(1015), mineral)]],
  CHEM: [ // 244606 sheet 5
    [/Protective/, F(epoxy(7035), P(1015), mineral, { d: [K.EPOXY, RAL[7035], 101.5], pw: 1 })], [/HVAC|Electrical/, F(epoxy(7035), P(1015), mineral)],
    [null, F(epoxy(7035), P(1015), panel(1001), { d: [K.EPOXY, RAL[7035], 101.5] })]],
  CAN: [ // 244608 sheet 5
    [/^Dining/, F(tile(1001), P(1015), mineral)],
    [/Toilet|Hand Wash/, wet(9002, perf)],
    [/Chiller|Freezer|Defrost/, F(panel(1001), panel(1015), panel(9010))],
    [/Plate|Garbage|Utensil|Preparation|Kitchen|Pot Wash|Bakery/, F(tile(1001), wtile(1001), perf)],
    [/HVAC/, F(epoxy(1001), P(1015), P(1015))], [/Electrical/, F([K.VINYL, RAL[1001]], P(1015), P(1015))], [/Store/, F(tile(1001), P(1015), P(1015))],
    [null, F(tile(1001), P(1015), mineral)]],
  WST: [[null, F(epoxy(7035), panel(1015), panel(1001), { d: [K.EPOXY, RAL[7035], 101.8] })]],        // 244607 sheet 1
  TEL: [[null, F(epoxy(7035), panel(1015), panel(1001), { d: [K.EPOXY, RAL[7035], 100.45] })]],       // 244620 sheet 1
  FPS: [[null, F(epoxy(7035), panel(1001), panel(1001))]] };                                         // 244621 sheet 6
// rooms that are one item in the app but have a tiled part with walls of its own: room item -> [name of the part in the schedule, east 0, north 0, east 1, north 1] (244608 and 244604 sheet 1, middle of the walls)
const PARTS = { 'CAN-R-09': ['Hand Wash', 1011.85, 1503.85, 1015.35, 1511.45], 'FS-R-03': ['Toilet and Shower Area', 1083, 1494.05, 1088, 1497.05] };
// outside: w = external wall finish, cl / ci = metal cladding outside / inside, rf / ri = metal roof outside / inside, wd = window frames, sg = single corrugated sheets, no sandwich panels (244621 sheet 1 note 4)
const OUT = {
  ADM: { w: P(9003, K.STONE), wd: 7047 }, LAB: { w: P(9003, K.STONE), wd: 7047 }, CAN: { w: P(1014), wd: 9002 }, FS: { w: P(9003), wd: 9002 },
  MW: { w: P(9003, K.STONE), cl: 9010, ci: 9010, rf: 9010, ri: 9010, wd: 9002 }, LOG: { w: P(9003, K.STONE), cl: 9010, ci: 9010, rf: 9010, ri: 9010, wd: 9002 },
  CHEM: { w: P(1014, K.STONE), cl: 7035, ci: 1015, rf: 7035, ri: 1001, wd: 9002 }, WST: { w: P(7035), cl: 7035, ci: 1015, rf: 7035, ri: 1001, wd: 9002 },
  TEL: { w: P(7035, K.RIB), d: [K.STONE, RAL[9003], 100.45], cl: 7035, ci: 1015, rf: 7035, ri: 1001, wd: 9002 }, FPS: { w: P(7035), cl: 7035, ci: 1001, rf: 7035, ri: 1001, wd: 9002, sg: 1 } };
const CODE = [[/^Admin/, 'ADM'], [/^Lab/, 'LAB'], [/^Maint/, 'MW'], [/^Fire St/, 'FS'], [/^Logis/, 'LOG'], [/^Chem/, 'CHEM'], [/^Cant/, 'CAN'], [/^Waste/, 'WST'], [/^Telec/, 'TEL'], [/^Fire Pu/, 'FPS']];
const codeOf = bn => { for (const [r, c] of CODE) if (r.test(bn || '')) return c; return ''; };
// door colours of the door schedules (door type -> RAL); everything else is 9002
const DOORS = { ADM: [/^SD1[1-9]$/, 7040], LAB: [/^SD[1238]$/, 7040], MW: [/^SD(2|5|8|10|11)$/, 7047], FS: [/^SD[3-7]$/, 7040], CHEM: [/^SD[12368]$/, 7040], CAN: [/^SD[67]$/, 7040, /^CAN-D-0(02|12|26)$/] /* 3rd: the SD6 doors of the electrical room and the passage are RAL 9002 in the schedule */, WST: [/./, 7040], TEL: [/./, 7047] };
function doorRal(it, code) { const m = /type\s+([A-Z]+)-?(\d+)/.exec(it.info || ''), t = m ? m[1] + m[2] : it.ty === 'ADR' ? '?' : '', d = DOORS[code]; return d && t && d[0].test(t) && !(d[2] && d[2].test(it.id)) ? d[1] : 9002; }
function finishOf(code, name) { const T = ROOMS[code]; if (!T) return null; for (const [r, f] of T) if (!r || r.test(name || '')) return f; return null; }

/* ---------- shader ---------- */
const VERT = `
attribute vec4 rn; attribute vec4 rc; varying vec3 vP; varying vec3 vN; varying vec3 vC; flat varying int vK; flat varying int vM; uniform float uGl;
void main(){ vec4 p=vec4(position,1.); vN=rn.xyz;
  #ifdef USE_INSTANCING
  p=instanceMatrix*p; vN=mat3(instanceMatrix)*vN;
  #endif
  vP=p.xyz; vC=rc.rgb; vK=int(rn.w*127.+.5); vM=int(rc.w*255.+.5);
  gl_Position=projectionMatrix*viewMatrix*p; bool g=vK==${K.GLASS}; if(vK==${K.HIDE}||g!=(uGl>.5)) gl_Position=vec4(2.,2.,2.,1.); }`;
// the light of the fixtures (lamps.js) in GLSL: LAMPU and LAMPO are also used by the steel shader of m3d.js (api.lamps)
const LAMPU = `uniform sampler3D uLA0; uniform sampler3D uLB0; uniform sampler3D uLA1; uniform sampler3D uLB1; uniform sampler3D uLC0; uniform sampler3D uLC1; uniform vec3 uLO[2]; uniform vec3 uLZ[2]; uniform vec2 uLW; uniform int uLM[2]; uniform vec3 uLE; uniform sampler2D uOG; uniform sampler2D uOL; uniform vec4 uOB; vec3 gP; vec3 lT=vec3(1.);
void tint(vec4 t,vec3 N){ vec2 c=mix(vec2(1.),mix(t.zw,t.xy,N.y*.5+.5)*2.,.28); /* the eye takes most of an even tint for white */ lT=vec3(c.x,(1.-.2126*c.x-.0722*c.y)/.7152,c.y); }`;   // gP: the point where the light is taken, vP or beside it
const LAMPO = `// brightness of lit surfaces: true ratios up to the light of a bright room, then a soft end instead of a burnt patch
float soft(float v){ return v<.8?v:.8+.45*(1.-exp((.8-v)/.45)); }
// fixtures outside, after dark: up to eight for each square of the site, added up here. axis: xyz and the way they shine: 0 one beam, 1 two beams back to back, 2 a ring of beams round a mast; then candela, exponent, tilt
float outside(vec3 N){ vec2 g=(gP.xz-uOB.xy)*uOB.z; ivec2 S=textureSize(uOG,0); if(g.x<0.||g.y<0.||g.x*2.>=float(S.x)||g.y>=float(S.y)) return 0.; float e=0.;
  for(int k=0;k<2;k++){ vec4 I=texelFetch(uOG,ivec2(int(g.x)*2+k,int(g.y)),0); for(int j=0;j<4;j++){ int i=int(I[j]+.5)-1; if(i<0) return e; ivec2 q=ivec2((i&63)*3,i>>6); vec4 a=texelFetch(uOL,q,0), b=texelFetch(uOL,q+ivec2(1,0),0), c=texelFetch(uOL,q+ivec2(2,0),0);
      vec3 L=gP-a.xyz; float d2=dot(L,L)+.02; if(d2>a.w*a.w) continue; L/=sqrt(d2); float nl=-dot(N,L); if(nl<=0.) continue; float t=b.w<.5?dot(b.xyz,L):(b.w<1.5?abs(dot(b.xz,L.xz)):length(L.xz))*c.z-L.y*c.w; if(t<=0.) continue; float f=d2/(a.w*a.w); f=1.-f*f; e+=c.x*pow(t,c.y)*nl/d2*f*f; } } return e; }
`;
// the light outdoors that does not come straight from sun or lamp (world.js): a box of points around the viewer, N x N x K, in TX x TY tiles of one picture; heights of the layers: LOW + TOP (k / 23)^2 metres. world(): the light at vP on a face looking to N, or the even light e where there is no box
const BOX = { N: 128, K: 24, TX: 6, TY: 4, TOP: 40, LOW: 0.15 };
const WORLD = `const vec3 SKYC=vec3(.57,.64,.735), GNDC=vec3(.52,.46,.37), SUNC=vec3(1.05,.96,.82)*.80;   // light of the sky, light from the ground where there is no box, sun: a little stronger and warmer than without the simulation, as the shade is worked out
uniform sampler2D uWA; uniform sampler2D uWB; uniform vec4 uWa; uniform vec4 uWb; uniform vec3 uWk;
vec3 wbox(sampler2D T,vec4 B,vec3 N,vec3 e){ vec3 q=gP+N*.6/B.z; vec2 g=(q.xz-B.xy)*B.z; vec2 r=min(g,${BOX.N}.-g); float w=smoothstep(1.,9.,min(r.x,r.y)); if(w<=0.) return e;
  float l=min(sqrt(max(q.y-${BOX.LOW},0.)/${BOX.TOP}.)*${BOX.K - 1}.,${BOX.K - 1}.-.001), k=floor(l); w*=1.-smoothstep(${(BOX.TOP * 0.8).toFixed(1)},${BOX.TOP}.,q.y); g=clamp(g,.5,${BOX.N}.-.5);
  vec2 S=1./vec2(${BOX.N * BOX.TX}.,${BOX.N * BOX.TY * 3}.), a=(vec2(mod(k,${BOX.TX}.),floor(k/${BOX.TX}.))*${BOX.N}.+g)*S, b=(vec2(mod(k+1.,${BOX.TX}.),floor((k+1.)/${BOX.TX}.))*${BOX.N}.+g)*S; vec4 n=vec4(1.,N); vec3 o;
  o.r=dot(mix(textureLod(T,a,0.),textureLod(T,b,0.),l-k),n); a.y+=1./3.; b.y+=1./3.; o.g=dot(mix(textureLod(T,a,0.),textureLod(T,b,0.),l-k),n); a.y+=1./3.; b.y+=1./3.; o.b=dot(mix(textureLod(T,a,0.),textureLod(T,b,0.),l-k),n);
  return mix(e,max(o,vec3(.004))*uWk,w); }
vec3 world(vec3 N,vec3 e){ if(uWb.w<=0.) return uWa.w<=0.?e:mix(e,wbox(uWA,uWa,N,e),uWa.w); return mix(uWa.w<=0.?e:wbox(uWA,uWa,N,e),wbox(uWB,uWb,N,e),uWb.w); }`;
// steel frames (m3d.js) know no rooms: inside a light map with light on its cells they stand in the building, elsewhere in the open
const LAMPS = `#ifdef SIM
precision highp sampler3D;
${LAMPU}
${LAMPO}
${WORLD}
uniform float uRf[12];
vec2 lamps(vec3 N){ for(int i=0;i<2;i++){ float w=i==0?uLW.x:uLW.y; if(w<=0.) continue; vec3 g=(gP+N*.2-uLO[i])*uLZ[i]; if(g.x<0.||g.y<-.05||g.z<0.||g.x>1.||g.y>1.6||g.z>1.) continue; vec4 a, b; if(i==0){ a=textureLod(uLA0,g.xzy,0.); b=textureLod(uLB0,g.xzy,0.); } else { a=textureLod(uLA1,g.xzy,0.); b=textureLod(uLB1,g.xzy,0.); }
  if(b.z<.004||uLM[i]>=0&&vP.y>uRf[uLM[i]]&&b.w<.5*b.z) continue; tint(i==0?textureLod(uLC0,g.xzy,0.):textureLod(uLC1,g.xzy,0.),N); vec3 n=N*N; return vec2((n.x*(N.x>0.?a.x:a.y)+n.z*(N.z>0.?a.z:a.w)+n.y*(N.y>0.?b.x:b.y))/b.z,w); } return vec2(0.); }
#endif
`;
const FRAG = `
precision highp float; precision highp int; precision highp sampler2DShadow; precision highp sampler3D;
varying vec3 vP; varying vec3 vN; varying vec3 vC; flat varying int vK; flat varying int vM;
uniform sampler2D uNo; uniform sampler2D uMap; uniform sampler2D uPal; uniform vec4 uMR[12]; uniform vec2 uMS[12]; uniform sampler2DShadow uSh; uniform mat4 uSM; uniform float uSO; uniform float uSt;
uniform vec3 uS; uniform float uA; uniform float uGl; uniform float uBare; uniform float uHz; uniform float uR; uniform float uAH; uniform vec3 uSc; uniform vec3 uAm; uniform vec3 uHc; uniform float uRf[12];
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
// a joint line of half width w every p metres, fading to its average when it gets thinner than a pixel
float ln(float x,float p,float w,float f){ float d=abs(fract(x/p-.5)-.5)*p, e=f*.7+1e-5, a=1.-smoothstep(w-e,w+e,d); return mix(a*min(1.,w/e*1.2+.02),min(1.,2.*w/p),smoothstep(.25,.6,f/p)); }
float grid(vec2 u,vec2 p,float w,vec2 f){ return max(ln(u.x,p.x,w,f.x),ln(u.y,p.y,w,f.y)); }
const vec2 PD[8]=vec2[8](vec2(-.9,-.4),vec2(.4,-.9),vec2(.9,.4),vec2(-.4,.9),vec2(-1.9,.8),vec2(-.8,-1.9),vec2(1.9,-.8),vec2(.8,1.9));
float shd(vec3 p){ if(uSO<.5) return 1.; vec3 q=(uSM*vec4(p,1.)).xyz; if(q.x<.002||q.y<.002||q.x>.998||q.y>.998||q.z>1.) return 1.;
  float s=0.; for(int i=0;i<8;i++) s+=textureLod(uSh,vec3(q.xy+uSt*PD[i],q.z),0.);
  vec2 e=min(q.xy,1.-q.xy); return mix(1.,s*.125,smoothstep(.002,.04,min(e.x,e.y))); }
#ifdef SIM   // the light simulation is on
${LAMPU}
// light of the fixtures (lamps.js), lux on this face: x, and how much of the picture it makes: y (0: no light map here). in: a surface of a room; what only stands in one (m 15) is asked for in the room map
vec2 lamps(vec3 N,bool rm,int m){ for(int i=0;i<2;i++){ float w=i==0?uLW.x:uLW.y; if(w<=0.) continue; vec3 p=gP+N*.2, g=(p-uLO[i])*uLZ[i]; if(g.x<0.||g.y<-.05||g.z<0.||g.x>1.||g.y>1.6||g.z>1.) continue; int k=uLM[i]; bool hi=false;
    if(k>=0){ vec2 q=clamp((p.xz-uMR[k].xy)*10.,vec2(.5),uMS[k]-.5), T=vec2(2048.,uAH), b=(q+uMR[k].zw)/T;
      hi=!rm&&vP.y>uRf[k]; if(hi&&N.y>.5) return vec2(0.); if(!rm||m==15){ if(texelFetch(uPal,ivec2(int(texelFetch(uMap,ivec2(q+uMR[k].zw),0).r*255.+.5)&127,5),0).r<.5) return vec2(0.); }
      float d=textureLod(uMap,b,0.).g*1.275; if(d<.19){ vec2 e=1.5/T, G=vec2(textureLod(uMap,b+vec2(e.x,0.),0.).g-textureLod(uMap,b-vec2(e.x,0.),0.).g,textureLod(uMap,b+vec2(0.,e.y),0.).g-textureLod(uMap,b-vec2(0.,e.y),0.).g); float l=length(G); if(l>.01){ p.xz+=G/l*(.2-d); g=(p-uLO[i])*uLZ[i]; } } }   // not nearer than 20 cm to a wall, else the light of the next room mixes in
    vec4 a, b; if(i==0){ a=textureLod(uLA0,g.xzy,0.); b=textureLod(uLB0,g.xzy,0.); } else { a=textureLod(uLA1,g.xzy,0.); b=textureLod(uLB1,g.xzy,0.); }
    if(hi&&b.w<.5*b.z) return vec2(0.);   // over the flat roof only halls have lamp light
    tint(i==0?textureLod(uLC0,g.xzy,0.):textureLod(uLC1,g.xzy,0.),N);
    vec3 n=N*N; return vec2((n.x*(N.x>0.?a.x:a.y)+n.z*(N.z>0.?a.z:a.w)+n.y*(N.y>0.?b.x:b.y))/max(b.z,1e-3),w); } return vec2(0.); }
${LAMPO}${WORLD}
#endif
void main(){
  #ifdef CUT0
  if(vP.y<-.004) discard;
  #endif
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP), c=vC; int k=vK, m=vM&15; bool inn=(vM&16)!=0, ew=(vM&32)!=0 /* an outside wall */; float dist=length(cameraPosition-vP), y=vP.y;
#ifdef TWO
  if(!gl_FrontFacing) N=-N;
#endif
  #ifdef SIM
  gP=vP;
  #endif
  vec2 u; if(abs(N.y)>.6) u=vP.xz; else { vec2 t=normalize(vec2(-N.z,N.x)); u=vec2(dot(vP.xz,t),y); }
  vec2 f=fwidth(u); vec4 n0=texture2D(uNo,u*1.7), n1=texture2D(uNo,u*.23), n2=texture2D(uNo,u*.031);
  float ao=1., gl=0.;
  // rooms: the finish comes from the room map, 16 cm out of the face, or a little further where that is still inside the wall (a lintel set back in a thick wall)
  if(k==${K.FLOOR}){ ivec2 q=clamp(ivec2(floor((vP.xz-uMR[m].xy)*10.)),ivec2(0),ivec2(uMS[m])-1); vec4 T=texelFetch(uPal,ivec2(int(texelFetch(uMap,q+ivec2(uMR[m].zw),0).r*255.+.5)&127,N.y<0.?4:6),0); c=T.rgb; k=int(T.a*255.+.5); }   // floor and ceiling of a room with a part that is finished in another way (PARTS)
  if(k==${K.ROOM}||k==${K.SOFFIT}||k==${K.DECK}||k==${K.FOOT}){
    bool ft=k==${K.FOOT} /* plinth beam or pedestal: it has the paint of the outside wall above it, from the ground up */, up=N.y>.6, dn=N.y<-.6, dk=k==${K.DECK} /* underside of a slab on steel deck */;
    if(uBare>.5||ft&&y<-.02){ k=dk?${K.CORR}:${K.CONC}; if(!dk&&!ft) c=vec3(.70,.685,.65); }
    else if(up){ k=${K.SCREED}; c=vec3(.62,.605,.57); inn=false; }
    else { int id=0; for(int i=1;i<5;i++){ ivec2 q=ivec2(floor((vP.xz+(dn?vec2(0.):N.xz*.16*float(i))-uMR[m].xy)*10.)); q=clamp(q,ivec2(0),ivec2(uMS[m])-1); int t=int(texelFetch(uMap,q+ivec2(uMR[m].zw),0).r*255.+.5);
        if(i==1||t<128) id=t&127; if(t<128||dn) break; }
      if(id==0) k=${K.PAINT};
      else { vec4 R=texelFetch(uPal,ivec2(id,5),0); if(R.b>0.&&y>R.g*255./20.-2.) id=int(R.b*255.+.5);   // above the roof: a column beside the parapet, or the room that stands on the roof
        vec4 L=texelFetch(uPal,ivec2(id,3),0)*255./20.-vec4(2.,2.,2.,0.); vec4 T; inn=texelFetch(uPal,ivec2(id,5),0).r>.5; float lo=inn?L.b:0., sk=texelFetch(uPal,ivec2(id,2),0).a*2.55; bool lim=L.g<10.74; /* the room has a false ceiling */ if(ew&&L.a>0.) L.r=0.;
        if(dn){ T=texelFetch(uPal,ivec2(id,4),0); if(inn&&lim&&y>L.g+.02) T=dk?vec4(vC,${K.CORR}./255.):vec4(.70,.685,.65,${K.CONC}./255.); }
        else if(inn&&lim&&y>L.g){ T=vec4(.80,.785,.75,${K.SCREED}./255.); }
        else if(inn&&y<lo+sk){ T=vec4(texelFetch(uPal,ivec2(id,2),0).rgb,${K.PAINT}./255.); gl=.3; }
        else if(y<L.r) T=texelFetch(uPal,ivec2(id,1),0); else T=texelFetch(uPal,ivec2(id,0),0);
        if(ft&&texelFetch(uPal,ivec2(id,5),0).a<.5){ T=vec4(vC,${K.CONC}./255.); inn=false; }
        c=T.rgb; k=int(T.a*255.+.5); if(!dn) ao=inn?mix(.80,1.,smoothstep(0.,.55,y-lo)):mix(.78,1.,smoothstep(-.1,.7,y)); } } }
  #ifdef SIM
  // the end faces of two pieces of a wall, seen through the joint between them, and the reveals of openings: the light of the side of the wall that the viewer is on
  if(m<12&&vK==${K.ROOM}&&abs(N.y)<.6){ ivec2 z=ivec2(uMR[m].zw), S=ivec2(uMS[m])-1; if(texelFetch(uMap,clamp(ivec2(floor((vP.xz+N.xz*.08-uMR[m].xy)*10.)),ivec2(0),S)+z,0).r>.5){ gP=vP+vec3(V.x,0.,V.z)/max(length(V.xz),.2)*.45; inn=texelFetch(uPal,ivec2(int(texelFetch(uMap,clamp(ivec2(floor((gP.xz-uMR[m].xy)*10.)),ivec2(0),S)+z,0).r*255.+.5)&127,5),0).r>.5; } }
  #endif
  if(k!=vK){} else if(inn&&m<12&&abs(N.y)>.6){ vec2 q=clamp((vP.xz-uMR[m].xy)*10.,vec2(.5),uMS[m]-.5); ao=mix(.74,1.,smoothstep(.02,.62,texture2D(uMap,(q+uMR[m].zw)/vec2(2048.,uAH)).g*1.275)); }
  float s=1.;
  if(k==${K.PAINT}) s+=(n0.g-.5)*.05+(n1.r-.5)*.05;
  else if(k==${K.TILE}){ vec2 p=vec2(.6); float g=grid(u,p,.0022,f), h=h2(floor(u/p)+7.); s+=(h-.5)*.07+(n1.r-.5)*.07+(n0.r-.5)*.05; c=mix(c,c*.60,g); gl=.5*(1.-g); }
  else if(k==${K.WTILE}){ vec2 p=vec2(.6,.3); /* 600 wide, 300 high (244602 sheet 10) */ float g=grid(u-vec2(0.,.3),p,.0016,f), h=h2(floor(u/p)+3.); s+=(h-.5)*.035; c=mix(c,c*.74,g); gl=.6*(1.-g); }
  else if(k==${K.EPOXY}){ s+=(n2.r-.5)*.05+(n1.r-.5)*.03; gl=.75; }
  else if(k==${K.VINYL}){ s+=(n0.a-.5)*.10*(1.-smoothstep(.002,.02,f.x))+(n1.r-.5)*.03; gl=.35; }
  else if(k==${K.RAISED}){ s+=(n0.a-.5)*.14*(1.-smoothstep(.002,.02,f.x))+(h2(floor(u/.6))-.5)*.03; gl=.3; }
  else if(k==${K.CARPET}) s+=(n0.g-.5)*.55*(1.-smoothstep(.004,.03,f.x))+(n1.r-.5)*.12;
  else if(k==${K.MINERAL}) s+=-(1.-smoothstep(.18,.34,n0.a))*.22*(1.-smoothstep(.002,.012,f.x));
  else if(k==${K.PERF}){ vec2 d=fract(u/.018)-.5; float o=1.-smoothstep(.16,.30,length(d)); s-=mix(o*.45,.06,smoothstep(.12,.45,f.x/.018)); gl=.25; }
  else if(k==${K.STONE}){ float q=1.-smoothstep(.01,.12,f.x); s+=(n0.g-.5)*.26*q+(n0.a-.5)*.16*q+(n1.r-.5)*.08+(n2.r-.5)*.05; }
  else if(k==${K.RIB}){ float up=abs(N.y)>.6?(abs(N.x)>abs(N.z)?vP.z:vP.x):u.x, fx=fwidth(up), x=fract(up/.25), e=fx/.25*.7+.03; float a=smoothstep(.10-e,.10+e,x)-smoothstep(.24-e,.24+e,x), b=smoothstep(.55-e,.55+e,x)-smoothstep(.69-e,.69+e,x); float q=1.-smoothstep(.2,.7,fx/.25); s+=(a*.13-b*.22)*q-.02+(n2.r-.5)*.04-ln(up,1.,.004,fx)*.25; gl=.35; }
  else if(k==${K.CORR}){ float up=abs(N.y)>.6?(abs(N.x)>abs(N.z)?vP.z:vP.x):u.x, fx=fwidth(up); s+=cos(up*6.2832/.076)*.20*(1.-smoothstep(.2,.6,fx/.076))+(h2(floor(vec2(up/.76,3.)))-.5)*.06+(n1.r-.5)*.08-ln(up,.76,.004,fx)*.2; gl=.45; }
  else if(k==${K.PANEL}){ s+=(n2.r-.5)*.03-ln(u.x,1.,.004,f.x)*.28; gl=.4; }
  else if(k==${K.CONC}){ s+=(n1.r-.5)*.17+(n2.r-.5)*.10+(n0.g-.5)*.07; s-=max(ln(u.x,1.22,.004,f.x),ln(u.y,2.44,.004,f.y))*.10; }
  else if(k==${K.SCREED}) s+=(n1.r-.5)*.18+(n2.r-.5)*.10+(n0.g-.5)*.10;
  else if(k==${K.PAVER}){ vec2 p=vec2(.4); float g=grid(u,p,.005,f); s+=(h2(floor(u/p))-.5)*.13+(n2.r-.5)*.12+(n0.g-.5)*.08; c=mix(c,c*.52,g); }
  else if(k==${K.GRAVEL}) s+=(n0.b-.5)*.9*(1.-smoothstep(.01,.08,f.x))+(n1.r-.5)*.2;
  else if(k==${K.GALV}){ s+=(h2(floor(u/.05+n1.rg*2.))-.5)*.09*(1.-smoothstep(.2,.8,f.x/.05))+(n1.r-.5)*.05; gl=.4; }
  else if(k==${K.STEEL}) gl=.45;
  else if(k==${K.GRES}){ vec2 p=vec2(.24,.115); float r=floor(u.y/p.y), g=max(ln(u.x+mod(r,2.)*.12,p.x,.004,f.x),ln(u.y,p.y,.004,f.y)); s+=(h2(vec2(floor((u.x+mod(r,2.)*.12)/p.x),r))-.5)*.12; c=mix(c,vec3(.42,.40,.37),g); gl=.3*(1.-g); }
  else if(k==${K.SAND}) s+=(n2.r-.5)*.16+(texture2D(uNo,u*.0043).r-.5)*.14+(n1.r-.5)*.08+(n0.b-.5)*.22*(1.-smoothstep(.01,.10,f.x));
  else if(k==${K.ASPH}) s+=(n0.g-.5)*.5*(1.-smoothstep(.006,.05,f.x))+(n2.r-.5)*.14+(n1.r-.5)*.08;
  else if(k==${K.WOOD}){ vec2 w=vec2(u.x*.9,u.y*9.); s+=(texture2D(uNo,w).r-.5)*.30+(n0.g-.5)*.06; gl=.25; }
  else if(k==${K.FABRIC}) s+=(n0.g-.5)*.30*(1.-smoothstep(.004,.03,f.x))+(n1.r-.5)*.06;
  else if(k==${K.EARTH}) s+=(n1.r-.5)*.3+(n0.b-.5)*.3;
  else if(k==${K.GRASS}){ float q=1.-smoothstep(.01,.09,f.x); vec4 nb=texture2D(uNo,u*vec2(5.3,3.1)); s+=(n2.r-.5)*.30+(n1.r-.5)*.26+((nb.g-.5)*.75+(n0.b-.5)*.35)*q; c=mix(c,vec3(.56,.55,.30),clamp((texture2D(uNo,u*.071).r-.55)*1.1,0.,.35)); }
  #ifdef LEAVES
  else if(k==${K.LEAF}){ vec4 a=texture2D(uNo,u*.33), b=texture2D(uNo,u*.95+.3); float q=1.-smoothstep(.04,.22,max(f.x,f.y)), e=1.-abs(dot(N,V)); if(a.r*.5+b.b*.6<(.30+.34*e*e)*q) discard;
    if(c.r>c.g) c=mix(vec3(.31,.47,.24),c,smoothstep(.30,.50,b.b*.6+a.g*.15+a.r*.25));   // bougainvillea: flowers between green leaves
    N=normalize(N*.6+(vec3(b.r,a.g,b.g)-.5)*1.5*q+vec3(0.,.25,0.)); s+=(b.b-.5)*.95*q+(a.r-.5)*.55+(h2(floor(vP.xz*.21))-.5)*.10; }
  #endif
  else if(k==${K.BLOCK}){ /* interlock tiles 200 x 100 mm in pairs, turned every 200 mm as the hatch of the drawing shows */ vec2 p=vec2(.2), z=floor(u/p); float o=mod(z.x+z.y,2.); vec2 t=o<.5?vec2(.2,.1):vec2(.1,.2); float g=grid(u,t,.0035,f); s+=(h2(floor(u/t)+o*31.)-.5)*.20*(1.-smoothstep(.03,.16,f.x))+(n2.r-.5)*.12+(n1.r-.5)*.08+(n0.g-.5)*.10; float gg=ln(u.x,4.,.05,f.x); c=mix(c,c*.55,g*.85); }
  else if(k==${K.BANDS}){ float w=fwidth(y)*.7+1e-4, b=smoothstep(.25-w/.26,.25+w/.26,abs(fract((y-.92)/.26)-.5)); c=mix(vec3(.08),c,b); gl=.45; }
  // light: sun with shadows, sky from above, sand glow from below; rooms get an even lamp light. uSc, uAm, uHc: the sunlight, sky light and haze of the hour (sky.js), 1 and the colour of the day in the default light
  float nl=dot(N,uS), su=nl>0.?nl*shd(vP+N*(.05+.35*uSt*uR)):0.; vec3 L, am=uAm; vec2 lx=vec2(0.); float oc=1.;
  #ifdef SIM
  if(uLE.x>0.) lx=lamps(N,inn,m);
  #endif
  // when the daylight goes, doors, frames and other things that stand in a room (under the roof uRf of building i, in a cell of a room) keep its lamp light, and furniture out on a terrace (made as room things, m 15) loses it
  bool pat=false, room=lx.y>0.; if(uAm.g<.995&&lx.y<.5&&(!inn||m==15)){ pat=true; vec3 q=vP+N*.2; for(int i=0;i<12;i++){ vec2 g=(q.xz-uMR[i].xy)*10.; if(g.x<0.||g.y<0.||g.x>=uMS[i].x||g.y>=uMS[i].y) continue; bool rm=y<uRf[i]&&texelFetch(uPal,ivec2(int(texelFetch(uMap,ivec2(g)+ivec2(uMR[i].zw),0).r*255.+.5)&127,5),0).r>.5; if(rm){ am=vec3(1.); pat=false; room=true; } break; } }
  if(k==${K.HOLD}) L=vec3(.62+.3*max(nl,0.))*(inn?vec3(1.):am);
  else if(inn) L=(vec3(.84,.835,.82)+.05*N.x+.035*N.z+(N.y<-.5?.08:0.))*ao*(pat?uAm:vec3(1.))+vec3(.24,.225,.195)*su*uSc;
  else { vec3 e=mix(vec3(.46,.43,.39),vec3(.56,.61,.69),N.y*.5+.5)*am, sn=vec3(1.02,.95,.84)*.62;
    #ifdef SIM
    if(!room){ sn=SUNC; e=mix(GNDC,SKYC,N.y*.5+.5)*am; vec3 g=world(N,e); oc=min(1.,dot(g,vec3(1.))/dot(e,vec3(1.))); e=g; if(uLE.y>0.) e+=vec3(1.,.965,.90)*soft(outside(N)*uLE.y); }
    #endif
    L=e*ao+sn*su*uSc; }
  #ifdef SIM
  if(lx.y>0.) L=mix(L,lT*soft(lx.x*uLE.x)*mix(1.,ao,.6)+SUNC*2.4*su*uSc /* a patch of sun on the floor of a room is many times brighter than the lamps make it */,lx.y);
  float lf=uLE.z;
  #else
  float lf=1.;
  #endif
  vec3 o=lin(c)*max(s,.05)*L; float fr=pow(1.-max(dot(N,V),0.),5.); if(k==${K.LAMP}) o=mix(o,lin(c),inn||room?1.:lf);   // lamp faces outside are off by day
  // glass: what is behind it shows through. From a room (inn) it is almost clear, with a faint picture of the room at a flat angle; from outside it is a little darker and mirrors the sky and the sun
  if(uGl>.5){ vec3 r=reflect(-V,N); if(inn) gl_FragColor=vec4(mix(lin(vec3(.60,.74,.76)),lin(vec3(.75,.74,.71)),fr),.07+.45*fr);
    else { vec3 sk=mix(vec3(.62,.66,.68),mix(vec3(.72,.80,.87),vec3(.34,.52,.78),clamp(r.y,0.,1.)),smoothstep(-.03,.05,r.y)); float su2=pow(max(dot(r,uS),0.),220.)*step(.01,su); gl_FragColor=vec4(mix(mix(vec3(.055,.085,.095),lin(sk),.35+.6*fr)*uAm,min(uSc,vec3(1.)),su2),max(mix(.40,.88,fr),su2*.9)); } }
  else { if(gl>0.){ vec3 r=reflect(-V,N); vec3 sk=inn?vec3(.75,.74,.71):mix(vec3(.55,.52,.46),vec3(.62,.72,.84),smoothstep(-.1,.3,r.y)); o+=lin(sk)*gl*(.02+.45*fr)*(inn?vec3(lx.y>0.?.2+.7*L.g:.8):am*oc); if(!inn) o+=vec3(.22)*gl*pow(max(dot(r,uS),0.),40.)*step(.01,su)*uSc; }
    gl_FragColor=vec4(o,uA); }
  if(uHz>0.) gl_FragColor.rgb=mix(gl_FragColor.rgb,uHc,(1.-exp(-dist*dist*uHz))*.75);
  #ifdef SIM
  if(uGl<.5) gl_FragColor.rgb=mix(gl_FragColor.rgb,.8+.25*(1.-exp((.8-gl_FragColor.rgb)/.25)),step(.8,gl_FragColor.rgb));
  #endif
  gl_FragColor.rgb=min(gl_FragColor.rgb,vec3(1.));
  #include <colorspace_fragment>
}`;
const SKYV = `varying vec3 vD; uniform mat4 uIP; uniform mat4 uCW; void main(){ vec4 a=uIP*vec4(position.xy,1.,1.); vD=(uCW*vec4(a.xyz/a.w,0.)).xyz; gl_Position=vec4(position.xy,.99999,1.); }`;
const SKYF = `precision highp float; varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 h=vec3(.80,.86,.91); vec3 c=d.y>0.?mix(h,vec3(.40,.60,.84),pow(clamp(d.y,0.,1.),.55)):mix(h,vec3(.78,.735,.64),smoothstep(0.,.06,-d.y)); gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
  #include <colorspace_fragment>
}`;

/* ================================================================================================================================== */
// H: what m3d.js hands over: {THREE, A, D, B, M, REC, ctx, scene, renderer, cam, camera, wk, bldLevels, Buf, emit, box, E0, N0, inval, cull, unshare, say, root}
export function createReal(H) {
  const { THREE, A, D, B, M, REC, ctx, scene, renderer, cam, camera, wk, bldLevels, Buf, emit, box, E0, N0, inval, cull, unshare, say, root } = H;
  const t0 = performance.now();
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

  /* ----- room map: one byte per 10 cm cell = finish number, plus 128 for a cell inside a wall or an opening; palette: one column per finish ----- */
  const C = 0.1, MAPS = [], IX = new Map(), FIN = [null], KEY = new Map();
  const enc = z => Math.max(0, Math.min(255, Math.round((z - 98) * 20)));
  function fin(o) { const k = JSON.stringify(o); let i = KEY.get(k); if (i == null) { i = FIN.length; if (i > 254) return 0; FIN.push(o); KEY.set(k, i); } return i; }
  const stages = it => (D.asq && it.sq != null ? D.asq[it.sq] : it.st) || [];
  function roomFin(it, code, H0, f0, open) { const f = f0 || finishOf(code, it.nm), LBn = ((D.lv3 || {}).b || {})[it.bn] || {}, fc = stages(it).includes('False Ceiling'), cl = it.ca ? Math.max(...it.ca.map(c => c[1])) : it.cz != null ? +it.cz : LBn.cl != null ? +LBn.cl : H0.ffl + 3; return fin({ w: f.w, d: f.d || null, sk: f.sk, ce: f.ce, fl: H0.ffl, top: fc ? cl + 0.1 : 0, i: f.o ? 0 : 1, ...(f.pw ? { pw: 1 } : {}), ...(PARTS[it.id] ? { fk: f.fl } : {}), ...(LBn.par && H0.top && !open ? { rt: H0.top + 0.05, ro: outFin(code) } : {}) }); }   // rt, ro: above the roof of a building with a parapet the finish of the outside goes on; open: a room that is not under that roof (garage of the Fire Station)
  function outFin(code) { const o = OUT[code]; return fin({ w: o.w, d: o.d || null, sk: o.w[1], ce: o.w, fl: 100, top: 0, i: 0, x: 1 }); }
  function fill(m, rings, id) { const { x0, y0, w, h, a } = m; let lo = 1e9, hi = -1e9; for (const r of rings) for (const p of r) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    // rows run with world z = -(N - N0): row 0 is the north edge
    for (let j = Math.max(0, Math.floor((y0 - hi) / C)); j < h && j <= Math.ceil((y0 - lo) / C); j++) { const n = y0 - (j + 0.5) * C, xs = []; for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const p = r[i], q = r[k]; if ((p[1] > n) !== (q[1] > n)) xs.push(p[0] + (n - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }
      xs.sort((u, v) => u - v); for (let i = 0; i + 1 < xs.length; i += 2) { const s = Math.max(0, Math.ceil((xs[i] - x0) / C - 0.5)), e = Math.min(w, Math.ceil((xs[i + 1] - x0) / C - 0.5)); if (e > s) a.fill(id, j * w + s, j * w + e); } } }
  function addMap(key, bb, out, def, ol) { const x0 = bb[0] - 1.2, y0 = bb[3] + 1.2, w = Math.ceil((bb[2] + 1.2 - x0) / C), h = Math.ceil((y0 - bb[1] + 1.2) / C), m = { x0, y0, w, h, a: new Uint8Array(w * h).fill(out), out }; if (def) fill(m, ol, def); IX.set(key, MAPS.length); MAPS.push(m); return m; }
  // cells(m, rings)(fn): fn(cell, east, north) for the cells in the box around the rings. covered: 1 for the cells under the concrete roof slabs, the 100 mm joints between them included
  const cells = (m, rings) => { const q = box(rings.flat()), i0 = Math.max(0, Math.floor((q[0] - m.x0) / C) - 1), i1 = Math.min(m.w - 1, Math.ceil((q[2] - m.x0) / C) + 1), j0 = Math.max(0, Math.floor((m.y0 - q[3]) / C) - 1), j1 = Math.min(m.h - 1, Math.ceil((m.y0 - q[1]) / C) + 1); return fn => { for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * m.w + i, m.x0 + (i + 0.5) * C, m.y0 - (j + 0.5) * C); }; };
  function covered(m, slabs) { if (!slabs.length) return null; const { w, h } = m, a = new Uint8Array(w * h); for (const r of slabs) fill({ ...m, a }, [r], 1); const close = (n, len, at) => { for (let j = 0; j < n; j++) for (let i = 1, last = -9; i < len; i++) if (a[at(j, i)]) { if (i - last > 1 && i - last < 5) for (let k = last + 1; k < i; k++) a[at(j, k)] = 1; last = i; } }; close(h, w, (j, i) => j * w + i); close(w, h, (i, j) => j * w + i); return a; }
  // the cells inside the walls (255 while the map is made) take the nearest room or the outside, so the edges of a wall, a window reveal and a column that stands proud of the wall
  // are finished like the side they are on. m.d: distance to the nearest wall in 5 mm steps, for the soft darkening of floors and ceilings along the walls
  function far(m, hit) { const { w, h, a } = m, n = w * h, d = new Uint16Array(n).fill(60000); for (let i = 0; i < n; i++) if (a[i] === hit) d[i] = 0;
    for (let j = 0, i = 0; j < h; j++) for (let x = 0; x < w; x++, i++) { let v = d[i]; if (!v) continue; if (x) v = Math.min(v, d[i - 1] + 20); if (j) { v = Math.min(v, d[i - w] + 20); if (x) v = Math.min(v, d[i - w - 1] + 28); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 28); } d[i] = v; }
    for (let j = h - 1, i = n - 1; j >= 0; j--) for (let x = w - 1; x >= 0; x--, i--) { let v = d[i]; if (!v) continue; if (x < w - 1) v = Math.min(v, d[i + 1] + 20); if (j < h - 1) { v = Math.min(v, d[i + w] + 20); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 28); if (x) v = Math.min(v, d[i + w - 1] + 28); } d[i] = v; } return d; }
  function settle(m, def) { const { w, h, a } = m, n = w * h; if (def) { const o = far(m, m.out); for (let i = 0; i < n; i++) if (a[i] === def && o[i] < 120) a[i] = 255; } /* the strip along the outline that no room covers is wall too */ const d = far(m, 255);
    m.d = new Uint8Array(n); for (let i = 0; i < n; i++) m.d[i] = Math.min(255, d[i]);
    if (m.op) for (const r of m.op) fill(m, [[[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]], 255); m.in = a.map(v => v === 255 ? 128 : 0);
    const nb = i => { const x = i % w; if (x && a[i - 1] !== 255) return a[i - 1]; if (x < w - 1 && a[i + 1] !== 255) return a[i + 1]; if (i >= w && a[i - w] !== 255) return a[i - w]; if (i < n - w && a[i + w] !== 255) return a[i + w]; return 0; };
    // m.pre: the rooms go first by so many cells, where the outside wall is only low masonry and the strip under the cladding is seen from the room
    for (let k = 0; k < (m.pre || 0); k++) { const g = []; for (let i = w; i < n - w; i++) if (a[i] === 255) { const v = [i - 1, i + 1, i - w, i + w].map(q => a[q]).find(q => q !== 255 && q !== m.out); if (v) g.push(i, v); } for (let q = 0; q < g.length; q += 2) a[g[q]] = g[q + 1]; }
    let ring = []; for (let i = 0; i < n; i++) if (a[i] === 255) { const v = nb(i); if (v) ring.push(i, v); }
    while (ring.length) { for (let k = 0; k < ring.length; k += 2) if (a[ring[k]] === 255) { a[ring[k]] = ring[k + 1]; } const nx = []; for (let k = 0; k < ring.length; k += 2) { const i = ring[k], x = i % w, v = a[i]; for (const o of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (o >= 0 && o < n && a[o] === 255) nx.push(o, v); } ring = nx; }
    for (let i = 0; i < n; i++) if (a[i] === 255) a[i] = m.out; }
  for (const b of D.arch || []) { const code = codeOf(b.name); if (!code || !(b.ol || []).length) continue; const H0 = bldLevels(b), ol = b.ol, m = addMap(code, box(ol.flat()), outFin(code), roomFin({ bn: b.name, nm: '', sq: null, st: [] }, code, H0, ROOMS[code][ROOMS[code].length - 1][1]), ol);
    for (const r of [...(b.w || []), ...(b.c || []), ...A.items.filter(i => i.rw && i.bn === b.name).flatMap(i => i.g.filter(g => g.k === 'p').map(g => g.p))]) fill(m, [r], 255); m.op = A.items.filter(i => i.op && i.bn === b.name).flatMap(i => i.op);
    const rooms = A.items.filter(i => i.ty === 'ARM' && i.bn === b.name && i.g && i.g.length).map(i => ({ i, r: i.g.filter(g => g.k === 'p').map(g => g.p) })).filter(x => x.r.length), cov = covered(m, OUT[code].rf ? [] : A.items.filter(i => i.ty === 'SLB' && !i.z && i.bn === b.name).flatMap(i => i.g.filter(g => g.k === 'p').map(g => g.p)));
    for (const x of rooms) { if (!cov) { fill(m, x.r, roomFin(x.i, code, H0)); continue; }
      // a room under the concrete roof ends at the edge of the roof slab. The outlines of some open stores were traced a little further, and the outside of the beam over their opening then took the paint of the room
      fill(m, x.r, 254); let u = 0, v = 0; const c = cells(m, x.r); c(i => { if (m.a[i] === 254) cov[i] ? u++ : v++; }); const id = roomFin(x.i, code, H0, null, u < v); c(i => { if (m.a[i] === 254) m.a[i] = u < v || cov[i] ? id : m.out; }); }
    for (const x of rooms) if (PARTS[x.i.id]) { const [nm, e0, n0, e1, n1] = PARTS[x.i.id], r = [[[e0, n0], [e1, n0], [e1, n1], [e0, n1]]], was = roomFin(x.i, code, H0), id = roomFin({ ...x.i, nm }, code, H0); cells(m, r)((i, e, n) => { if (m.a[i] === was && e > e0 && e < e1 && n > n0 && n < n1) m.a[i] = id; }); }
    // the room on the roof (HVAC stack room of Admin, 244601 sheet 6 no. 48: white paint, cement floor and skirting): inside it, above the roof of the rooms below, its own finish goes on
    for (const i of A.items) if (i.ty === 'AXT' && i.xk === 'room' && i.bn === b.name && code === 'ADM' && i.sol) { const w = P(9010), id = fin({ w, d: null, sk: '#b3aa9b', ce: w, fl: +i.sol[0].z[1], top: 0, i: 1 }), t = { ...m, a: new Uint8Array(m.a.length) }, r = [i.sol[0].r[0]]; for (const x of A.items) if (x.xk === 'partition' && x.bn === b.name && x.fg === i.fg) { const [e0, n0, e1, n1] = box(x.g.flatMap(g => g.p)); r.push([[e0, n0], [e1, n0], [e1, n1], [e0, n1]]); } /* and the shaft in its corner */ for (const x of r) fill(t, [x], 1); cells(m, r)(q => { const f = t.a[q] && m.a[q] !== 255 && FIN[m.a[q]]; if (f && f.ro) m.a[q] = fin({ ...f, ro: id }); }); }
    m.pre = code === 'WST' ? 3 : 0; settle(m, roomFin({ bn: b.name, nm: '', sq: null, st: [] }, code, H0, ROOMS[code][ROOMS[code].length - 1][1])); }
  { // Maintenance Workshop second floor: its own map, so its partitions take the finishes of the rooms up there and not of the rooms below
    const R = A.items.filter(i => i.ty === 'AXT' && i.xk === 'room' && /^MW-2F/.test(i.id) && i.sol && i.sol.length); if (R.length) { const all = R.flatMap(i => i.sol[0].r[0]), z = +R[0].sol[0].z[1], hall = finishOf('MW', 'HALL'), H0 = { ffl: z }, m = addMap('MW2', box(all), fin({ w: hall.w, d: null, sk: hall.sk, ce: hall.ce, fl: z, top: 0, i: 1 })); for (const i of A.items) if (i.xk === 'partition' && i.sol) for (const s of i.sol) fill(m, [s.r[0]], 255); for (const i of R) fill(m, [i.sol[0].r[0]], roomFin({ bn: i.bn, nm: i.nm, st: ['False Ceiling'], cz: 107.55 }, 'MW', H0)); settle(m); } }
  // pack the maps on shelves of one texture
  const AW = 2048; let ax = 0, ay = 0, sh = 0; for (const i of MAPS.map((_, i) => i).sort((a, b) => MAPS[b].h - MAPS[a].h)) { const m = MAPS[i]; if (ax + m.w > AW) { ax = 0; ay += sh; sh = 0; } m.ax = ax; m.ay = ay; ax += m.w; sh = Math.max(sh, m.h); } const AH = Math.max(1, ay + sh), AT = new Uint8Array(AW * AH * 2);
  for (const m of MAPS) for (let j = 0; j < m.h; j++) for (let i = 0, o = ((m.ay + j) * AW + m.ax) * 2, p = j * m.w; i < m.w; i++, p++) { AT[o++] = FIN.length < 128 ? m.a[p] | m.in[p] : m.a[p]; AT[o++] = m.d[p]; }
  const tex = (d, w, h, f, l) => { const t = new THREE.DataTexture(d, w, h, f, THREE.UnsignedByteType); t.minFilter = t.magFilter = l ? THREE.LinearFilter : THREE.NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const uRf = Array.from({ length: 12 }, () => 1e3); for (const b of D.arch || []) { const i = IX.get(codeOf(b.name)), h = bldLevels(b).top; if (i != null && h) uRf[i] = h - 100.3; }
  const uMR = [], uMS = []; for (let i = 0; i < 12; i++) { const m = MAPS[i]; uMR.push(m ? new THREE.Vector4(m.x0 - E0, -(m.y0 - N0), m.ax, m.ay) : new THREE.Vector4()); uMS.push(m ? new THREE.Vector2(m.w, m.h) : new THREE.Vector2(1, 1)); }
  const PT = new Uint8Array(256 * 7 * 4); FIN.forEach((f, i) => { if (!f) return; const put = (row, a, w) => { PT.set([...a, w], (row * 256 + i) * 4); }, d = f.d || f.w; put(0, hex(f.w[1]), f.w[0]); put(1, hex(d[1]), d[0]); put(2, hex(f.sk), 10); put(3, [f.d ? enc(f.d[2]) : 0, f.top ? enc(f.top) : 255, enc(f.fl)], f.pw ? 255 : 0); if (f.fk) put(6, hex(f.fk[1]), f.fk[0]); put(4, hex(f.ce[1]), f.ce[0]); put(5, [f.i ? 255 : 0, f.ro ? enc(f.rt) : 0, f.ro || 0], f.x ? 255 : 0); });
  const idAt = (m, e, n) => { const i = Math.floor((e - m.x0) / C), j = Math.floor((m.y0 - n) / C); return i < 0 || j < 0 || i >= m.w || j >= m.h ? m.out : m.a[j * m.w + i]; };

  /* ----- small generated noise: r soft clouds, g fine grain, b pebbles, a specks ----- */
  function noise() { const S = 256, d = new Uint8Array(S * S * 4); let seed = 1234567; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const lat = g => { const a = new Float32Array(g * g); for (let i = 0; i < a.length; i++) a[i] = rnd(); return (x, y) => { const u = x * g / S, v = y * g / S, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), q = (p, r) => a[(r % g) * g + (p % g)]; return (q(i, j) * (1 - sx) + q(i + 1, j) * sx) * (1 - sy) + (q(i, j + 1) * (1 - sx) + q(i + 1, j + 1) * sx) * sy; }; };
    const o = [lat(4), lat(8), lat(16), lat(32), lat(64)], gr = lat(128), pb = []; for (let i = 0; i < 576; i++) pb.push([(i % 24 + rnd()) / 24 * S, (Math.floor(i / 24) + rnd()) / 24 * S, rnd()]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; let v = 0, w = 0.5; for (const f of o) { v += f(x, y) * w; w *= 0.55; } v = (v / 1.05 - 0.5) * 1.9 + 0.5;
      const ci = Math.floor(x / S * 24), cj = Math.floor(y / S * 24); let b1 = 1e9, bv = 0; for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) { const p = pb[((cj + q + 24) % 24) * 24 + (ci + r + 24) % 24]; let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy); const e = dx * dx + dy * dy; if (e < b1) { b1 = e; bv = p[2]; } }
      d[i] = Math.max(0, Math.min(255, v * 255)); d[i + 1] = (gr(x, y) * 0.55 + rnd() * 0.45) * 255; d[i + 2] = Math.max(0, Math.min(255, (0.35 + bv * 0.65) * (1 - b1 / 110) * 255)); d[i + 3] = rnd() * 255; }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; }

  /* ----- materials ----- */
  const SUN = new THREE.Vector3(0.5, 0.8, 0.33).normalize(), full = A.full;
  // the picture of the shadows before there is one: on the Underground and Foundation tabs none is made, and without a depth texture here nothing at all is drawn when the app opens on one of them in this look
  const noSh = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); noSh.compareFunction = THREE.LessEqualCompare; noSh.minFilter = noSh.magFilter = THREE.LinearFilter; noSh.needsUpdate = true;
  const U = { uNo: { value: noise() }, uMap: { value: tex(AT, AW, AH, THREE.RGFormat, 1) }, uPal: { value: tex(PT, 256, 7, THREE.RGBAFormat) }, uMR: { value: uMR }, uMS: { value: uMS }, uSh: { value: noSh }, uSM: { value: new THREE.Matrix4() }, uSO: { value: 0 }, uSt: { value: 1 / 2048 }, uS: { value: SUN }, uBare: { value: 0 }, uHz: { value: 0 }, uR: { value: 180 }, uAH: { value: AH },
    uSc: { value: new THREE.Vector3(1, 1, 1) }, uAm: { value: new THREE.Vector3(1, 1, 1) }, uRf: { value: uRf }, uHc: { value: new THREE.Vector3(...[0.80, 0.84, 0.86].map(v => v ** 2.2)) } /* the light of the hour while walking, set by sky.js */ };
  const no3 = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1), noT = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType); no3.needsUpdate = noT.needsUpdate = true;   // light of the fixtures, filled by lamps.js: uLA, uLB maps of two buildings, uLO corner, uLZ 1 / size, uLW share in the picture, uLM number of the room map; uLE brightness of a lux inside, outside, lamp faces on; uOG, uOL, uOB fixtures outside
  Object.assign(U, { uLA0: { value: no3 }, uLB0: { value: no3 }, uLA1: { value: no3 }, uLB1: { value: no3 }, uLC0: { value: no3 }, uLC1: { value: no3 }, uLO: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uLZ: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uLW: { value: new THREE.Vector2() }, uLM: { value: [-1, -1] }, uLE: { value: new THREE.Vector3() }, uOG: { value: noT }, uOL: { value: noT }, uOB: { value: new THREE.Vector4(1e9, 1e9, 1, 0) }, uWA: { value: noT }, uWB: { value: noT }, uWa: { value: new THREE.Vector4() }, uWb: { value: new THREE.Vector4() }, uWk: { value: new THREE.Vector3(1, 1, 1) } });   // uWA, uWB: two boxes of world.js (the new one fades in), uWa, uWb: corner east and south, points per metre, share; uWk: the hour now against the hour they were made for
  let sim = true; try { sim = localStorage.getItem('gpp-sim') !== 'off'; } catch (_) { } const simM = [], simAdd = (...L) => { for (const m of L) { simM.push(m); if (sim) m.defines.SIM = 1; else delete m.defines.SIM; m.needsUpdate = true; } return L[0]; };   // the light simulation (switch in the button panel): the materials that take part
  function mat(o = {}) { const m = new THREE.ShaderMaterial({ ...(o.leaf || o.two || o.cut ? { defines: { [o.leaf ? 'LEAVES' : o.two ? 'TWO' : 'CUT0']: 1 } } : {}) /* the see-through gaps of leaves are cut in a shader of their own, so the other surfaces keep their early depth test; cut: nothing below the ground is drawn */, vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...U, uA: { value: o.a || 1 }, uGl: { value: o.glass ? 1 : 0 } }, transparent: !!(o.a || o.glass), depthWrite: !(o.a || o.glass), side: o.a ? THREE.DoubleSide : THREE.FrontSide }); /* glass: only the face of a pane that looks at the viewer; its far face, seen from behind, was a mirror that hid the outside */ if (o.po) { m.polygonOffset = true; m.polygonOffsetFactor = Math.max(0, o.po); m.polygonOffsetUnits = o.po * 8; } simAdd(m); /* in front: a fixed step only; a slope factor would pull the sides of beams seen from above through the slab over them */ return m; }
  // Roads, yards, tiles and grass are drawn before the sand and leave a mark (stencil 1) on their pixels; the sand is drawn only where there is no mark. So a surface that lies in the sand, or a few cm over it, is
  // always seen whole. All of them keep their true depth for everything that stands on them.
  const mark = m => Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }), unmarked = m => Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc });
  const base = mat(), glassM = mat({ glass: 1 }), RM = {}; for (const k in M) RM[k] = k === 'sc' ? mat({ po: -3 }) : k === 'sw' ? mat({ po: -1 }) : k === 'lt' || k === 'et' ? mat({ leaf: 1 }) : k === 'eq' || k === 'ew' ? mat({ two: 1 }) /* equipment and Early Works are also seen from the inside while walking (eqSide in m3d.js) */ : k === 'ls' ? mark(mat({ cut: 1, po: 1 })) /* landscaping ground; a step behind, so manhole covers flush with the tiles stay in front */ : k === 'sr' || k === 'at' ? mat({ po: -5 }) /* roofs in front of the beams and steel that end flush with them */ : base;

  /* ----- what each item is made of ----- */
  const spc = new Map(); function sp(k, c, m = 15, inn = 0) { const q = k + c + m + '/' + inn; let s = spc.get(q); if (!s) { const [r, g, b] = hex(c); s = { k, r, g, b, w: m | (inn ? 16 : 0) }; spc.set(q, s); } return s; }
  const mul = (c, f) => '#' + hex(c).map(v => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0')).join('');
  const fc = (side, top, bot) => ({ side, top: top || side, bot: bot || side });
  const pair = (a, m, inn) => sp(a[0], a[1], m, inn);
  const roofS = o => fc(sp(K.PAINT, RAL[o.rf]), sp(o.sg ? K.CORR : K.RIB, RAL[o.rf]), sp(o.sg ? K.CORR : K.PANEL, RAL[o.ri], 15, 1));
  // concrete kerb under the side sheeting of the Fire Station garage: grey RAL 7035 to the garage (244604 sheet 6, skirting), the paint of the building outside
  const kerbS = (o, m) => { const M0 = MAPS[m], a = sp(K.PAINT, RAL[7035], 15, 1); return !o || !M0 ? sp(K.CONC, CONCRETE) : (nx, ny, nz, x, y, z) => Math.abs(ny) < 0.7 && idAt(M0, x + E0 + nx * 0.45, -z + N0 - nz * 0.45) === M0.out ? pair(o.w) : a; };
  // ITR-1: finishing schedule on 243921 rev 02 sheet 5; it is not one of the buildings with a room map, so its rooms are given here
  function itr1(it, s, ty) { const ivory = sp(K.PAINT, RAL[1015], 15, 1), render = sp(K.PAINT, RAL[1014]), conc = sp(K.CONC, CONCRETE);
    const wall = (nx, ny, nz, x, y, z) => { const e = x + E0 + nx * 0.2, n = -z + N0 - nz * 0.2; return e < 2046 || e > 2075 || n < 1853.4 || n > 1881.3 ? render : ivory; }; switch (ty) {   // outer faces of the building: E 2046.0 to 2075.0, N 1853.4 to 1881.3
    case 'AEX': case 'PAR': return render;                                                                             // resin render, ivory RAL 1014
    case 'AWL': case 'COL': case 'BM': return wall;                                                                    // cement plaster, emulsion paint, light ivory RAL 1015
    case 'ADR': return sp(K.STEEL, mul(RAL[1024], s.f === 0.45 ? 0.5 : eqs(s.f)));                                     // steel, painted ochre yellow RAL 1024 (printed for the outside doors, the inner ones taken the same)
    case 'ARM': return /Battery/.test(it.nm) ? sp(K.TILE, RAL[1001], 15, 1) : /Cylinder|HVAC/.test(it.nm) ? sp(K.EPOXY, RAL[7035], 15, 1) : sp(K.RAISED, RAL[1001], 15, 1);
    case 'SLB': return fc(conc, sp(K.PAVER, '#bdb8ad'), ivory); case 'ARF': return fc(conc, sp(K.PAVER, '#bdb8ad')); } }
  // one spec per solid s of an item: {k,...} for every face, {side, top, bot}, or a function of the face normal and centre
  function specOf(it, s, X) { const { code, o, m } = X, ty = it.ty;
    // equipment, perimeter of the GRA, Early Works, evaporation ponds. mt: ground and concrete. turf: artificial grass, court and line: playing fields of the camp. fi: finish of the part, see EQF
    if (ty === 'EQP' && s.mt) { const g = { gravel: [K.GRAVEL, '#a29b90'], earth: [K.EARTH, EARTH], asph: [K.ASPH, '#6d6c69'], soil: [K.EARTH, '#928b7d'], sand: [K.SAND, '#cbb894'], tile: [K.BLOCK, '#b3aa9c'], grass: [K.GRASS, '#7a8f58'], turf: [K.GRASS, '#5f8a4e'], court: [K.SCREED, '#8f918d'], line: [K.PAINT, '#e6e4dd'] }[s.mt]; return g ? sp(...g) : sp(K.CONC, mul(CONCRETE, s.f < 0.5 ? s.f * 2 : eqs(s.f))); }
    if (ty === 'EQP' && it.sol && it.sol[0].tr) return s.lf ? sp(K.LEAF, '#86966c') : s.pit ? fc(sp(K.HIDE, '#ffffff'), sp(K.EARTH, '#86705a'), sp(K.HIDE, '#ffffff')) : sp(K.WOOD, '#b5a68f');   // trees of the camp
    if (ty === 'EQP') { const e = EQF[s.fi || it.fi] || EQF.s; return sp(e[0], mul(e[1], eqs(s.f))); }
    if (it.stl && !s.gl) return sp(K.PAINT, RAL[9006]);   // steel frames built from solids
    if (/^ITR-1/.test(it.id) && !s.gl) { const e = itr1(it, s, ty); if (e) return e; }
    if (s.gl) return sp(K.GLASS, '#8fb0ba');
    const metalDoor = c => s.f === 0.45 ? sp(K.STEEL, SSTEEL) : s.f === 0.62 ? sp(K.SCREED, '#b3aa9b', 15, 1) : s.f && s.f < 0.75 ? sp(K.STEEL, mul(RAL[c] || c, 0.93)) : sp(s.tn === 2 ? K.PAINT : K.STEEL, s.f && s.tn === 1 && s.f !== 1.05 ? mul(RAL[c] || c, s.f) : RAL[c] || c);
    switch (ty) {
      case 'ARM': { const f = finishOf(code, it.nm); if (!f) return sp(K.SCREED, CONCRETE, m, 1); if (PARTS[it.id] && !s.cu && !s.f) return sp(K.FLOOR, f.fl[1], m, 1); if (f.o) return pair(f.fl, m);
        if (s.cu) return sp(K.PAINT, RAL[9010], m, 1); /* upstand between two ceiling levels */ if (s.under) return s.f === 0.7 ? sp(K.PAINT, '#c9c8c3', m, 1) : pair(f.ce, m, 1); if (s.f === 0.55) return sp(K.PAINT, mul(f.fl[1], 0.55), m, 1); if (s.f === 0.6) return sp(K.GALV, GALV, m, 1); return pair(f.fl, m, 1); }
      case 'AWL': if (it.fn) return /PVC/i.test(it.info || '') ? sp(K.STEEL, RAL[6005]) : sp(K.GALV, GALV);                       // PVC coating colour is not on the drawing: green assumed
        if (s.kb) return kerbS(o, m); if (it.rl && code === 'FS') return sp(K.CORR, GALV);                                      // Fire Station garage: galvanised sheeting on a concrete kerb
        if (it.sol && /ubicle/.test(it.nm || '')) return sp(K.PAINT, RAL[9002]); if (it.sol && /^Freezer/.test(it.nm || '')) return sp(K.PANEL, RAL[1015], 15, 1);   // cubicle panels: colour assumed
        if (!o) return fc(sp(K.PAINT, RAL[/^TRF/.test(it.id) ? 1014 : 9010]), sp(K.SCREED, CUT)); /* step-up transformers: acrylic paint, ivory (232156 sheet 1; no RAL number there, 1014 is the ivory of the building drawings) */ return sp(K.ROOM, o.w[1], /^External/.test(it.info || '') ? m | 32 : m);
      case 'ADR': if (it.dk === 'mg') return code === 'LAB' ? sp(K.STEEL, RAL[6005]) /* gates of the PVC coated fence */ : code === 'ADM' ? sp(K.STEEL, RAL[7040]) : code === 'MW' ? sp(K.STEEL, RAL[7047]) : code ? sp(K.GALV, GALV) : sp(K.STEEL, RAL[6005]); return metalDoor(doorRal(it, code));
      case 'AWN': return sp(K.STEEL, RAL[(o && o.wd) || 9002]);
      case 'ARF': if (it.sh && o && !o.rf) return sp(K.CORR, GALV); /* Fire Station garage roof */ if (!o || (it.rz && !o.rf)) return sp(o ? K.RIB : K.CORR, GALV); if (o.rf) return roofS(o); return fc(pair(o.w), sp(K.PAVER, '#bdb8ad'));
      case 'AEX': if (!o || (it.sh && !o.cl)) return sp(K.CORR, GALV); if (!it.sh) return it.sol ? pair(o.w) /* finish of an upper block, drawn as its own thin layer (ADM-EXT-HS) */ : sp(K.HIDE, '#ffffff');                                     // the external finish of the concrete buildings is drawn on the walls themselves
        { const a = sp(o.sg ? K.CORR : K.RIB, RAL[o.cl]), t = sp(K.PAINT, RAL[o.cl]), b = sp(o.sg ? K.CORR : K.PANEL, RAL[o.ci], 15, 1), M0 = MAPS[m]; return (nx, ny, nz, x, y, z) => Math.abs(ny) > 0.7 ? t : M0 && idAt(M0, x + E0 + nx * 0.45, -z + N0 - nz * 0.45) !== M0.out ? b : a; }
      case 'AXT': if (s.under) { const f = finishOf(code, it.nm), q = IX.has('MW2') ? IX.get('MW2') : m; return s.f === 0.7 || !f ? sp(K.PAINT, '#c9c8c3', q, 1) : pair(f.ce, q, 1); }   // false ceiling of an upper floor (Maintenance Workshop)
        switch (it.xk) {
        case 'canopy': return /einforced/.test(it.info || '') ? fc(o ? pair(o.w) : sp(K.CONC, CONCRETE), sp(K.SCREED, '#b9b5ab')) : sp(K.STEEL, RAL[(o && o.cl) || 9010]);
        case 'ladder': return s.tn === 1 ? sp(K.GALV, GALV) : sp(K.CONC, CONCRETE); /* the kerb round a floor opening is concrete */ case 'handrail': return sp(K.STEEL, /tainless/.test(it.info || '') ? SSTEEL : RAL[7040]);
        case 'upstand': return fc(o ? pair(o.w) : sp(K.CONC, CONCRETE), sp(K.SCREED, '#b9b5ab'), sp(K.SOFFIT, CONCRETE, m, 1));             // roof shafts: finished as the walls of the building
        case 'inroof': return sp(K.PANEL, RAL[(o && o.ri) || 9010], 15, 1); case 'inwall': return sp(K.PANEL, RAL[(o && o.ci) || 9010], 15, 1);
        case 'hood': return sp(K.STEEL, RAL[(o && o.cl) || 9010]); case 'kerb': return sp(K.CONC, CONCRETE); case 'joint': return s.tn === 1 ? sp(K.STEEL, SSTEEL) : sp(K.CONC, '#6f6a60'); /* cover plates; filler board, rock wool and fire stop (colour assumed) */ case 'railing': return sp(K.STEEL, SSTEEL);
        case 'partition': if (code === 'ADM') return sp(K.PAINT, RAL[9010], 15, 1); return sp(K.ROOM, RAL[9010], IX.has('MW2') ? IX.get('MW2') : m);
        case 'room': if (code === 'ADM') return s.f ? sp(K.PAINT, RAL[9010], 15, 1) : fc(sp(K.SCREED, '#b3aa9b', 15, 1), null, sp(K.CONC, CONCRETE, 15, 1)); return /LOG/.test(it.id) ? sp(K.EPOXY, RAL[7035], 15, 1) : fc(pair((finishOf('MW', it.nm) || ROOMS.MW[4][1]).fl, 15, 1), null, sp(K.CONC, CONCRETE, 15, 1));
        case 'door': return metalDoor(it.dk === 'sh' ? 7040 : 9002); case 'window': return sp(K.STEEL, RAL[9002]);
        case 'stair': return s.tn === 1 ? (/^LOG/.test(it.id) ? sp(K.EPOXY, GREY, 15, 1) : sp(K.STEEL, RAL[7040], 15, 1)) : sp(K.CONC, CONCRETE, 15, 1); /* steel stairs: epoxy floor finish on the Logistics one, painted steel assumed on the Maintenance one; their pads are concrete */ case 'hatch': return s.tn === 1 ? sp(K.GALV, GALV) : sp(K.CONC, CONCRETE);
        default: return sp(K.STEEL, RAL[7040]); }
      // landscaping (234699): colours of tiles, kerbs, leaves and the walkway cover are not on the drawing, so assumed; barrier posts RAL 1003 / 9005 (220024)
      case 'LSC': switch (it.xk) {
        case 'grass': case 'interlock': case 'gravel': { const no = sp(K.HIDE, '#ffffff'), kerb = sp(K.CONC, '#c9c5bb'); if (it.xk === 'gravel') return s.f ? sp(K.GALV, GALV) /* grating and the toe plates of its openings */ : fc(sp(K.GRAVEL, '#a29b90'), null, no); if (it.xk === 'interlock' && s.f && s.f !== 1.12) return no; /* in the ground: buried part of the kerb and its lean concrete, sand fill */ return it.xk === 'grass' ? fc(no, sp(K.GRASS, '#7a8f58'), no) : fc(kerb, s.f === 1.12 ? kerb : sp(K.BLOCK, '#b3aa9c'), no); }
        case 'tree': case 'shrub': return s.lf ? sp(K.LEAF, s.fw ? '#b8437f' : it.xk === 'shrub' ? '#58773f' : '#86966c') : s.pit ? fc(sp(K.HIDE, '#ffffff'), sp(K.EARTH, '#86705a'), sp(K.HIDE, '#ffffff')) : sp(K.WOOD, it.xk === 'shrub' ? '#8a6d50' : '#b5a68f');
        case 'walkway': return s.f === 1.1 ? sp(K.RIB, '#e6e2d6') : sp(K.STEEL, RAL[7047]); case 'barrier': return s.k === 't' ? sp(K.BANDS, '#f2a900') : fc(sp(K.HIDE, '#ffffff'), sp(K.CONC, CONCRETE), sp(K.HIDE, '#ffffff')); }
        return sp(K.CONC, CONCRETE);
      case 'SLB': if (it.dck) return fc(sp(K.CONC, CONCRETE), sp(K.CONC, CONCRETE), sp(K.DECK, GALV, code === 'MW' && it.z && it.z[0] > 106 && IX.has('MW2') ? IX.get('MW2') : m, 1)); /* slab on steel deck: under it the ceiling of the room (244603 sheet 9, 244605 sheet 7), or the bare deck above a false ceiling */ if (!o) return sp(K.CONC, CONCRETE); return o.rf ? fc(sp(K.CONC, CONCRETE, 15, 1)) : fc(pair(o.w), sp(K.PAVER, '#bdb8ad'), sp(K.SOFFIT, CONCRETE, m, 1));
      case 'PAR': return o ? pair(o.w) : sp(K.CONC, CONCRETE);   // painted concrete on both sides and on top (240006 details 1 and 7)
      case 'COL': case 'BM': return o ? sp(K.ROOM, CONCRETE, m) : sp(K.CONC, CONCRETE);
      // concrete trenches: precast covers with the colour marking of standard 230007 sheet 5 (red electrical, green instrument and telecom; the drawing gives no RAL number, so the shades are assumed), seal in the joints; steel cover plates in buildings
      case 'CT': case 'ICT': if (s.jt) return sp(K.SCREED, '#3a3936'); if (s.pt) return sp(K.CONC, /^ICT/.test(it.id) || ty === 'ICT' ? '#4f8a5b' : '#a8443a'); if (s.cv) return it.cv ? sp(K.GALV, '#8f9699') : sp(K.CONC, '#c0bcb2'); return sp(K.CONC, CONCRETE);
      case 'FND': if (s.ly) return s.ly === 'b' ? sp(K.CONC, '#cfcabd') : sp(K.EARTH, '#c3a87c'); /* lean concrete, compacted granular fill */ if (it.ext === 'drain' && s.tn === 1) return sp(K.GALV, '#8e9496'); if (/^(step|ramp)$/.test(it.ext) && /mm granite$|granite ramp, detail/.test(it.info || '')) return fc(sp(K.CONC, CONCRETE), sp(K.TILE, '#a19d97')); if (o && !it.gs && !it.ext && code !== 'FPS' && m !== 15) /* plinth beams and pedestals: outside the plaster and paint of the wall run down over them to the apron (244601 rev 03 sheet 11, detail 1; fair faced concrete is painted too, 244604 sheet 6) */ return fc(sp(K.FOOT, CONCRETE, m), sp(K.CONC, CONCRETE)); return sp(it.gs && !it.pav ? K.SCREED : K.CONC, it.pav ? '#bab6ad' : CONCRETE);
      case 'PIPE': { const t = (it.pp && it.pp.mat) || ''; return sp(K.PAINT, /PVC/.test(t) ? '#a9adb0' : /^PP-R/.test(t) ? '#8fb49a' : /GRE|GRP/.test(t) ? '#c9b98c' : '#6f7780'); }   // pipe colours are not on the drawings: assumed
      default: return sp(K.CONC, CONCRETE); } }

  /* ----- the two extra vertex attributes ----- */
  // ax: the axis of a body of revolution, whose corners get the normal of the round surface instead of the flat one of the triangle
  function paint(pos, a, b, S, rn, rc, ax) { for (let v = a; v < b; v += 3) { const i = v * 3, x0 = pos[i], y0 = pos[i + 1], z0 = pos[i + 2], ux = pos[i + 3] - x0, uy = pos[i + 4] - y0, uz = pos[i + 5] - z0, vx = pos[i + 6] - x0, vy = pos[i + 7] - y0, vz = pos[i + 8] - z0; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const s = typeof S === 'function' ? S(nx, ny, nz, x0 + (ux + vx) / 3, y0 + (uy + vy) / 3, z0 + (uz + vz) / 3) : S.side ? (ny > 0.7 ? S.top : ny < -0.7 ? S.bot : S.side) : S; const X = Math.round(nx * 127), Y = Math.round(ny * 127), Z = Math.round(nz * 127);
      for (let j = v * 4; j < v * 4 + 12; j += 4) { rn[j] = X; rn[j + 1] = Y; rn[j + 2] = Z; rn[j + 3] = s.k; rc[j] = s.r; rc[j + 1] = s.g; rc[j + 2] = s.b; rc[j + 3] = s.w;
        if (ax) { const u = ax.u, q = j / 4 * 3, wx = pos[q] - ax.o[0], wy = pos[q + 1] - ax.o[1], wz = pos[q + 2] - ax.o[2], h = wx * u[0] + wy * u[1] + wz * u[2], rx = wx - h * u[0], ry = wy - h * u[1], rz = wz - h * u[2], l = Math.hypot(rx, ry, rz); if (l > 1e-4) { const c = nx * u[0] + ny * u[1] + nz * u[2], e = Math.sqrt(Math.max(0, 1 - c * c)) * (nx * rx + ny * ry + nz * rz < 0 ? -1 : 1) / l; rn[j] = Math.round((c * u[0] + rx * e) * 127); rn[j + 1] = Math.round((c * u[1] + ry * e) * 127); rn[j + 2] = Math.round((c * u[2] + rz * e) * 127); } } } } }
  const attrs = (g, n, fn) => { const rn = new Int8Array(n * 4), rc = new Uint8Array(n * 4); fn(rn, rc); g.setAttribute('rn', new THREE.BufferAttribute(rn, 4, true)); g.setAttribute('rc', new THREE.BufferAttribute(rc, 4, true)); return rn; };
  // glass faces a room or the outside: the first cell of the room map past the wall on its side
  const GIN = sp(K.GLASS, '#8fb0ba', 15, 1), GOUT = sp(K.GLASS, '#8fb0ba'), paneS = (nx, ny, nz, x, y, z) => { for (const [code, i] of IX) { const q = MAPS[i], e = x + E0 + nx * 0.45, n = -z + N0 - nz * 0.45; if (code !== 'MW2' && e > q.x0 && e < q.x0 + q.w * C && n < q.y0 && n > q.y0 - q.h * C && idAt(q, e, n) !== q.out) return GIN; } return GOUT; };
  const done = new Set(), glass = {}, byK = {}; for (const r of REC.values()) (byK[r.k] = byK[r.k] || []).push(r);
  function mesh(g, m, ro) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = ro; o.visible = false; scene.add(o); return o; }
  function ensure(k) { if (done.has(k)) return; done.add(k); const pos = B[k].pos, g = M[k].geometry, n = pos.length / 3; if (!n) return; let gl = 0;
    const rn = attrs(g, n, (rn, rc) => { for (const r of byK[k] || []) { const it = r.it, code = it.part === 'OSA' ? codeOf(it.bn) : '', o = OUT[code] || null, X = { code, o, m: IX.has(code) ? IX.get(code) : 15 }; let v = r.v0; const Q = r.P, pv = r.pv; for (let i = 0; i < Q.length; i++) { const e = pv[i]; if (e <= v) continue; const S = specOf(it, Q[i], X); if (S.k === K.GLASS) gl += e - v; paint(pos, v, e, S, rn, rc, Q[i].ax); v = e; } } }); unshare(k);
    if (gl) { const p = new Float32Array(gl * 3); let j = 0; for (let v = 0; v < n; v++) if (rn[v * 4 + 3] === K.GLASS) { p[j++] = pos[v * 3]; p[j++] = pos[v * 3 + 1]; p[j++] = pos[v * 3 + 2]; } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(p, 3)); attrs(q, gl, (a, b) => paint(p, 0, gl, paneS, a, b)); glass[k] = mesh(q, glassM, 6); } }
  const fromBuf = (b, S, m, ro) => { const p = new Float32Array(b.p), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); attrs(g, p.length / 3, (a, c) => paint(p, 0, p.length / 3, S, a, c)); return mesh(g, m, ro); };

  /* ----- surroundings: sky, sand, asphalt, and the metal roofs that only the Roof sub-tab has as items ----- */
  const sky = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: SKYV, fragmentShader: SKYF, uniforms: { uIP: { value: camera.projectionMatrixInverse }, uCW: { value: camera.matrixWorld } }, depthTest: false, depthWrite: false })); sky.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); sky.frustumCulled = false; sky.renderOrder = -10; sky.visible = false; scene.add(sky);
  // the sand: 50 m squares over the site and wide strips around it (in one sheet of two triangles kilometres long the depth is rounded so much that it covered the foot of a ramp beside a walker)
  const cuts = w => { const n = Math.ceil(w / 50), L = [-w - 2600]; for (let i = -n; i <= n; i++) L.push(i * 50); L.push(w + 2600); return L; };
  const sheet = (X, Z, y) => { const b = new Buf(); for (let i = 1; i < X.length; i++) for (let j = 1; j < Z.length; j++) { const p = [X[i - 1], y, Z[j - 1]], q = [X[i], y, Z[j]]; b.tri(p, [p[0], y, q[2]], q, 0, 1, 0); b.tri(p, q, [q[0], y, p[2]], 0, 1, 0); } return b; };
  const sand = fromBuf(sheet(cuts((full.e1 - full.e0) / 2), cuts((full.n1 - full.n0) / 2), -0.01), sp(K.SAND, '#cbb894'), unmarked(mat({ po: 2 })), -2);
  // roads.enc (read by m3d.js) has the road surfaces at their levels, by the surface that the drawings give: asphalt, gravel service road (230006), concrete yards, car parks and forecourts (230006, 234699); side = shoulders and side slopes (230011), back-dressed and compacted fill
  const SURF = { asphalt: sp(K.ASPH, '#6d6c69'), gravel: sp(K.GRAVEL, '#a29b90'), concrete: sp(K.CONC, '#bab6ad'), side: sp(K.SAND, '#cbb894'), grade: sp(K.SAND, '#cbb894'), plug: sp(K.SAND, '#cbb894'), dip: sp(K.SAND, '#cbb894'), tile: sp(K.BLOCK, '#b3aa9c'), kerb: sp(K.CONC, '#c9c5bb'), gzone: sp(K.GRAVEL, '#a29b90'), gpav: sp(K.GRAVEL, '#a29b90'), green: sp(K.GRASS, '#7a8f58'), mark: sp(K.PAINT, '#e6e4dd') /* RAL 9016, dusty */, myel: sp(K.PAINT, '#d3ab35'), cmark: sp(K.PAINT, '#e6e4dd') };   // grade, plug: the ground of the perimeter band; plug = where ditch and berm are, while they are not shown
  const road = [], shown = k => !(k === 'plug' && ctx.open) && !(k === 'dip' && !ctx.open) && !(k === 'cmark' && !ctx.camp); function roads() { if (road.length || !ctx.rfill) return; const put = (b, S, k) => { const pt = S.k === K.PAINT, o = fromBuf(b, S, mark(mat({ po: pt ? -1 : 1 })), pt ? -2.9 : -3); o.userData.k = k; o.visible = on && solid && shown(k); road.push(o); };
    if (ctx.rd) { const v = ctx.rd.v, at = i => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]; for (const k in SURF) { const f = ctx.rd.t[k] || [], b = new Buf(); for (let i = 0; i < f.length; i += 3) b.tri(at(f[i]), at(f[i + 1]), at(f[i + 2]), 0, 1, 0); if (b.n) put(b, SURF[k], k); } }
    else { const p = ctx.rfill.geometry.toNonIndexed().attributes.position.array, b = new Buf(); for (let i = 0; i < p.length; i += 9) b.tri([p[i], 0.012, p[i + 2]], [p[i + 3], 0.012, p[i + 5]], [p[i + 6], 0.012, p[i + 8]], 0, 1, 0); put(b, SURF.asphalt); } }
  let extra = null; function extras() { if (extra) return; const b = new Buf(), P0 = [], S0 = []; for (const r of byK.ar || []) { const code = codeOf(r.it.bn), o = OUT[code]; if (!o || !o.rf || r.it.sh) continue; if (r.it.ty === 'ARF') { P0.push(...r.P.map(s => ({ ...s, f: 0, tn: 0 }))); S0.push([code, 'r', r.P.length]); }
        else if (code === 'FPS') { P0.push(...r.P.map(s => ({ ...s, f: 0, tn: 0, z0: 103.325 }))); S0.push([code, 'c', r.P.length]); } }
      const at = []; for (const s of P0) { emit(b, [s]); at.push(b.n); } if (!b.n) return; const p = new Float32Array(b.p), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); attrs(g, p.length / 3, (a, c) => { let v = 0, i = 0; for (const [code, t, n] of S0) for (let q = 0; q < n; q++) { const o = OUT[code], M0 = MAPS[IX.get(code)]; paint(p, v, at[i], t === 'r' ? roofS(o) : (nx, ny, nz, x, y, z) => Math.abs(ny) > 0.7 ? sp(K.PAINT, RAL[o.cl]) : M0 && idAt(M0, x + E0 + nx * 1, -z + N0 - nz * 1) !== M0.out ? sp(o.sg ? K.CORR : K.PANEL, RAL[o.ci], 15, 1) : sp(o.sg ? K.CORR : K.RIB, RAL[o.cl]), a, c); v = at[i++]; } }); extra = mesh(g, base, 1); }
  // context meshes of m3d.js that stay: plan columns (their own finish), loose pedestals
  // roof parapets: painted as the outside walls, on both sides and on top
  const parS = (nx, ny, nz, x, y, z) => { for (const [code, i] of IX) { const q = MAPS[i], e = x + E0, n = -z + N0; if (code !== 'MW2' && e > q.x0 && e < q.x0 + q.w * C && n < q.y0 && n > q.y0 - q.h * C) return pair(OUT[code].w); } return sp(K.CONC, CONCRETE); };
  const cx = {}; function ctxMesh(k, S, m) { if (!ctx[k] || cx[k]) return; const g = ctx[k].geometry, p = g.attributes.position.array, n = p.length / 3; attrs(g, n, (a, c) => paint(p, 0, n, S, a, c)); cx[k] = { pm: ctx[k].material, rm: m }; ctx[k].userData.pm = ctx[k].material; }
  const colS = (nx, ny, nz, x, y, z) => { for (const [code, i] of IX) { const q = MAPS[i]; if (code === 'MW2') continue; const e = x + E0, n = -z + N0; if (e > q.x0 && e < q.x0 + q.w * C && n < q.y0 && n > q.y0 - q.h * C) return OUT[code].rf ? sp(K.STEEL, '#b9bfc4') : ny > 0.7 ? sp(K.SCREED, CUT) : sp(K.ROOM, CONCRETE, i); } return sp(K.CONC, CONCRETE); };

  /* ----- sun shadows: one depth picture around the view, redrawn when the view has moved to another cell or the shown groups change ----- */
  const SS = 2048, lcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), dMat = new THREE.ShaderMaterial({ vertexShader: `attribute vec4 rn; void main(){ int k=int(rn.w*127.+.5); vec4 p=vec4(position,1.);
#ifdef USE_INSTANCING
p=instanceMatrix*p;
#endif
gl_Position=projectionMatrix*viewMatrix*p; if(k==${K.GLASS}||k==${K.HIDE}) gl_Position=vec4(2.,2.,2.,1.); }`, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', colorWrite: false }); dMat.polygonOffset = true; dMat.polygonOffsetFactor = 1.5; dMat.polygonOffsetUnits = 3;
  let rt = null, shKey = '', shOff = false, steel = null;   // steel: the frames of m3d.js (instances with a shader of their own), so they go into the depth picture in a second pass
  function shadow(casters, ver) { if (shOff) return; const need = wk.on ? 80 : Math.max(80, cam.dist * 1.0); let R = 90; while (R < need && R < 1440) R *= 2; const st = R / 2, px = Math.round(cam.x / st) * st, pz = Math.round(cam.z / st) * st, key = ver + '|' + R + '|' + px + '|' + pz + '|' + wk.on + '|' + SUN.x.toFixed(4) + '|' + SUN.z.toFixed(4); if (key === shKey) return; shKey = key;
    try { if (!rt) { rt = new THREE.WebGLRenderTarget(SS, SS, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); const dt = new THREE.DepthTexture(SS, SS, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; rt.depthTexture = dt; }
      const L = R * 1.3 + 90; lcam.left = -R; lcam.right = R; lcam.top = R; lcam.bottom = -R; lcam.near = 0; lcam.far = L * 2; lcam.position.set(px + SUN.x * L, SUN.y * L, pz + SUN.z * L); lcam.lookAt(px, 0, pz); lcam.updateProjectionMatrix(); lcam.updateMatrixWorld(true);
      const vis = scene.children.map(o => o.visible); for (const o of scene.children) o.visible = casters.includes(o); scene.overrideMaterial = dMat; dMat.side = wk.on ? THREE.DoubleSide : THREE.FrontSide; /* walking: the false ceilings, seen only from below, keep the sun out too */
      const a = renderer.getRenderTarget(); U.uSO.value = 0; try { renderer.setRenderTarget(rt); renderer.clear(); cull(lcam, SS / (2 * R)); /* only what stands in the picture of the shadows */ renderer.render(scene, lcam);
          if (steel) { scene.overrideMaterial = null; const ms = steel.m.map(o => o.material), ac = renderer.autoClear; for (const o of scene.children) o.visible = false; for (const o of steel.m) { o.visible = true; o.material = steel.mat; } renderer.autoClear = false; try { renderer.render(scene, lcam); } finally { renderer.autoClear = ac; steel.m.forEach((o, i) => { o.material = ms[i]; }); } } } finally { renderer.setRenderTarget(a); scene.overrideMaterial = null; scene.children.forEach((o, i) => { o.visible = vis[i]; }); }
      U.uSM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(lcam.projectionMatrix).multiply(lcam.matrixWorldInverse); U.uSh.value = rt.depthTexture; U.uSt.value = 1 / SS; U.uR.value = R * 2; U.uSO.value = 1; }
    catch (e) { console.warn('3D shadows off', e); shOff = true; U.uSO.value = 0; } }

  // share of the sun that reaches points [x, y, z, ...] of the 3D view, read from the depth picture (lamps.js asks it for the windows)
  let sunQ = null; function sunAt(P) { const n = P.length / 3, o = new Float32Array(n).fill(1); if (U.uSO.value < 0.5 || !n) return o; const w = 256, h = Math.ceil(n / w), d = new Float32Array(w * h * 4); for (let i = 0; i < n; i++) d.set([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 1], i * 4);
    if (!sunQ) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); sunQ = { s: new THREE.Scene(), c: new THREE.OrthographicCamera(), m: new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uP: { value: null }, uSh: U.uSh, uSM: U.uSM, uSt: U.uSt }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `precision highp float; precision highp sampler2DShadow; uniform highp sampler2D uP; uniform sampler2DShadow uSh; uniform mat4 uSM; uniform float uSt; void main(){ vec4 p=texelFetch(uP,ivec2(gl_FragCoord.xy),0); vec3 q=(uSM*vec4(p.xyz,1.)).xyz; float s=1.; if(min(q.x,q.y)>.002&&max(q.x,q.y)<.998&&q.z<1.){ s=0.; for(int i=-1;i<2;i++) for(int j=-1;j<2;j++) s+=textureLod(uSh,vec3(q.xy+uSt*vec2(i,j)*1.5,q.z-.0005),0.)/9.; } gl_FragColor=vec4(s,0.,0.,1.); }` })) }; sunQ.m.frustumCulled = false; sunQ.s.add(sunQ.m); }
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType), to = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false }), a = renderer.getRenderTarget(), b = new Uint8Array(w * h * 4); t.needsUpdate = true; sunQ.m.material.uniforms.uP.value = t; try { renderer.setRenderTarget(to); renderer.render(sunQ.s, sunQ.c); renderer.readRenderTargetPixels(to, 0, 0, w, h, b); for (let i = 0; i < n; i++) o[i] = b[i * 4] / 255; } finally { renderer.setRenderTarget(a); t.dispose(); to.dispose(); } return o; }

  /* ----- on / off ----- */
  let on = false, ver = 0, casters = [], solid = false, roadC = '#8d877c'; const guests = []; const OFF = ['foot', 'edge', 'ol', 'dl', 'gnd', 'units', 'wall', 'glass', 'leaf', 'rfill', 'mark', 'myel', 'cmark'];
  // walking: sun, clouds and the light of the hour (sky.js), loaded with the first picture in this look
  let SKY = null, skyP = null; function skyLoad() { skyP = skyP || import('./sky.js' + new URL(import.meta.url).search).then(m => { SKY = m.create({ THREE, renderer, scene, camera, cam, wk, U, toPlant: A.toPlant, centre: [E0, N0], inval, say, root }); inval(); }).catch(e => { console.warn('sky', e); setTimeout(() => { skyP = null; }, 60000); }); }
  // the light of the fixtures (lamps.js), loaded the first time the All layer is drawn in this look; dis: the fixtures (dis.js)
  let LMP = null, lmpP = null, all = false; function lampLoad() { lmpP = lmpP || import('./lamps.js' + new URL(import.meta.url).search).then(m => { LMP = m.create({ THREE, renderer, scene, camera, cam, wk, U, MAPS, IX, FIN, codeOf, finishOf, bldLevels, D, A, E0, N0, FGL: 100, sunAt, inval }); inval(); }).catch(e => { console.warn('lamps', e); setTimeout(() => { lmpP = null; }, 60000); }); }
  // the rest of the light outdoors (world.js): sky held back by what stands around, light thrown back by ground and walls
  let WLD = null, wldP = null, seenBy = [], simB = null, benchT = 0; function worldLoad() { wldP = wldP || import('./world.js' + new URL(import.meta.url).search).then(m => { WLD = m.create({ THREE, renderer, scene, camera, cam, wk, U, K, VERT, BOX, WORLD, lamps: LAMPU + '\n' + LAMPO, things: () => ({ meshes: seenBy, ground: [sand, ...road].filter(o => o.visible), steel }), cull, inval }); inval(); }).catch(e => { console.warn('world light', e); WLD = { tick() { }, off() { }, free() { }, bad: true }; }); }
  /* ----- the switch of the light simulation (Ammar 25 Dec: "add a switch for it so we can compare performance, the switch will also control the lighting fixtures simulation"): fixtures and bounced light together. Off: their code is not in the shaders, nothing is worked out or loaded ----- */
  simB = document.createElement('button'); simB.id = 'g3sim'; simB.type = 'button'; simB.hidden = true; simB.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.500h6M10 20.500h4M12 3a6 6 0 0 0-3.600 10.800c.600.500 1 1.200 1.100 2h5c.100-.800.500-1.500 1.100-2A6 6 0 0 0 12 3z"/></svg>';
  const simFace = () => { const t = sim ? 'Light simulation is on: light of the fixtures and bounced light. Switch it off' : 'Switch the light simulation on: light of the fixtures and bounced light'; simB.classList.toggle('on', sim); simB.setAttribute('aria-pressed', sim); simB.title = t; simB.setAttribute('aria-label', t); }; simFace();
  // how fast this view is drawn, without the limit of the screen: a few pictures one after the other, each waited for
  function speed() { const gl = renderer.getContext(), px = new Uint8Array(4), a = [], t0 = performance.now(); for (let i = 0; i < 12 && performance.now() - t0 < 900; i++) { const t = performance.now(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i) a.push(performance.now() - t); } a.sort((x, y) => x - y); return a.length ? 1000 / a[a.length >> 1] : 0; }
  function bench() { clearTimeout(benchT); const t0 = performance.now(), v = sim, name = 'Light simulation ' + (v ? 'on' : 'off'); say(simB, name, 9000); const wait = () => { if (sim !== v || !on || simB.hidden) return; const busy = v && (!LMP || LMP.busy || !(WLD && (WLD.bad || (WLD.now && !WLD.busy)))); if (busy && performance.now() - t0 < 12000) { benchT = setTimeout(wait, 250); return; } inval(); benchT = setTimeout(() => { if (sim !== v || !on) return; const f = speed(); inval(); if (f) say(simB, name + ' \u00b7 ' + (f < 10 ? f.toFixed(1) : Math.round(f)) + ' fps', 6000); }, 120); }; benchT = setTimeout(wait, 500); }
  function setSim(v) { sim = v; for (const m of simM) { if (v) m.defines.SIM = 1; else delete m.defines.SIM; m.needsUpdate = true; } if (!v) { if (LMP) { LMP.tick(null, false); LMP.free(); } if (WLD) WLD.free(); } simFace(); inval(); }
  simB.addEventListener('click', () => { simB.blur(); try { localStorage.setItem('gpp-sim', sim ? 'off' : 'on'); } catch (_) { } setSim(!sim); bench(); });
  (document.querySelector('.zb .grp') || document.querySelector('.zb')).append(simB);
  const api = {
    get on() { return on; }, get solid() { return on && solid; },                    // solid: the ground hides what is under it, so taps do not go through it
    set(v) { on = !!v; for (const k in M) M[k].material = on ? RM[k] : M[k].userData.pm; if (!on) { for (const k in glass) glass[k].visible = false; for (const o of [sky, sand, ...road, extra]) if (o) o.visible = false; for (const k in cx) ctx[k].material = cx[k].pm; } shKey = ''; },
    // called at the end of m3d.js tab(), after it has set what the shown tab draws in the progress look
    tab(t) { all = !!t.all; if (!on) return; const plan = t.ar && !t.arv && !t.auv && !t.alv, below = t.nofl, sit = t.arv || t.alv;   // sit: the buildings seen from outside (Roof & external, Landscaping)
                           // nofl: Underground and Foundation tabs, drawn without the site floor on the plain background of the progress look
      solid = !below; U.uBare.value = t.str && !t.all ? 1 : 0;
      if (plan) M.sw.visible = true;                                                  // the concrete walls of the Admin and Lab buildings close the plan (they are items of the Structural tab, so not tappable here)
      if (t.alv && !t.all) M.fg.visible = M.at.visible = M.au.visible = M.sr.visible = true;  // Landscaping: the finished buildings stand around it, with their roofs, aprons, ramps and steps (not tappable here)
      if (sit && !t.all) { M.ap.visible = M.sw.visible = M.au.visible = true; }       // Roof & external: the walls under the external finish, with their doors and windows, also those of the upper floors
      extras(); if (extra) extra.visible = t.all || (t.ar && sit); if (extra && t.ar && sit && !t.all) M.ar.visible = true;
      roads(); ctxMesh('colm', colS, mat({ po: -2 })); ctxMesh('lp', sp(K.CONC, CONCRETE), base); ctxMesh('par', parS, mat({ po: 2 }));
      for (const k in cx) ctx[k].material = cx[k].rm; ctx.colm.visible = plan || (sit && t.ar && !t.all); ctx.par.visible = !!(sit && t.ar && !t.all); if (t.all) ctx.sf.visible = false;
      for (const k of OFF) if (ctx[k]) ctx[k].visible = false; if (ctx.units) ctx.units.visible = below; if (ctx.roads) ctx.roads.material.color.set(below ? roadC : '#8d877c');
      for (const k in M) if (M[k].visible) ensure(k); for (const k in glass) glass[k].visible = M[k].visible;
      sky.visible = sand.visible = solid; for (const o of road) o.visible = solid && shown(o.userData.k);
      casters = Object.keys(M).filter(k => M[k].visible && k !== 'ug').map(k => M[k]); if (extra && extra.visible) casters.push(extra); if (ctx.colm.visible) casters.push(ctx.colm); if (ctx.par.visible) casters.push(ctx.par); if (below) casters = []; ver++; },
    // colours that m3d.js theme() has just set for the progress look
    look() { if (ctx.roads) { roadC = '#' + ctx.roads.material.color.getHexString(); if (on && solid) ctx.roads.material.color.set('#8d877c'); } },
    // before every picture
    frame(dis) { const sk = on && solid; if (SKY) SKY.tick(sk); else if (sk) skyLoad(); simB.hidden = !sk; const li = sim && on && solid && all && !!(dis && dis.D); if (LMP) LMP.tick(li ? dis.D : null, li); else if (li) lampLoad(); if (!on) return; if (!road.length) roads(); U.uHz.value = wk.on && solid ? 2.2e-6 : 0; seenBy = guests.length ? casters.concat(guests.filter(m => m.visible)) : casters; if (casters.length || steel) shadow(seenBy, ver); else U.uSO.value = 0; if (WLD) WLD.tick(sim && solid, ver); else if (sim && solid) worldLoad(); },
    // for other modules of the 3D view (furniture): dress() gives a geometry (also of an InstancedMesh) the two vertex attributes, mat is the shared material, cast() lets a mesh throw a shadow.
    // kind: a name of K; hex: colour; inside: lamp light of a room instead of daylight
    // for the steel shader of m3d.js: gl goes before its main(), lit after its light L (N: normal, su: sun) is known
    lamps: { gl: LAMPS, add: simAdd, get def() { return sim ? { SIM: 1 } : {}; }, lit: '#ifdef SIM\ngP = vP; vec3 e = mix(GNDC, SKYC, N.y * 0.5 + 0.5) * uAm; vec2 lx = uLE.x > 0.0 ? lamps(N) : vec2(0.0); if (lx.y > 0.0) L = mix(L, lT * soft(lx.x * uLE.x) + SUNC * 2.4 * su * uSc, lx.y); else { L = world(N, e) + SUNC * su * uSc; if (uLE.y > 0.0) L += vec3(1.0, 0.965, 0.90) * soft(outside(N) * uLE.y); }\n#endif', get u() { const o = {}; for (const k in U) if (/^u(L|O|W|Rf)/.test(k)) o[k] = U[k]; return o; } },
    K, mat: base, glassMat: glassM, dress(g, kind, hex, inside = 1) { const p = g.attributes.position, q = g.attributes.normal, n = p.count, s = sp(K[kind] || K.PAINT, hex, 15, inside), rn = new Int8Array(n * 4), rc = new Uint8Array(n * 4); if (!q) { if (g.index) throw new Error('dress: an indexed geometry needs normals'); paint(p.array, 0, n, s, rn, rc); } else for (let i = 0; i < n; i++) { rn.set([Math.round(q.getX(i) * 127), Math.round(q.getY(i) * 127), Math.round(q.getZ(i) * 127), s.k], i * 4); rc.set([s.r, s.g, s.b, s.w], i * 4); }
      g.setAttribute('rn', new THREE.BufferAttribute(rn, 4, true)); g.setAttribute('rc', new THREE.BufferAttribute(rc, 4, true)); return g; },
    cast(m) { if (!guests.includes(m)) guests.push(m); ver++; }, recast() { ver++; },
    steel(s) { steel = solid ? s : null; ver++; }, steelC: [RAL[9006], RAL[7016], GALV, RAL[1003]] /* finishes 0 to 3 of frFinish in m3d.js */,
    renew(k) { done.delete(k); byK[k] = []; for (const r of REC.values()) if (r.k === k) byK[k].push(r); ver++; },   // a mesh group whose items came later (equipment)
    leave() { if (ctx.units) ctx.units.visible = true; if (ctx.gnd) ctx.gnd.visible = true; if (ctx.rfill) ctx.rfill.visible = true; if (ctx.roads) ctx.roads.visible = true; },
    dbg: { K, FIN, MAPS, IX, U, glass, idAt, get extra() { return extra; }, get road() { return road; }, get SKY() { return SKY; }, get LMP() { return LMP; }, get WLD() { return WLD; }, get sim() { return sim; }, setSim, speed, sunAt, get ver() { return ver; }, ms: Math.round(performance.now() - t0) }
  };
  return api;
}
