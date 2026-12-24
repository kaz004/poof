/* Poof: effect list and shaders. Loaded in the page, the panel and the studio. */
(() => {
  // Every fragment effect gets: uF live frame, uP empty background, uM person mask,
  // uS snapshot at the start, uT progress 0..1, uBox person box (cx, cy, halfW, halfH).
  // uv has its origin at the top left.
  const COMMON = `#version 300 es
precision highp float;
uniform sampler2D uF, uP, uM, uS;
uniform float uT, uTime, uSeed, uCalm;
uniform vec2 uRes;
uniform vec4 uBox;
uniform vec3 uGain; // matches the saved room to the camera's current exposure
const float PI = 3.14159265;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s/.9375; }
float ss(float a, float b, float x){ return smoothstep(a, b, x); }
float bell(float p, float a, float b){ return sin(PI * clamp((p-a)/(b-a), 0., 1.)); }
float easeOut(float x){ return 1.-pow(1.-clamp(x,0.,1.),3.); }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
vec3 F(vec2 q){ return textureLod(uF, clamp(q, 0., 1.), 0.).rgb; }
vec3 P(vec2 q){ return min(textureLod(uP, clamp(q, 0., 1.), 0.).rgb * uGain, 1.); }
float M(vec2 q){
  vec2 i = step(vec2(0.), q) * step(q, vec2(1.));
  return textureLod(uM, clamp(q, 0., 1.), 0.).r * i.x * i.y;
}
vec4 person(vec2 q){ return vec4(F(q), M(q)); }
float luma(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
// When each spot starts to crumble, for the particle effects. Range 0 to 0.6.
float front(vec2 q){
  float x = clamp((q.x - uBox.x + uBox.z) / max(2.*uBox.z, .05), 0., 1.);
  return .6 * clamp(mix(x, fbm(q*vec2(9.,7.)+uSeed), .45), 0., 1.);
}
vec3 pencil(vec2 q){
  vec2 e = 1.4 / uRes;
  float a=luma(F(q+vec2(-e.x,-e.y))), b=luma(F(q+vec2(e.x,-e.y))), c=luma(F(q+vec2(-e.x,e.y))), d=luma(F(q+e));
  float edge = length(vec2(b+d-a-c, c+d-a-b));
  float line = ss(.06, .26, edge), l = luma(F(q));
  vec2 px = q * uRes;
  float hatch = step(.62, fract((px.x+px.y)/7.)) * ss(.42, .2, l) + step(.7, fract((px.x-px.y)/7.)) * ss(.24, .1, l);
  vec3 paper = vec3(.965,.95,.91) - .03*noise(px*.5);
  return mix(paper, vec3(.16,.16,.2), clamp(line + hatch*.55, 0., 1.));
}
`;

  const HEAD = COMMON + `in vec2 uv; out vec4 o;\n`;
  const TAIL_PLATE = `
void main(){
  vec3 c = effect(uv);
  c = mix(F(uv), c, ss(0., .08, uT));
  c = mix(c, P(uv), ss(.93, 1., uT));
  o = vec4(clamp(c,0.,1.), 1.);
}`;
  const TAIL_OPEN = `
void main(){
  vec3 c = mix(F(uv), effect(uv), ss(0., .08, uT));
  o = vec4(clamp(c,0.,1.), 1.);
}`;
  const TAIL_LOOK = `void main(){ o = vec4(clamp(effect(uv),0.,1.), 1.); }`;

  const PARTICLE_VS = kind => COMMON + `
out vec4 vCol; out float vRot;
const vec2 G = vec2(224., 126.);
void main(){
  float id = float(gl_VertexID);
  vec2 cell = vec2(mod(id, G.x), floor(id / G.x));
  vec2 q = (cell + .5) / G;
  float h = hash(cell + uSeed), h2 = hash(cell*1.7 + 3.1);
  float age = (uT - front(q)) / .4;
  float m = M(q);
  gl_Position = vec4(2., 2., 0., 1.); gl_PointSize = 1.; vCol = vec4(0.); vRot = 0.;
  if (age <= 0. || age >= 1. || m < .4) return;
  vec2 pos = q; float size; vec3 col = F(q);
  ${kind === 'petals' ? `
  if (h > .2) return;
  float sway = sin(uTime*2.2 + h2*6.28);
  pos += vec2(sway*.05*age + .16*age*(h2-.3), -.16*age + .62*age*age);
  size = uRes.y/126. * mix(3.2, 5.4, h2);
  vec3 marigold = mix(vec3(1.,.72,.08), vec3(.96,.36,.05), h2);
  col = mix(marigold, vec3(.86,.16,.27), step(.84, fract(h*37.)));
  vCol = vec4(col, 1.-ss(.75,1.,age));
  vRot = uTime*(h2-.5)*6. + h*40.;` : `
  vec2 drift = vec2(noise(q*8.+uTime*.6+uSeed), noise(q*8.-uTime*.5+9.)) - .5;
  pos += vec2(.10*age + .34*age*age, -.05*age - .22*age*age) * (.5+h) + drift*.26*age;
  size = uRes.y/126. * 1.5 * (1.-age*.7);
  col = mix(col, vec3(.29,.26,.25), ss(.1,.8,age));
  vCol = vec4(col, 1.-ss(.45,1.,age));`}
  gl_Position = vec4(pos.x*2.-1., 1.-pos.y*2., 0., 1.);
  gl_PointSize = max(size, 1.);
}`;
  const DUST_FS = `#version 300 es
precision highp float; in vec4 vCol; in float vRot; out vec4 o;
void main(){ if (vCol.a < .01) discard; o = vCol; }`;
  const PETAL_FS = `#version 300 es
precision highp float; in vec4 vCol; in float vRot; out vec4 o;
void main(){
  vec2 p = gl_PointCoord*2.-1.; float c=cos(vRot), s=sin(vRot); p = mat2(c,-s,s,c)*p;
  p.y *= 1.75; float r = length(p);
  if (r > 1. || vCol.a < .01) discard;
  o = vec4(vCol.rgb * mix(1.12, .74, r) , vCol.a * smoothstep(1., .85, r));
}`;

  const effects = [
    { id: 'teleport', name: 'Instant Teleport', ms: 1300, sound: 'zap', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y; vec3 c=P(uv);
  float build=ss(0.,.45,p), row=floor(uv.y*70.), tick=floor(uTime*mix(22.,9.,uCalm));
  float off=(hash(vec2(row,tick))-.5)*.11*build*step(.55,hash(vec2(row+7.,tick)));
  float sx=mix(1.,.012,ss(.48,.82,p)), sy=mix(1.,1.5,ss(.55,.9,p));
  vec2 q=vec2(uBox.x+(uv.x-off-uBox.x)/sx, uBox.y+(uv.y-uBox.y)/sy);
  float vis=1.-ss(.82,.93,p);
  for(int i=1;i<4;i++){ float s=float(i)*.035*build;
    vec4 a=person(q+vec2(s,0.)), b=person(q-vec2(s,0.));
    c=mix(c,a.rgb*vec3(.55,.9,1.),a.a*.22*build*vis); c=mix(c,b.rgb*vec3(.55,.9,1.),b.a*.22*build*vis); }
  vec4 k=person(q);
  c=mix(c,mix(k.rgb,vec3(.78,.95,1.),ss(.42,.8,p)*.85),k.a*vis);
  float d=abs(uv.x-uBox.x)*asp;
  c+=vec3(.55,.88,1.)*exp(-d*55.)*bell(p,.6,.99)*ss(uBox.w*1.7,uBox.w*.4,abs(uv.y-uBox.y));
  return c;
}` },

    { id: 'dust', name: 'Snap to Dust', ms: 3200, sound: 'dust', tail: 'plate', particles: 'dust', fs: `
vec3 effect(vec2 uv){
  float th=front(uv), g=ss(th,th+.03,uT);
  vec3 c=mix(F(uv),P(uv),g);
  c+=vec3(1.,.42,.12)*M(uv)*ss(.05,0.,abs(uT-th-.012))*.55*step(.02,uT);
  return c;
}` },

    { id: 'portal', name: 'Spark Portal', ms: 2600, sound: 'portal', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y; vec2 ctr=vec2(uBox.x,mix(uBox.y,.5,.5));
  vec2 d=(uv-ctr)*vec2(asp,1.); float r=length(d), a=atan(d.y,d.x);
  float R=.43*easeOut(ss(0.,.26,p))*(1.-ss(.78,.95,p));
  float n=noise(vec2(cos(a),sin(a))*4.+vec2(uTime*5.,-uTime*4.));
  float edge=R+(n-.5)*.03;
  vec2 sw=rot(uTime*1.4+r*7.)*d;
  vec3 inner=mix(vec3(.02,.03,.09),vec3(.10,.30,.42),fbm(sw*5.))+vec3(.9,.5,.15)*pow(1.-clamp(abs(r-R)/.2,0.,1.),3.)*.5;
  vec3 c=mix(P(uv),inner,ss(edge,edge-.012,r)*step(.004,R));
  float pull=ss(.3,.76,p);
  vec2 q=ctr+(rot(pull*4.5)*d/max(1.-pull,.004))/vec2(asp,1.);
  vec4 k=person(q); c=mix(c,mix(k.rgb,vec3(1.,.6,.25),pull*.6),k.a*step(pull,.985));
  float on=ss(0.,.06,R), glow=exp(-abs(r-edge)*62.)*1.5;
  float sec=floor((a+PI)/(2.*PI)*90.), hs=hash(vec2(sec,uSeed)), fly=fract(hs*7.+uTime*(1.2+hs));
  float sp=exp(-abs(r-R-.13*fly)*150.)*step(.45,hs)*(1.-fly);
  return c+(vec3(1.,.56,.16)*glow+vec3(1.,.72,.3)*sp*1.4)*on;
}` },

    { id: 'glitch', name: 'Glitch Out', ms: 1700, sound: 'glitch', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, amp=ss(.02,.5,p), tick=floor(uTime*mix(16.,7.,uCalm));
  vec2 b=floor(uv*vec2(26.,15.)); float h=hash(vec2(b.y,tick));
  vec2 q=uv+vec2((h-.5)*.26*amp*step(.62,hash(vec2(b.y+3.,tick))),0.);
  float s=.018*amp;
  vec3 col=vec3(F(q+vec2(s,0.)).r,F(q).g,F(q-vec2(s,0.)).b);
  float m=max(M(q),max(M(q+vec2(s,0.)),M(q-vec2(s,0.))));
  float gone=step(hash(b+uSeed),ss(.35,.92,p));
  vec3 c=mix(P(uv),col*(.93+.07*sin(uv.y*uRes.y*1.6)),m*(1.-gone));
  float bar=step(.93,hash(vec2(floor(uv.y*60.),tick+5.)))*step(abs(uv.x-uBox.x),uBox.z*1.2)*bell(p,.1,1.);
  return mix(c,mix(vec3(.05,.95,.9),vec3(.98,.1,.45),step(.5,h)),bar*.6);
}` },

    { id: 'beam', name: 'Beam Me Up', ms: 2600, sound: 'beam', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y, d=ss(.18,.82,p)*1.3-.15;
  float n=mix(noise(uv*vec2(110.*asp,110.)),noise(uv*vec2(34.*asp,9.)+uTime),.45);
  float alive=ss(d-.12,d+.12,n), m=M(uv);
  vec3 c=mix(P(uv),mix(F(uv),vec3(.72,.9,1.),bell(p,.0,.95)*.6),m*alive);
  float near=0.; for(int i=0;i<6;i++){ float a=float(i)*1.047; near=max(near,M(uv+vec2(cos(a)/asp,sin(a))*.025)); }
  vec2 g=vec2(150.*asp,150.); float tw=hash(floor(uv*g)+floor(uTime*10.));
  c+=vec3(.95,.97,1.)*ss(.93,1.,tw)*near*bell(p,.05,1.)*1.1;
  float x=(uv.x-uBox.x)/max(uBox.z*1.05,.05);
  c+=vec3(.35,.62,1.)*exp(-x*x*x*x*2.)*bell(p,0.,1.)*(.28+.12*noise(vec2(uv.x*60.,uv.y*2.-uTime*3.)));
  return c;
}` },

    { id: 'blackhole', name: 'Black Hole', ms: 2800, sound: 'suck', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y, pull=ss(.12,.84,p); vec2 as=vec2(asp,1.), ctr=uBox.xy;
  vec2 d=(uv-ctr)*as; float r=length(d), R=.12*bell(p,.04,1.);
  vec2 lens=d*(1.-R*R*2.2/(r*r+.004)*.5);
  vec3 c=P(ctr+rot(R*1.2*exp(-r*4.))*lens/as);
  vec2 q=ctr+(rot(pull*9.*exp(-r*1.8))*d/max(pow(1.-pull,1.35),.004))/as;
  vec4 k=person(q); c=mix(c,k.rgb*mix(1.,.55,pull),k.a*step(pull,.985));
  c*=ss(R*.86,R*1.02,r+step(R,.001));
  float a=atan(d.y,d.x), sw=.55+.45*sin(a*2.-uTime*7.);
  return c+mix(vec3(1.,.45,.12),vec3(1.,.86,.6),sw)*exp(-abs(r-R*1.16)*70.)*sw*ss(0.,.05,R)*1.5;
}` },

    { id: 'smoke', name: 'Ninja Smoke', ms: 2600, sound: 'puff', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y;
  vec2 d=(uv-vec2(uBox.x,mix(uBox.y,.6,.5)))*vec2(asp,1.); d.y+=ss(.35,1.,p)*.22;
  float r=length(d*vec2(.92,1.)), n=fbm(d*3.2+vec2(uSeed,uTime*.35)), n2=fbm(d*6.+vec2(-uTime*.3,uSeed));
  float grow=easeOut(ss(0.,.34,p))*1.25;
  float dens=ss(0.,.28,grow-r+(n-.5)*.55)*(1.-ss(.42,.98,p+(n2-.5)*.34));
  vec3 c=mix(F(uv),P(uv),ss(.33,.42,p));
  vec3 smoke=mix(vec3(.27,.28,.34),vec3(.88,.89,.93),ss(.2,.85,n*.6+n2*.5-d.y*.25));
  c=mix(c,smoke,clamp(dens*1.15,0.,1.));
  return c+vec3(1.,.9,.7)*bell(p,0.,.13)*exp(-r*5.)*mix(.7,.25,uCalm);
}` },

    { id: 'derez', name: '8-Bit Derez', ms: 2000, sound: 'bits', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y, n=exp2(floor(mix(7.6,4.2,ss(0.,.55,p))));
  vec2 g=vec2(floor(n*asp),n), cell=floor(uv*g), q=(cell+.5)/g;
  vec3 col=floor(F(q)*6.+.5)/6.;
  float top=clamp((q.y-uBox.y+uBox.w)/max(2.*uBox.w,.1),0.,1.);
  float gone=step(hash(cell+uSeed)*.45+(1.-top)*.5,ss(.48,.94,p)*1.02);
  float m=step(.4,M(q));
  float hot=m*(1.-gone)*step(hash(cell+uSeed)*.45+(1.-top)*.5,ss(.48,.94,p)*1.02+.07)*step(.48,p);
  return mix(mix(P(uv),col,m*(1.-gone)),vec3(.35,1.,.72),hot*.75);
}` },

    { id: 'crt', name: 'TV Off', ms: 1100, sound: 'tvoff', tail: 'open', end: 'hold', noPlate: true, fs: `
vec3 effect(vec2 uv){
  float p=uT, sy=mix(1.,.004,ss(.08,.5,p)), sx=mix(1.,.0,ss(.55,.92,p));
  vec2 q=.5+(uv-.5)/vec2(max(sx,.0005),sy);
  vec2 i=step(vec2(0.),q)*step(q,vec2(1.));
  vec3 c=(F(q)*(1.+3.*ss(.2,.5,p))+ss(.3,.5,p)*.6)*i.x*i.y*(1.-ss(.88,.95,p));
  float g=exp(-abs(uv.y-.5)*120.)*ss(sx*.5+.02,sx*.5-.02,abs(uv.x-.5))*bell(p,.3,.98);
  return c*(.9+.1*sin(uv.y*uRes.y*1.5))+vec3(.75,.9,1.)*g;
}` },

    // More playful exits.
    { id: 'badnet', name: 'Bad Connection', ms: 3000, sound: 'dropout', tail: 'open', end: 'hold', noPlate: true, fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y, n=mix(140.,26.,ss(.05,.55,p)), tick=floor(uTime*3.);
  vec2 b=floor(uv*vec2(12.,9.));
  vec2 q=uv+vec2((hash(b+floor(p*9.))-.5)*.05*step(.8,hash(b+4.+floor(p*9.))),0.)*bell(p,.05,.8);
  vec2 g=vec2(n*asp,n), qb=(floor(q*g)+.5)/g;
  vec3 c=mix(textureLod(uS,qb,0.).rgb,textureLod(uS,q,0.).rgb,.25);
  c=mix(c,vec3(luma(c)),ss(.1,.6,p)*.5)*mix(1.,.5,ss(.3,.65,p));
  vec2 d=(uv-.5)*vec2(asp,1.); float r=length(d), a=atan(d.y,d.x);
  float ring=ss(.008,.004,abs(r-.055)), sweep=fract((a/(2.*PI))-uTime*.8);
  return mix(c,vec3(.95),ring*mix(.18,1.,sweep*sweep)*ss(.45,.6,p));
}` },

    { id: 'rocket', name: 'Diwali Rocket', ms: 3600, sound: 'rocket', tail: 'plate', fs: `
vec3 burst(vec2 d, float t, vec3 col, float sd){
  if(t<=0.||t>=1.) return vec3(0.);
  vec3 s=vec3(0.);
  for(int k=0;k<3;k++){
    float N=22.+float(k)*7., fk=float(k)*11.+sd, y=d.y-t*t*.10;
    float a=atan(y,d.x), id=floor((a+PI)/(2.*PI)*N), h=hash(vec2(id,fk));
    float ca=(id+.5)/N*2.*PI-PI, R=(.13+.24*h+.05*float(k))*easeOut(t*1.1);
    float ds=length(vec2(d.x,y)-R*vec2(cos(ca),sin(ca)));
    s+=mix(col,vec3(1.,.95,.8),h*.5)*.0042/(ds+.0035)*ss(1.,.35,t)*step(.12,h)*ss(.06,.02,ds);
  }
  return s;
}
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y; vec2 as=vec2(asp,1.), L=vec2(uBox.x,min(.86,uBox.y+.2));
  float shr=ss(.03,.24,p), rise=ss(.2,.5,p);
  vec3 c=P(uv)*(1.-.45*bell(p,.1,1.));
  vec2 q=L+((uv-L)*as*rot(shr*3.)/max(1.-shr,.004))/as;
  vec4 k=person(q); c=mix(c,mix(k.rgb,vec3(1.,.8,.4),shr),k.a*step(shr,.985));
  vec2 H=vec2(L.x+sin(rise*9.)*.008,mix(L.y,.27,rise)); vec2 d=(uv-H)*as;
  float fly=ss(.18,.24,p)*(1.-ss(.49,.52,p));
  float trail=exp(-abs(d.x)*(70.+90.*noise(vec2(uv.y*40.,uTime*9.))))*step(0.,d.y)*exp(-d.y*7.);
  c+=(vec3(1.,.62,.2)*trail*1.3+vec3(1.,.93,.7)*.006/(length(d)+.004))*fly;
  vec2 b0=vec2(L.x,.27);
  c+=burst((uv-b0)*as,(p-.5)/.42,vec3(1.,.55,.12),uSeed);
  c+=burst((uv-b0-vec2(-.24,.07))*as,(p-.58)/.38,vec3(.2,.85,.5),uSeed+3.);
  c+=burst((uv-b0-vec2(.24,.03))*as,(p-.64)/.35,vec3(.95,.2,.5),uSeed+7.);
  return c;
}` },

    { id: 'petals', name: 'Marigold Petals', ms: 3400, sound: 'chime', tail: 'plate', particles: 'petals', fs: `
vec3 effect(vec2 uv){
  float th=front(uv), g=ss(th,th+.05,uT);
  vec3 warm=mix(F(uv),vec3(1.,.66,.15),ss(th-.12,th,uT)*M(uv)*.6);
  return mix(warm,P(uv),g);
}` },

    { id: 'erase', name: 'Rub Me Out', ms: 3400, sound: 'scribble', tail: 'plate', fs: `
vec3 effect(vec2 uv){
  float p=uT, asp=uRes.x/uRes.y, m=M(uv);
  vec2 lo=uBox.xy-uBox.zw*1.12, sz=uBox.zw*2.24; vec2 b=clamp((uv-lo)/sz,0.,1.);
  float draw=ss(0.,.08,p*3.2-b.y*.9+(noise(uv*22.)-.5)*.12);
  vec3 body=mix(F(uv),pencil(uv),draw);
  float N=6., e=ss(.4,.93,p)*(N+.3), row=floor(b.y*N), dir=mod(row,2.);
  float along=row+mix(b.x,1.-b.x,dir)*.92;
  float rub=ss(-.05,.06,e-along+(noise(uv*vec2(60.,34.))-.5)*.22);
  vec3 c=mix(P(uv),body,m*(1.-rub));
  float er=min(floor(e),N-1.), fx=clamp((e-er)/.92,0.,1.); fx=mix(fx,1.-fx,mod(er,2.));
  vec2 h=lo+sz*vec2(fx,(er+.5)/N), d=(uv-h)*vec2(asp,1.); d=rot(.45+sin(uTime*26.)*.08)*d;
  float box=ss(.004,0.,max(abs(d.x)-.062,abs(d.y)-.034));
  vec3 rubber=mix(vec3(.93,.45,.52),vec3(.27,.42,.75),step(.018,d.x))*(1.-.18*ss(.0,.034,d.y));
  return mix(c,rubber,box*ss(.38,.42,p)*(1.-ss(.92,.95,p)));
}` },
  ];

  const looks = [
    { id: 'aura', name: 'Power Up', fs: `
vec3 effect(vec2 uv){
  float asp=uRes.x/uRes.y, m=M(uv), g=0.;
  for(int i=1;i<13;i++){ float f=float(i);
    vec2 q=uv+vec2((noise(vec2(uv.x*16.+f,uv.y*7.+uTime*4.))-.5)*.045,f*.013);
    g+=(M(q)+M(q+vec2(.02/asp,0.))+M(q-vec2(.02/asp,0.)))/3.*(1.-f/14.); }
  g=clamp(g/5.2,0.,1.)*(.62+.5*fbm(vec2(uv.x*11.,uv.y*6.+uTime*3.2)));
  vec3 fire=mix(vec3(1.,.5,.06),vec3(1.,.93,.55),ss(.25,.85,g));
  return mix(F(uv)+fire*g*1.05,F(uv)*vec3(1.1,1.05,.92)+vec3(.05,.03,0.),m);
}` },
    { id: 'ghost', name: 'Ghost', fs: `
vec3 effect(vec2 uv){
  vec2 q=uv+vec2(sin(uv.y*26.+uTime*2.1)*.004,0.); vec4 k=person(q);
  vec3 g=mix(k.rgb,vec3(luma(k.rgb))*vec3(.72,.95,1.12)+.06,.8);
  float fade=.34+.16*ss(.95,.3,uv.y)+.05*sin(uTime*1.7);
  return mix(P(uv),g,k.a*fade);
}` },
    { id: 'clones', name: 'Shadow Clones', fs: `
vec3 effect(vec2 uv){
  vec3 c=P(uv); vec2 foot=vec2(uBox.x,1.);
  for(int i=0;i<4;i++){ float s=i%2==0?-1.:1., f=i<2?2.:1.;
    vec2 q=foot+(uv-foot-vec2(s*f*.2,0.))/(1.-.14*f); vec4 k=person(q);
    c=mix(c,k.rgb*(1.-.17*f),k.a); }
  vec4 k=person(uv); return mix(c,k.rgb,k.a);
}` },
    { id: 'sketch', name: 'Pencil Sketch', fs: `
vec3 effect(vec2 uv){ return mix(F(uv),pencil(uv),M(uv)); }` },
  ];

  const tails = { plate: TAIL_PLATE, open: TAIL_OPEN };
  const source = e => HEAD + e.fs + (e.tail ? tails[e.tail] : TAIL_LOOK);

  globalThis.PoofFX = { effects, looks, source, COMMON, HEAD, PARTICLE_VS, DUST_FS, PETAL_FS };
})();
