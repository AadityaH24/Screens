// Living wallpapers. Each scene is one small program for the graphics card, and its clock is part of the
// scene: it can sit behind a mountain, glow on water or be written on a wet window.
// The clock is drawn to texture K. Red = time, green = date, blue = a soft glow around both.
const GLSL = `precision highp float;
uniform vec2 R,A; uniform float T,C,Z; uniform vec3 D; uniform sampler2D K;
#define PI 3.14159265
#define S(a,b,x) smoothstep(a,b,x)
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
vec2 h22(vec2 p){float n=h2(p);return vec2(n,h2(p+n+7.3));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return v;}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
float seg(vec2 p,vec2 a,vec2 b){p-=a;b-=a;return length(p-b*clamp(dot(p,b)/dot(b,b),0.,1.));}
vec3 ck(vec2 p){vec2 u=(p-A)/Z+A;u=u/vec2(R.x/R.y,1.)+.5;vec2 q=step(0.,u)*step(u,vec2(1));return texture2D(K,u).rgb*q.x*q.y*C;}
float px(){return 1.5/R.y;}
`;
const MAIN = `void main(){vec2 f=gl_FragCoord.xy;vec3 c=scene((f-.5*R)/R.y);gl_FragColor=vec4(c+(h2(f+fract(T))-.5)/160.,1);}`;

// Text for a clock. s = height, x and y = position, all as a share of the screen height, with y pointing up.
const say2 = (f, s, y, o = {}) => ({ f, s, y, x: 0, w: 400, al: 'center', ls: 0, ...o });
const tm = d => time({ h24: LIVE.h24, at: d }).join(':');
const dt = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => d.toLocaleDateString(undefined, o);
const NUM = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const words = d => { const m = Math.round(d.getMinutes() / 5) * 5 % 60, h = d.getHours() + (d.getMinutes() > 32 ? 1 : 0), H = NUM[h % 12], t = { 5: 'five', 10: 'ten', 15: 'quarter', 20: 'twenty', 25: 'twenty-five' }; return m == 0 ? [H, 'o’clock'] : m == 30 ? ['half past', H] : m < 30 ? [t[m] + ' past', H] : [t[60 - m] + ' to', H]; };

// soft = nothing in it has sharp edges, so it is drawn 1280 pixels wide at most and enlarged.
const SOFT = 1280;
const SCENES = {
  silk: { name: 'Liquid Silk', note: 'Folds of colour that never repeat. The clock is cut from clear glass.', at: [0, .03], glow: .012, soft: 1,
    text: d => [say2('Rethink', .36, .06, { w: 800, ls: -.05, t: tm(d) }), say2('Rethink', .042, -.17, { w: 600, g: 1, t: dt(d) })],
    fs: `vec3 silk(vec2 p){float t=T*.05;vec2 q=p*1.1;q+=.55*vec2(sin(q.y*1.7+t*2.1),cos(q.x*1.5-t*1.7));q+=.35*vec2(sin(q.y*2.9-t*1.3+1.),cos(q.x*2.3+t*2.3));q+=.18*vec2(sin(q.y*5.1+t),cos(q.x*4.7-t*1.1));
 float a=.5+.5*sin(q.x*1.9+t),b=.5+.5*sin(q.y*2.1-t*1.4+q.x),f=sin((q.x+q.y)*3.4+t*2.);
 vec3 c=mix(vec3(.20,.24,.82),vec3(1.,.42,.48),a);c=mix(c,vec3(.25,.72,.95),b*.65);c=mix(c,vec3(1.,.74,.5),S(.55,1.,a*b)*.8);
 float g=sin(q.x*3.1-q.y*4.3+t*1.7+f);c=mix(c,vec3(.52,.20,.85),S(.2,1.,-f)*.45);c=pow(c,vec3(.95))*(.80+.17*f+.09*g)+vec3(1.,.93,.88)*(.10*pow(max(f,0.),7.)+.08*pow(max(g,0.),9.));return c/(1.+.30*c*c);}
vec3 scene(vec2 p){vec3 c=silk(p);float e=.004;float b=ck(p).b;vec2 n=vec2(ck(p+vec2(e,0)).b-ck(p-vec2(e,0)).b,ck(p+vec2(0,e)).b-ck(p-vec2(0,e)).b);vec3 k=ck(p);
 c*=1.-(.28+.17*step(p.y,-.1))*S(0.,.6,ck(p+vec2(-.006,.012)).b)*(1.-k.r);c*=1.-.22*S(.28,.02,abs(p.x))*S(.06,.0,abs(p.y+.17))*C;vec3 g=silk(p*.82-n*.5)*.50+.52+max(dot(n,vec2(-.7,1.)),0.)*.7;c=mix(c,g,k.r*.94);return mix(c,vec3(1),k.g*.95);}` },

  rain: { name: 'Rain on Glass', note: 'City lights blurred through a wet window. The time is written in the fog with a finger.', at: [0, .06], glow: .008, soft: 1,
    text: d => [say2('Caveat', .42, .09, { w: 700, ls: .01, t: tm(d) }), say2('Caveat', .10, -.16, { w: 700, g: 1, t: dt(d) })],
    fs: `vec3 city(vec2 p){vec3 c=mix(vec3(.10,.075,.10),vec3(.02,.035,.075),S(-.4,.5,p.y));
 for(int L=0;L<4;L++){float l=float(L),s=2.6+l*1.7;vec2 q=p*s+vec2(l*3.7+T*.012*(l-1.5),l*1.3),i=floor(q),f=fract(q)-.5;vec2 r=h22(i+l*17.);float d=length(f-(r-.5)*.42);
 float rad=.17+.11*r.x,m=S(rad+.05,rad-.03,d)*(.62+.38*S(rad*.55,rad,d));float k=h2(i+l*5.+3.);vec3 z=k<.45?vec3(1.,.62,.25):k<.62?vec3(1.,.22,.18):k<.8?vec3(.25,.75,.85):vec3(1.,.9,.75);
 float tw=.7+.3*sin(T*(.3+r.y)+r.x*40.);c+=z*m*tw*step(.36,r.y)*S(.50,-.20,p.y+.12*sin(p.x*3.+l))*.62;}
 return c;}
vec3 drops(vec2 p){vec2 o=vec2(0);float clr=0.;
 for(int L=0;L<2;L++){float l=float(L),s=5.+l*4.;vec2 q=p*vec2(s,s*.36);float x=floor(q.x);float sp=.10+.13*h1(x+l*31.);q.y+=T*sp+h1(x*3.1+l)*9.;vec2 i=vec2(x,floor(q.y)),f=fract(q);vec2 r=h22(i+l*9.);if(r.x<.62-l*.12){
 float w=(r.y-.5)*.5+.09*sin(p.y*22.+r.x*30.)*.5;float u=fract(T*.13*(.6+r.x)+r.y);u=u*u*(3.-2.*u);float y=.88-.70*u;vec2 e=(f-vec2(.5+w,y))/vec2(s,s*.36);float rd=(.013+.009*r.x);e.y*=.82;float d=length(e);float m=S(rd,rd*.55,d);o+=e/rd*m;clr=max(clr,m);
 float tr=S(rd*.75,rd*.2,abs(e.x))*step(y,f.y)*S(1.,y,f.y);clr=max(clr,tr*.75);
 vec2 g=vec2(e.x,(fract(p.y*26.+r.x)-.5)/26.);float bd=S(rd*.42,rd*.15,length(g))*tr;o+=g/rd*bd*2.;clr=max(clr,bd);}}
 vec2 q=p*24.,i=floor(q),f=fract(q)-.5;vec2 r=h22(i);float a=fract(T*.03+r.x);vec2 e=f-(r-.5)*.6;float rd=.17*r.y*S(1.,.85,a)*S(0.,.1,a);float m=S(rd,rd*.4,length(e))*step(.35,r.x);o+=e/max(rd,.01)*m;clr=max(clr,m);return vec3(o,clr);}
vec3 scene(vec2 p){vec3 d=drops(p);vec3 k=ck(p+.0016*vec2(sin(p.y*90.),0));float run=0.;for(int i=1;i<5;i++){float y=float(i)*.018;run=max(run,ck(vec2(floor(p.x*46.)/46.+.01,p.y+y*(.3+h1(floor(p.x*46.))))).r*step(.80,h1(floor(p.x*46.)+3.))*S(.0065,.002,abs(fract(p.x*46.)/46.-.01))*(1.-float(i)/6.));}
 float w=max(max(k.r,k.g),run*.8);vec3 c=city(p-d.xy*.10);float fog=(.8+.2*fbm(p*3.+T*.01))*(1.-max(d.z,w*.95));
 c=mix(c*.95,c*.42+vec3(.37,.42,.52)*(.80+.30*p.y),fog*(.76+.16*S(-.35,.25,p.y)));c*=1.-(.35*w+.40*k.g)*(1.-d.z);c+=d.z*max(dot(d.xy,vec2(-.5,.7)),0.)*.20;c+=(ck(p+vec2(0,.004)).r-ck(p-vec2(0,.004)).r)*.10;return c*(1.08-.45*dot(p,p));}` },

  neon: { name: 'Neon Drive', note: 'An endless grid under a striped sun, with the time in neon tubing.', at: [0, .13], glow: .03,
    text: d => [say2('Monoton', .27, .15, { t: tm(d) }), say2('Orbitron', .030, .395, { w: 600, g: 1, ls: .3, t: dt(d).toUpperCase() })],
    fs: `vec3 sky(vec2 p){vec3 c=mix(vec3(.98,.22,.50),vec3(.20,.05,.36),S(-.12,.18,p.y));c=mix(c,vec3(.035,.02,.12),S(.1,.5,p.y));vec2 q=p*46.,i=floor(q);vec2 r=h22(i);c+=S(.09,.0,length(fract(q)-.2-r*.6))*step(.93,r.x)*(.5+.5*sin(T*(1.+r.y*2.)+r.y*30.))*S(.0,.3,p.y);
 vec2 s=p-vec2(0,.075);float d=length(s),b=s.y/.27;float cut=S(.0,.03,sin((s.y+T*.006)*92.)*.5+.5-S(.25,-.95,b)*.72);float m=S(.27,.267,d)*mix(1.,cut,step(b,.25));c=mix(c,mix(vec3(1.,.13,.48),vec3(1.,.82,.25),S(-.7,.8,b)),m);c+=vec3(1.,.25,.5)*.30*exp(-max(d-.27,0.)*7.);
 float x=abs(p.x);float h=-.13+(.05+.17*S(.18,.9,x))*(.35+.9*n1(p.x*5.+9.)+.25*n1(p.x*17.));if(p.y<h){float g=min(abs(fract(p.x*11.+p.y*6.)-.5),abs(fract(p.x*11.-p.y*6.)-.5));c=mix(vec3(.05,.015,.13),vec3(.45,.10,.65),S(.10,.0,g)*.5);c+=vec3(.0,.8,1.)*S(.006,.0,h-p.y)*.7;}
 return c;}
vec3 scene(vec2 p){float H=-.13;vec3 c;if(p.y>H){c=sky(p);}else{float z=.16/(H-p.y);float x=p.x*z;vec2 g=vec2(x*2.2,z*1.3+T*.9);vec2 w=vec2(z*2.2/R.y,z*z*1.3/.16/R.y)*1.3;vec2 a=abs(fract(g+.5)-.5);vec2 l=S(w+.030,w*.2,a)+.30*S(w+.22,vec2(0),a);float v=exp(-z*.075);
 c=mix(vec3(.05,.015,.13),vec3(.55,.10,.42),exp(-(H-p.y)*9.)*.7);vec2 m=vec2(p.x+.004*sin(p.y*140.+T*3.),2.*H-p.y);c+=vec3(1.,.25,.6)*S(.26,.0,abs(p.x))*exp(-(H-p.y)*6.)*.22;c+=vec3(.05,.85,1.)*max(l.x,l.y)*v*.85;c+=vec3(1.,.3,.75)*ck(m+vec2(0,.02)).b*.45;}
 c+=vec3(1.,.9,.95)*exp(-abs(p.y-H)*170.)*.55;vec3 k=ck(p);float fl=.93+.07*step(.06,fract(T*.37))*step(.03,fract(T*.91));c=mix(c,c*.16+vec3(.10,.0,.16),S(.0,.34,k.b)*.86*step(H,p.y)*(1.-k.g));c+=vec3(1.,.12,.55)*k.b*.95*fl;c=mix(c,vec3(1.,.90,.96),k.r*fl);c=mix(c,vec3(.55,.97,1.),k.g);return c;}` },

  aurora: { name: 'Northern Lights', note: 'Curtains of light over a still lake. The clock takes its colour from the sky.', at: [0, .15], glow: .03, soft: 1,
    text: d => [say2('Josefin', .27, .165, { w: 200, ls: .03, t: tm(d) }), say2('Josefin', .034, .0, { w: 400, g: 1, ls: .32, t: dt(d).toUpperCase() })],
    fs: `vec3 au(vec2 p){vec3 c=vec3(0);for(int i=0;i<3;i++){float l=float(i),t=T*(.05+.015*l);float x=p.x*(1.+.25*l)+l*4.;float y=-.06+l*.10+.13*sin(x*1.5+t*1.6+l)+.07*sin(x*3.7-t*2.3)+.05*n1(x*4.+t*3.);float d=p.y-y;float ray=.45+.55*n1(x*24.+3.*sin(t*2.+x*2.))*(.55+.45*n1(x*70.-t*9.));float I=S(-.03,.015,d)*exp(-max(d,0.)*(5.6-l*.9))*ray;I*=.35+.65*n1(x*1.7-t*2.+l*7.);
 c+=I*mix(mix(vec3(.15,1.,.55),vec3(.10,.85,.75),l*.5),vec3(.62,.25,.95),S(.03,.34,d));}return c;}
vec3 sky(vec2 p){vec3 a=au(p);vec3 c=mix(vec3(.02,.10,.15),vec3(.008,.018,.055),S(-.2,.45,p.y));vec2 q=p*60.,i=floor(q);vec2 r=h22(i);c+=S(.10,.0,length(fract(q)-.2-r*.6))*step(.90,r.x)*(.4+.6*r.y)*(.7+.3*sin(T*r.y*3.+r.x*90.));c+=a*.95;
 vec3 k=ck(p);c+=k.b*(a*.5+vec3(.02,.09,.08));c=mix(c,vec3(.78,1.,.93)+a*.3,k.r*.96);c=mix(c,vec3(.80,.97,.94),k.g*.9);
 float h=-.20+.17*n1(p.x*2.1+4.)*n1(p.x*1.1+2.)+.035*n1(p.x*9.)+.010*n1(p.x*32.);c=mix(c,vec3(.018,.050,.072)+.10*vec3(.1,.8,.6)*S(.03,.0,h-p.y)*n1(p.x*14.),S(-px(),px(),h-p.y));
 float x=p.x*38.,i2=floor(x),f=abs(fract(x)-.5),H=-.205+(.022+.055*h1(i2)*S(.15,.85,abs(p.x)));float tr=H-f*.16-.004*abs(fract(p.y*130.)-.5);c=mix(c,vec3(.004,.014,.022),S(-px(),px(),tr-p.y));return c;}
vec3 scene(vec2 p){float H=-.215;if(p.y>H)return sky(p);float d=H-p.y;vec2 q=vec2(p.x+(ns(vec2(p.x*5.,p.y*70.+T*.6))-.5)*(.012+d*.10),2.*H-p.y+(ns(vec2(p.x*9.,p.y*46.-T*.45))-.5)*(.01+d*.08));return sky(q)*(.62-.6*d)+vec3(.0,.012,.02)+vec3(.05,.16,.15)*exp(-d*240.);}` },

  peaks: { name: 'Misty Peaks', note: 'Sunrise fog between mountains and drifting maple leaves. The clock stands behind the ridges.', at: [0, .13], glow: .02, soft: 1,
    text: d => [say2('Gilda', .40, .175, { ls: .01, t: tm(d) }), say2('Gilda', .036, .405, { g: 1, ls: .12, t: dt(d) })],
    fs: `float rg(float x,float s,float f){return n1(x*f+s)*.62+n1(x*f*2.3+s*3.)*.26+n1(x*f*6.1+s)*.09+n1(x*f*17.+s)*.03;}
vec3 land(vec2 p){vec3 c=mix(vec3(1.,.80,.62),vec3(.93,.52,.45),S(-.05,.3,p.y));c=mix(c,vec3(.42,.36,.52),S(.18,.62,p.y));vec2 s=p-vec2(.60,.19);float d=length(s);c+=vec3(1.,.75,.45)*.35*exp(-d*4.5);c=mix(c,vec3(1.,.96,.86),S(.076,.073,d));
 vec3 k=ck(p);c=mix(c,vec3(1.,.97,.92),k.r*.93);c=mix(c,vec3(.36,.18,.24),k.g*.9);
 for(int i=0;i<5;i++){float l=float(i);float h=.17-l*.082+(.25-l*.022)*(rg(p.x+T*.0012*(l+1.),l*7.7+1.,1.5+l*.55)-.5);float m=S(-px(),px(),h-p.y);vec3 b=mix(vec3(.80,.52,.50),vec3(.13,.13,.22),l/4.);float fog=S(.0,.20,h-p.y)*(.55+.45*fbm(vec2(p.x*2.2-T*.02*(1.+l*.4),p.y*6.+l*4.)));c=mix(c,mix(b,vec3(.98,.76,.64),fog*(.80-l*.13)),m);}return c;}
vec3 leaf(vec2 p,vec3 c){for(int L=0;L<3;L++){float l=float(L),s=3.2+l*1.7;vec2 q=p*s;q.x+=T*(.12+.03*l);q.y+=T*(.20+.04*l);q.x+=.25*sin(q.y*1.3+l);vec2 i=floor(q);vec2 r=h22(i+l*23.);if(r.x>.40)continue;vec2 f=fract(q)-.5-(r-.5)*.4*vec2(1.,.8);f*=rot(T*(.5+r.y)+r.x*20.);f.y/=.35+.65*abs(cos(T*(.8+r.y)+r.y*9.));float a=atan(f.x,f.y),d=length(f);float e=.085*(.42+.58*pow(abs(cos(a*2.5)),.7))*(.75+.25*cos(a));c=mix(c,mix(vec3(.80,.16,.10),vec3(.98,.52,.14),r.y),S(e,e-.012,d)*.95);}return c;}
vec3 scene(vec2 p){float H=-.30;vec3 c;if(p.y>H)c=land(p);else{float d=H-p.y;float w=ns(vec2(p.x*4.,p.y*85.+T*.7))-.5;c=land(vec2(p.x+w*(.006+d*.09),2.*H-p.y+w*.03));c=mix(c,vec3(.55,.38,.46),.30+d*.8);c+=vec3(1.,.8,.6)*S(.32,.5,w)*exp(-abs(p.x-.6)*5.)*.7;}
 c=mix(c,vec3(1.,.84,.72),.35*exp(-abs(p.y-H)*28.));return leaf(p,c);}` },

  sea: { name: 'Jellyfish Deep', note: 'Sunbeams, plankton and slow jellyfish. The clock sways with the current.', at: [0, .05], glow: .025, soft: 1,
    text: d => [say2('Comfortaa', .30, .07, { w: 500, t: tm(d) }), say2('Comfortaa', .038, -.125, { w: 500, g: 1, ls: .06, t: dt(d) })],
    fs: `vec4 jel(vec2 p,float s,float t){p/=s;float pu=.5+.5*sin(t*1.7);p.y-=.12*sin(t*1.7+.6);float glow=exp(-length(p-vec2(0,.2))*1.7)*.55;if(abs(p.x)>1.05||p.y>1.05||p.y<-2.65)return vec4(0,0,0,glow);float w=.98-.13*pu,hh=.72+.14*pu;vec2 q=vec2(p.x/w,p.y/hh);float d=length(q);float rim=.03*cos(q.x*22.);float bell=S(1.02,.97,d)*S(-.12+rim,-.06+rim,q.y);float edge=S(.60,1.,d)*bell;float rib=pow(abs(sin(atan(q.x,q.y+.35)*8.)),10.)*bell*S(.15,.9,d);
 float ten=0.;for(int i=0;i<7;i++){float k=float(i)-3.;float y=-p.y;float x=k*.24*w*(1.-.05*y)+.13*sin(y*2.3-t*1.5+k*1.3)*S(.0,1.4,y);float L=2.1+.5*sin(k*3.);ten+=S(.045,.0,abs(p.x-x))*S(-.02,.1,y)*S(L,.3,y)*(mod(float(i),2.)<.5?1.:.6);}
 float arm=0.;for(int i=0;i<3;i++){float k=float(i)-1.;float y=-p.y;float x=k*.17+.10*sin(y*4.2-t*1.9+k*2.);arm+=S(.12+.03*sin(y*17.+k),.0,abs(p.x-x))*S(.0,.12,y)*S(1.35,.2,y);}
 return vec4(bell*.30+edge*.55+rib*.22,ten*.32,arm*.30,glow);}
vec3 scene(vec2 p){vec3 c=mix(vec3(.004,.035,.11),vec3(.02,.36,.50),S(-.55,.62,p.y+.06*sin(p.x*2.)));vec2 o=vec2(.25,.95);vec2 v=p-o;float a=atan(v.x,-v.y);float ray=n1(a*13.+T*.10)*n1(a*29.-T*.14);c+=vec3(.28,.75,.72)*ray*S(1.7,.15,length(v))*.62;
 vec2 u=p+.0055*vec2(sin(p.y*17.+T*1.1),sin(p.x*13.+T*.9));vec3 k=ck(u);c+=vec3(.1,.7,.75)*k.b*.32;c=mix(c,mix(vec3(.50,.93,.92),vec3(.93,1.,.97),S(-.05,.2,p.y)+ray*.6),k.r*.90);c=mix(c,vec3(.72,.97,.95),k.g*.9);
 for(int i=0;i<4;i++){float l=float(i);float sz=l<.5?.125:l<1.5?.072:l<2.5?.050:.035;vec2 q=vec2((l<.5?-.52:l<1.5?.60:l<2.5?.34:-.20)+.05*sin(T*.11+l*2.),(l<.5?-.06:l<1.5?.17:l<2.5?-.25:.32)+.06*sin(T*.13+l*1.7));vec4 j=jel((p-q)*rot(.22*sin(T*.17+l*2.)+(l-1.)*.12),sz,T*(.8+.1*l)+l*2.);vec3 z=l<.5?vec3(1.,.50,.78):l<1.5?vec3(.62,.60,1.):l<2.5?vec3(1.,.70,.52):vec3(.45,.9,1.);float f=l<.5?1.:.75;c=c*(1.-j.x*.35*f)+z*(j.x+j.y+j.z+j.w*.42)*f;}
 for(int L=0;L<2;L++){float l=float(L);vec2 q=p*(12.+l*10.)+vec2(sin(T*.1+l)*.6,-T*(.10+.05*l));vec2 i=floor(q),r=h22(i+l*9.);c+=vec3(.6,1.,.95)*S(.07,.0,length(fract(q)-.2-r*.6))*step(.70,r.x)*(.25+.35*sin(T*.7+r.y*30.));}
 return c*(1.-.35*dot(p,p));}` },

  space: { name: 'Orbital', note: 'A drifting nebula where planets tell the time: the near one is the hour, the far one the minute.', alone: 3.5, at: [0, 0], glow: .02, soft: 1,
    text: d => [say2('Rethink', .062, .0, { w: 700, ls: .02, t: tm(d) }), say2('Rethink', .021, -.05, { w: 500, g: 1, ls: .05, t: dt(d, { weekday: 'short', day: 'numeric', month: 'short' }) })],
    fs: `vec3 ball(vec3 c,vec2 p,vec2 q,float r,vec3 a,vec3 b,float sd){vec2 d=(p-q)/r;float l=length(d);if(l<1.02){vec3 n=vec3(d,sqrt(max(0.,1.-l*l)));vec2 L=normalize(-q);float li=clamp(dot(n,normalize(vec3(L,.55)))*1.15,0.03,1.);float bd=fbm(vec2(d.y*3.4+.5*ns(d*4.+sd),d.x*.7+T*.03+sd));vec3 z=mix(a,b,S(.25,.70,bd))*li;z+=a*pow(1.-n.z,3.)*li*.6;c=mix(c,z,S(1.02,.98,l));}c+=a*.16*exp(-max(l-1.,0.)*3.2)*step(1.,l);return c;}
float ringl(float d,float r){return S(px(),0.,abs(d-r));}
vec3 scene(vec2 p){vec2 w=p*rot(.4)*1.25+vec2(T*.0035,0);float a=fbm(w*1.5+vec2(0,3.)),b=fbm(w*2.2+a*1.9+T*.008);float e=fbm(w*4.6+b*2.);vec3 c=vec3(.016,.014,.045);c+=vec3(.36,.10,.56)*pow(b,2.6)*1.5;c+=vec3(.05,.28,.62)*pow(a,2.6)*1.6;c+=vec3(1.,.36,.40)*pow(max(b*e*1.8-.24,0.),1.9)*1.2;c*=.45+.75*S(.25,.75,e);c*=.60+.40*S(.16,.55,length(p));
 for(int L=0;L<3;L++){float l=float(L);vec2 q=(p+vec2(T*.0012*(l+1.),0))*(24.+l*20.),i=floor(q);vec2 r=h22(i+l*31.);float d=length(fract(q)-.2-r*.6);c+=mix(vec3(1.,.82,.7),vec3(.75,.86,1.),r.y)*(S(.10-.02*l,.0,d)+.10*exp(-d*14.)*step(.985,r.x))*step(.86,r.x)*(.55+.45*sin(T*(.5+r.y*2.)+r.y*60.));}
 float d=length(p);vec3 k=ck(p);float on=C;c+=vec3(1.,.72,.42)*(.16*exp(-d*7.5));c+=on*vec3(.8,.75,1.)*(ringl(d,.235)*.55+ringl(d,.385)*.45);float an=atan(p.x,p.y)/(2.*PI);
 float t12=abs(fract(an*12.+.5)-.5)/12.*2.*PI*d,t60=abs(fract(an*60.+.5)-.5)/60.*2.*PI*d;c+=on*vec3(.9,.86,1.)*(S(.0026,.0012,t12)*S(.002,.0,abs(d-.253)-.008)+S(.0018,.0006,t60)*S(.002,.0,abs(d-.400)-.005)*.65+S(.003,.0012,t12)*S(.002,.0,abs(d-.404)-.009));
 float ah=D.x*2.*PI,am=D.y*2.*PI,as=D.z*2.*PI;vec2 H=.235*vec2(sin(ah),cos(ah)),M=.385*vec2(sin(am),cos(am)),Q=.385*vec2(sin(as),cos(as));
 float tm1=fract(D.y-an);c+=on*vec3(.35,.75,1.)*S(.004,.0,abs(d-.385))*exp(-tm1*7.)*.9;float th=fract(D.x-an);c+=on*vec3(1.,.6,.35)*S(.004,.0,abs(d-.235))*exp(-th*7.)*.9;c+=on*vec3(1.)*(S(.0065,.003,length(p-Q))+.25*exp(-length(p-Q)*90.));
 if(on>.5){vec2 z=(p-H)*rot(.45);float rr=length(z*vec2(1.,3.4));float band=S(.064,.066,rr)*S(.100,.097,rr)*(.55+.45*sin(rr*520.));if(z.y>0.)c=mix(c,vec3(1.,.82,.62),band*.75);c=ball(c,p,H,.047,vec3(1.,.66,.40),vec3(.60,.25,.22),1.);if(z.y<=0.)c=mix(c,vec3(1.,.84,.66),band*.85);c=ball(c,p,M,.030,vec3(.40,.80,1.),vec3(.10,.32,.70),5.);}
 c=mix(c,vec3(1.,.97,.93),k.r);c=mix(c,vec3(.93,.86,.96),k.g);return c;}` },

  code: { name: 'Code Rain', note: 'Falling symbols on an old green screen. The time lights up inside the code.', at: [0, .02], glow: .02,
    text: d => [say2('Archivo', .46, .03, { ls: -.01, t: tm(d) })],
    fs: `float gl(vec2 f,float s){f=(f-.14)/.72;if(f.x<0.||f.y<0.||f.x>=1.||f.y>=1.)return 0.;vec2 g=floor(f*vec2(5.,6.));g.x=s>.5?abs(g.x-2.):g.x;float b=step(.47,h2(g+floor(s*311.)*1.7));vec2 e=fract(f*vec2(5.,6.));return b*S(.0,.12,e.x)*S(1.,.88,e.x)*S(.0,.12,e.y)*S(1.,.88,e.y);}
vec3 lay(vec2 p,float n,float o){vec2 q=p*vec2(n*1.35,n);vec2 i=floor(q),f=fract(q);float r=h1(i.x+o*50.);float sp=3.+7.*h1(i.x*1.7+o);float H=n*(1.2+.9*r);float y=mod(i.y+T*sp+r*H*7.,H);float fr=fract(T*sp);float lead=y/H;float tail=pow(max(1.-lead,0.),3.2);float ch=h2(i+floor(T*(.25+1.5*h2(i+3.)))*7.+o);vec2 ce=(i+.5)/vec2(n*1.35,n);vec3 k=ck(ce);float on=S(.35,.65,k.r);float g=gl(f,ch);float hd=step(y,1.);
 vec3 c=vec3(.10,.95,.38)*tail*.62*(1.-on);c+=vec3(.75,1.,.85)*hd*(1.-on)*.8;c+=mix(vec3(.45,1.,.62),vec3(.93,1.,.95),hd+tail*.6)*on*(.80+.20*sin(T*2.+h2(i)*40.));return c*g+vec3(.03,.30,.12)*(tail*.12+on*.45);}
vec3 scene(vec2 p){vec2 q=p*(1.+.035*dot(p,p));vec3 c=vec3(.004,.022,.012);c+=lay(q,24.,1.)*vec3(.22,.24,.26)*(1.-S(.0,.35,ck(q).b));c+=lay(q,58.,0.);c+=vec3(.05,.5,.2)*ck(q).b*.16;c*=.86+.14*sin(p.y*R.y*1.6);c*=1.-.62*dot(p,p);c+=vec3(.0,.02,.01)*S(.03,.0,abs(fract(p.y*.5+T*.06)-.5)-.0);return c;}` },

  town: { name: 'Pixel Town', note: 'Dusk over a tiny city with blinking windows and a night train.', at: [0, .17], glow: .008,
    text: d => [say2('Pixelify', .27, .19, { w: 600, t: tm(d) }), say2('Pixelify', .046, .36, { w: 500, g: 1, t: dt(d) })],
    fs: `vec3 scene(vec2 P){float n=180.;vec2 g=floor(P*n);vec2 p=(g+.5)/n;float b=(p.y+.28)/.78;float di=mod(g.x+g.y,2.)*.5+.25;float st=floor(b*9.+di*.9)/9.;vec3 c=mix(vec3(1.,.62,.45),vec3(.86,.34,.52),S(.0,.35,st));c=mix(c,vec3(.36,.20,.52),S(.25,.62,st));c=mix(c,vec3(.11,.09,.28),S(.55,1.,st));
 vec2 r=h22(g*.37+2.);c=mix(c,vec3(1.,.93,.80),step(.9955,r.x)*S(.05,.3,p.y)*step(.35,fract(T*.25+r.y)));vec2 m=p-vec2(.56,.27);c=mix(c,vec3(1.,.90,.70),step(length(m),.062)*step(.054,length(m-vec2(.026,.016))));
 for(int i=0;i<3;i++){float l=float(i);float x=floor((p.x+T*(.006+.004*l))*n)/n;float cl=.07*n1(x*7.+l*31.)+.045*n1(x*19.+l*9.)-.055;float y=.33-l*.15;float h=floor(cl*n)/n;c=mix(c,mix(vec3(.98,.68,.62),vec3(.62,.34,.58),.5+l*.18),step(y,p.y)*step(p.y,y+h)*.75);}
 vec3 k0=ck(P-vec2(.006,-.006)),k=ck(P);c=mix(c,vec3(.16,.09,.28),max(k0.r,k0.g*.9)*.75);c=mix(c,vec3(1.,.95,.82),max(k.r,k.g));
 for(int i=0;i<3;i++){float l=float(i);float w=(l<.5?9.:l<1.5?14.:21.)/n;float x=floor((p.x+l*.37)/w);float h=-.13-l*.075+floor((.20-l*.02)*h1(x+l*41.)*n)/n;h+=step(.72,h1(x*3.+l))*step(abs(mod(g.x+floor(l*.37*n),w*n)-floor(w*n*.5)),.5)*8./n;vec3 bc=l<.5?vec3(.46,.24,.50):l<1.5?vec3(.27,.15,.38):vec3(.12,.08,.22);if(p.y<h){c=bc;vec2 q=vec2(mod(g.x+floor(l*.37*n),w*n),g.y);vec2 cell=floor(q/vec2(3.,4.));vec2 f=mod(q,vec2(3.,4.));float on=step(.60+.06*l,h2(vec2(cell.x+x*13.,cell.y)+l*7.+floor(T*.07+h2(cell+x)*1.)*3.));if(l>.5&&f.x>.5&&f.x<2.5&&f.y>.5&&f.y<2.5&&q.x>1.&&q.x<w*n-1.&&p.y<h-3./n)c=mix(bc,h2(cell+x)>.35?vec3(1.,.80,.42):vec3(.55,.88,.90),on*(l<1.5?.62:1.));}}
 float ty=-.395;if(p.y<ty+.018){c=vec3(.075,.05,.15);if(p.y>ty+.012)c=vec3(.40,.25,.45);else if(p.y>ty-.03&&mod(g.x,26.)<4.)c=vec3(.15,.10,.24);if(p.y<ty-.03){c=vec3(.05,.045,.12);float w=floor(g.y*.5);float o=h1(w+floor(T*1.4+h1(w)*5.));c+=vec3(.95,.55,.40)*step(.80,h2(vec2(floor(g.x/(5.+4.*h1(w)))+o*3.,w)))*.30;}}
 float tx=floor((mod(T*.17,4.6)-1.6)*n);vec2 t=vec2(tx-g.x,g.y-floor((ty+.018)*n));if(t.x>0.&&t.x<150.&&t.y>=0.&&t.y<12.){float car=mod(t.x,38.);if(car>1.5){c=t.y<2.?vec3(.09,.07,.16):t.y>10.5?vec3(.93,.90,.86):t.y<4.?vec3(.89,.34,.38):vec3(.82,.80,.84);if(t.y>4.5&&t.y<9.5&&mod(car,7.)>1.8)c=vec3(1.,.86,.50);}}
 return c;}` },

  meadow: { name: 'Clear Meadow', note: 'Bright hills, fat clouds and floating bubbles. The clock is glossy, like the icons of 2007.', at: [0, .13], glow: .02, soft: 1,
    text: d => [say2('Nunito', .32, .15, { w: 900, ls: -.02, t: tm(d) }), say2('Nunito', .042, -.04, { w: 800, g: 1, t: dt(d) })],
    fs: `float cd(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+T*.02;a*=.52;}return v;}
vec3 sky(vec2 p){vec3 c=mix(vec3(.72,.94,1.),vec3(.06,.46,.88),S(-.18,.55,p.y));vec2 q=vec2(p.x*1.25+T*.010,p.y*2.1);q*=1.7;float d=cd(q+3.)-S(.05,.50,p.y)*.03;float s=cd(q+3.+vec2(.10,.20));float m=S(.50,.63,d);c=mix(c,mix(vec3(.66,.82,.95),vec3(1.),S(.10,-.12,s-d)+S(.60,.5,d)*.5),m*.96);c+=vec3(1.,.97,.8)*.32*exp(-length(p-vec2(.62,.38))*4.);return c;}
vec3 scene(vec2 p){vec3 c=sky(p);vec3 k=ck(p);vec3 kk=ck(p+vec2(-.004,.010));c=mix(c,vec3(.0,.22,.50),kk.b*.45*(1.-k.r));float up=(p.y-.15)/Z/.13;vec3 gz=mix(vec3(.02,.42,.86),vec3(.30,.80,1.),S(.1,-1.1,up));gz=mix(gz,vec3(.86,.97,1.),S(-.02,.03,up+.10*sin(p.x*2.5+1.))*(.62+.3*S(.0,1.,up)));gz+=.35*S(.92,.60,ck(p+vec2(0,.006)).r)*step(.3,up);c=mix(c,gz,k.r);c=mix(c,vec3(1.),S(.35,.6,k.b)*(1.-k.r)*.55);c=mix(c,vec3(.02,.24,.55),k.g);
 for(int i=0;i<3;i++){float l=float(i);float h=-.17-l*.095+.065*sin(p.x*(1.6+l*.5)+l*2.4+.6)+.022*sin(p.x*4.3+l);float m=S(-px(),px(),h-p.y);float d=h-p.y;float wv=sin(p.x*7.+p.y*16.+T*.9+3.*ns(p*3.+l))*.5+.5;float bl=ns(vec2(p.x*210.+sin(T*1.6+p.x*9.)*1.6,p.y*46.));vec3 g=mix(vec3(.62,.90,.20),vec3(.13,.54,.09),S(.0,.26,d));g*=.86+.17*wv+.16*(bl-.5)*S(.0,.05,d);g+=vec3(.75,.95,.35)*.38*S(.018,.0,d);c=mix(c,g,m);float dw=h2(floor(p*110.));c=mix(c,vec3(1.,.98,.85),m*step(.9935,dw)*step(1.5,l)*S(.02,.06,d)*S(.38,.2,length(fract(p*110.)-.5)));}
 for(int i=0;i<9;i++){float l=float(i);float r=.018+.040*h1(l+2.);float y=fract(h1(l*3.)+T*(.012+.012*h1(l)))*1.4-.7;vec2 q=vec2((h1(l*7.+1.)-.5)*1.9+.05*sin(T*.4+l*2.),y);vec2 d=(p-q)/r;float e=length(d);if(e<1.){float rim=pow(e,5.);vec3 ir=.5+.5*cos(6.28*(e*1.2+d.y*.35+l*.2+vec3(0,.33,.67)));c=mix(c,c*.93+ir*.35,rim*.75);c+=rim*.20+.75*S(.26,.06,length(d-vec2(-.42,.46)))+.28*S(.16,.0,length(d-vec2(.45,-.5)));c+=.05;}}
 return c;}` },

  clouds: { name: 'Cotton Sky', note: 'Pastel cloud banks at golden hour. The time is written by a skywriter.', at: [0, .14], glow: .018, soft: 1,
    text: d => [say2('Nunito', .34, .16, { w: 900, t: tm(d) }), say2('Nunito', .040, .375, { w: 800, g: 1, ls: .04, t: dt(d) })],
    fs: `float pf(float x,float s,float f){float y=0.;for(int k=0;k<3;k++){float q=x*f+s;float i=floor(q);for(int j=-1;j<2;j++){float n=i+float(j);float r=.42+.32*h1(n+s);float d=(q-n-.5-(h1(n*1.7+s)-.5)*.5)/r;y=max(y,(d*d<1.?sqrt(1.-d*d):0.)*r/f*(.9+.25*sin(T*.12+n)));}f*=1.9;s+=5.;}return y;}
vec3 scene(vec2 p){vec3 c=mix(vec3(1.,.84,.72),vec3(.98,.63,.74),S(-.15,.14,p.y));c=mix(c,vec3(.55,.56,.92),S(.05,.52,p.y));vec2 s=p-vec2(-.62,.03);c+=vec3(1.,.72,.45)*.45*exp(-length(s)*3.);c=mix(c,vec3(1.,.97,.86),S(.088,.084,length(s)));
 float wi=fbm(vec2(p.x*1.6+T*.012,p.y*7.));c=mix(c,vec3(1.,.90,.92),S(.52,.80,wi)*.45*S(-.05,.25,p.y));
 vec2 w=vec2(fbm(p*13.+T*.05),fbm(p*13.+9.-T*.04))-.47;vec3 k=ck(p+w*.030);float pu=fbm(p*20.+vec2(-T*.03,3.));float m=S(.24,.62,k.b*.62+k.r*.46+(pu-.5)*.62);float sh=ck(p+w*.030+vec2(-.007,.013)).b;vec3 cc=mix(vec3(.95,.76,.88),vec3(1.,.99,.98),S(1.,.3,sh)*.7+pu*.75);c=mix(c,cc,m*.97);c=mix(c,vec3(1.),ck(p).g*.95);
 for(int i=0;i<5;i++){float l=float(i);if(p.y>.062-l*.092+px()*2.)continue;float x=p.x+T*(.004+.004*l)+l*3.3;float h=-.13-l*.092+pf(x,l*13.,1.9+l*.35)*.42;float d=h-p.y;float mm=S(-px()*1.5,px()*1.5,d);vec3 a=mix(vec3(1.,.80,.78),vec3(.70,.55,.86),l/4.),b=mix(vec3(1.,.93,.88),vec3(.96,.72,.84),l/4.);float rim=S(.075,.0,d);vec3 z=mix(a,b,rim*.75+.30*ns(vec2(x*5.,p.y*9.)));z+=vec3(1.,.75,.5)*.22*S(.014,.0,d);c=mix(c,z,mm);}
 return c;}` },

  ink: { name: 'Ink in Water', note: 'Black ink unfolding on paper. The time is told in words.', at: [0, .02], glow: .006, soft: 1,
    text: d => { const [a, b] = words(d); return [say2('Cormorant', .17, .135, { w: 500, t: a }), say2('Cormorant', .25, -.055, { w: 500, t: b }), say2('Cormorant', .046, -.235, { w: 600, g: 1, t: dt(d) })]; },
    fs: `vec3 scene(vec2 p){float pa=fbm(p*vec2(180.,190.));vec3 c=vec3(.945,.925,.885)*(.965+.05*pa);c-=.05*dot(p,p);float t=T*.022;vec2 q=p*1.45;vec2 a=vec2(fbm(q+vec2(0,t)),fbm(q+vec2(5.2,1.3-t)));vec2 b=vec2(fbm(q+3.2*a+vec2(1.7,9.2)+t*1.4),fbm(q+3.2*a+vec2(8.3,2.8)-t*1.1));float f=fbm(q+3.4*b);
 float away=S(.16,.62,length((p-vec2(0,-.0))*vec2(.62,1.)));float side=S(-.25,.75,dot(p,normalize(vec2(1.,-.75)))+.10)*.85+S(.42,.95,-p.x+p.y*.6);float I=S(.40,.74,f*.72+b.x*.38)*clamp(side*1.25,0.,1.)*mix(.25,1.,away);float ed=S(.03,.16,I)*S(.42,.16,I);vec3 ink=mix(vec3(.20,.27,.36),vec3(.03,.035,.055),S(.25,.85,I));c=mix(c,c*mix(vec3(1),ink,.96),S(.0,.62,I));c-=ed*.055;c=mix(c,vec3(.80,.62,.32),S(.010,.002,abs(b.y-.52))*S(.45,.75,I)*(.45+.55*pa));
 vec2 s=p-vec2(-.60,.27);float sd=length(s+.004*vec2(ns(p*40.),ns(p*40.+4.)));c=mix(c,c*vec3(.83,.19,.13),S(.078,.073,sd)*(.86+.2*pa));
 vec3 k=ck(p+.0016*(vec2(ns(p*95.),ns(p*95.+7.))-.5));float under=S(.15,.6,I);float bl=S(.42,.58,k.r+(pa-.5)*.18);vec3 w=mix(vec3(.05,.055,.08),vec3(.96,.94,.90),under);c=mix(c,w,bl*.95);c=mix(c,mix(vec3(.50,.13,.10),vec3(.96,.94,.90),under),k.g*.9);return c;}` },

  dunes: { name: 'Raked Sand', note: 'Wind and a low sun move over a sand garden. The time is pressed into the sand.', at: [0, .0], glow: .010,
    text: d => [say2('Marcellus', .36, .03, { t: tm(d) }), say2('Marcellus', .046, -.20, { g: 1, ls: .10, t: dt(d) })],
    fs: `float ht(vec2 p){vec2 a=p-vec2(.62,-.24),b=p-vec2(-.68,.27);float da=length(a),db=length(b);float w=.05*sin(p.x*3.+1.+.3*sin(T*.05))+.03*sin(p.x*7.);float l=da<.262?da:db<.220?db:p.y+w;float eg=S(.007,.0,min(abs(da-.262),abs(db-.220)));vec3 k=ck(p);float c=max(S(.05,.9,k.b),k.g);float r=sin(l*150.);r=r*.5+.5;float flat_=S(.02,.35,k.b);return (r*r*.0042)*(1.-flat_*.85)-c*.016-eg*.003+.0007*ns(p*310.)+.0009*ns(p*mat2(.8,.6,-.6,.8)*190.);}
vec3 scene(vec2 p){float e=.0022;float h=ht(p);vec2 g=vec2(ht(p+vec2(e,0))-h,ht(p+vec2(0,e))-h)/e;float an=2.35+.45*sin(T*.03);vec3 L=normalize(vec3(cos(an),sin(an),.62));vec3 n=normalize(vec3(-g,1.));float d=max(dot(n,L),0.);vec3 c=mix(vec3(.42,.31,.27),vec3(1.,.93,.79),S(.10,.86,d));c*=.97+.05*h2(floor(p*R.y));
 for(int i=0;i<2;i++){vec2 q=i==0?vec2(.62,-.24):vec2(-.68,.27);float r=i==0?.115:.085;vec2 v=(p-q)*rot(.5+float(i));v.y*=1.28;float a=atan(v.y,v.x);float rr=r*(1.+.10*sin(a*2.+1.)+.06*sin(a*3.));float l=length(v);vec2 sh=(p-q+vec2(cos(an),sin(an))*r*.42)*rot(.5+float(i));sh.y*=1.28;c*=1.-.50*S(rr*1.12,rr*.80,length(sh));if(l<rr){float z=sqrt(max(0.,1.-l*l/rr/rr));vec3 m=normalize(vec3((p-q)/rr,z+.15));float k=max(dot(m,L),0.);float tx=fbm(v*26.);c=mix(c,vec3(.34,.35,.36)*(.28+1.05*k)*(.72+.55*tx),S(rr,rr-.004,l));}}
 float sw=fbm(vec2(p.x*2.2-T*.16,p.y*9.+.6*sin(p.x*2.+T*.1)));c=mix(c,vec3(1.,.93,.80),S(.56,.86,sw)*.28);float shd=fbm(p*1.1+vec2(T*.02,0.));c*=1.-.45*ck(p).g;return c*(.90+.22*S(.3,.7,shd));}` },

  shapes: { name: 'Bauhaus Tiles', note: 'Poster shapes that turn one by one. The clock takes over the middle tiles.', at: [0, 0], glow: .004,
    text: d => { const [h, m] = time({ h24: LIVE.h24, at: d }); return [...(h.padStart(2, '0') + m)].map((t, i) => say2('Archivo', .245, 0, { x: (i - 1.5) * .25, t })).concat(say2('Archivo', .036, -.172, { g: 1, t: dt(d) })); },
    fs: `vec3 pal(float k){return k<.2?vec3(1.,.565,.91):k<.4?vec3(1.,.79,.0):k<.6?vec3(.137,.627,.58):k<.75?vec3(.565,.66,.93):k<.88?vec3(.98,.35,.22):vec3(.98,.95,.88);}
vec3 scene(vec2 p){float n=4.;vec2 q=p*n+vec2(0,.5);vec2 i=floor(q),f=fract(q)-.5;vec2 r=h22(i+11.);float t=T*.16+r.x*7.;float tn=floor(t)+S(.72,1.,fract(t));float k1=h2(i+3.),k2=fract(k1+.27+.38*r.y);vec3 a=pal(k1),b=pal(k2);if(distance(a,b)<.1)b=vec3(.08);vec2 g=f*rot(tn*PI*.5);float e=px()*n;float s,ty=h2(i+29.);
 if(ty<.24)s=length(g+.5)-1.;else if(ty<.42)s=max(length(g-vec2(0,-.5))-.5,-1.);else if(ty<.56)s=length(g)-.34;else if(ty<.70)s=(g.x+g.y)*.707;else if(ty<.82)s=abs(length(g+.5)-.62)-.17;else if(ty<.92)s=abs(fract(g.x*2.5)-.5)/2.5-.1;else s=min(length(g-.25),length(g+.25))-.17;
 vec3 c=mix(a,b,S(e,-e,s));if(ty<.42&&ty>=.24)c=mix(c,vec3(.08),S(e,-e,length(g-vec2(0,-.5))-.2));
 vec2 w=(p-A)/Z+A;vec2 z=w*4.;z.x+=0.;vec2 zi=floor(vec2(z.x,z.y+.5));if(C>.5&&zi.y==0.&&zi.x>=-2.&&zi.x<2.){float j=zi.x+2.;c=j<.5?vec3(1.,.79,.0):j<1.5?vec3(1.,.565,.91):j<2.5?vec3(.98,.95,.88):vec3(.565,.66,.93);f=vec2(fract(z.x),fract(z.y+.5))-.5;e=px()*n/Z;}
 float bar=C*S(.5,.5-px(),abs(w.x))*S(.047,.047-px(),abs(w.y+.172));c=mix(c,vec3(.98,.95,.88),bar);if(bar>.5)f=vec2(0.);
 float ln=.5-max(abs(f.x),abs(f.y));c=mix(c,vec3(0),S(.022+e,.022,ln));if(C>.5){vec2 m=abs(w-vec2(0,-.047));float bx=max(m.x-.5,m.y-.172);if(bx>0.)c=mix(c,vec3(0),S(.012,.010,bx));}
 vec3 k=ck(p);return mix(c,vec3(0),max(k.r,k.g));}` },

  stars: { name: 'Starfield 95', note: 'The old screensaver, remembered fondly, with a tumbling 3D clock.', at: [0, .02], glow: .004, soft: 1,
    text: d => [say2('Rethink', .30, .02, { w: 800, t: tm(d) })],
    fs: `vec3 scene(vec2 p){vec3 c=vec3(.0,.012,.03);for(int L=0;L<9;L++){float l=float(L);float z=fract(l/9.-T*.055);float s=.12+z*2.6;vec2 q=p*s*9.*rot(l*1.3)+l*17.;vec2 i=floor(q),r=h22(i);vec2 f=fract(q)-.2-r*.6;float pw=max(S(.055*(1.7-z),.0,length(f)),0.);c+=vec3(.86,.95,1.)*pw*step(.62,r.x)*S(1.,.75,z)*S(.0,.10,z)*(1.25-z);}
 float yw=.52*sin(T*.45),pt=.26*sin(T*.33+1.);vec2 o=vec2(.045*sin(T*.21),.03*sin(T*.27+2.));float hit=0.;vec3 col=vec3(0);
 vec2 near=abs(p-A)/Z;if(near.x<.75&&near.y<.40)for(int i=0;i<22;i++){if(hit>.999)break;float d=float(i)/21.;float z=(d-.5)*.075;vec2 q=p-A-o;float per=1.+(q.x*sin(yw)*.55+q.y*sin(pt)*.5);q*=per;q.x=(q.x-z*sin(yw)*1.25)/cos(yw);q.y=(q.y-z*sin(pt)*1.25)/cos(pt);float k=ck(q+A).r;float m=S(.4,.6,k)*(1.-hit);if(m>0.){vec3 sd=mix(vec3(.0,.62,.62),vec3(.0,.18,.24),d);if(i==0){float u=q.y/Z/.13;sd=mix(vec3(.0,.70,.70),vec3(.80,1.,.93),S(-1.,1.1,u+.9*sin(q.x*3.+T*.8)*.35));sd+=.35*S(.10,.0,abs(q.x*.8+q.y-.55*sin(T*.4)));}col+=sd*m;hit+=m;}}
 return mix(c,col/max(hit,.001),clamp(hit,0.,1.));}` },

  gears: { name: 'Clockwork', note: 'A working movement on drafting paper. The gears turn and the hands keep real time.', dial: 1, at: [0, 0], glow: .006,
    text: d => [say2('JetBrains', .040, -.135, { w: 600, t: tm(d) }), say2('JetBrains', .0185, -.177, { w: 500, g: 1, t: dt(d, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase() })],
    fs: `float ln(float d,float w){return S(w+px(),w-.2*px(),abs(d));}
float gear(vec2 p,float r,float n,float a,out float in_){float d=length(p);if(d>r*1.3+.02){in_=0.;return 0.;}float t=atan(p.y,p.x)+a;float w=cos(t*n);float R1=r+.0125*clamp(w*2.6,-1.,1.);in_=S(R1+px(),R1-px(),d);float gr=abs(cos(t*n)*2.6)<1.?.0125*2.6*n*sin(t*n)/d:0.;float k=ln((d-R1)/sqrt(1.+gr*gr),.0013);k=max(k,ln(d-r*.80,.0008)*.7);k=max(k,ln(d-r*.20,.0010));k=max(k,ln(d-r*.08,.0014));float m=6.;float u=mod(t,2.*PI/m)-PI/m;vec2 q=d*vec2(cos(u),sin(u));float h=length(q-vec2(r*.50,0))-r*.175;k=max(k,ln(h,.0010));return k;}
vec3 scene(vec2 p){vec3 c=vec3(.050,.215,.450)*(1.08-.38*dot(p,p));c*=.97+.06*fbm(p*70.);vec2 g=abs(fract(p*45.+.5)-.5)/45.,G=abs(fract(p*9.+.5)-.5)/9.;c+=.050*S(px(),0.,min(g.x,g.y))+.085*S(px()*1.2,0.,min(G.x,G.y));vec3 W=vec3(.86,.94,1.);float a=T*.12;float in_;vec3 pa=c;
 #define GR(x,y,r,n,s,ph,b) {float k=gear(p-vec2(x,y),r,n,(s)*a*12./(n)+ph,in_);c=mix(c,pa*(b),in_*.88);c=mix(c,W,k*.85);}
 GR(-.700,.235,.150,24.,1.,0.,1.10) GR(-.4525,.330,.115,18.,-1.,.12,.95) GR(-.780,-.130,.225,36.,-1.,.05,1.05) GR(.600,-.255,.190,30.,1.,.0,1.08) GR(.795,.045,.165,26.,-1.,.06,.96) GR(.560,.285,.150,24.,1.,.10,1.10) GR(-.480,-.335,.130,20.,1.,.0,1.12)
 float d=length(p);float di=S(.332,.330,d);if(C>.5){c=mix(c,vec3(.040,.180,.385),di);c=mix(c,W,max(ln(d-.330,.0024),max(ln(d-.317,.0008),ln(d-.262,.0007)*.6)));float an=atan(p.x,p.y)/(2.*PI);float t60=abs(fract(an*60.+.5)-.5)/60.*2.*PI*d,t12=abs(fract(an*12.+.5)-.5)/12.*2.*PI*d;c=mix(c,W,S(.0016,.0006,t60)*S(.300,.302,d)*S(.317,.315,d));c=mix(c,W,S(.0052,.0040,t12)*S(.276,.278,d)*S(.317,.315,d));
 float k=gear(p-vec2(0,.105),.060,16.,-a,in_)*.6;c=mix(c,W,k*.7);k=gear(p-vec2(-.093,.030),.060,16.,a+.18,in_)*.6;c=mix(c,W,k*.7);
 vec3 t=ck(p);c=mix(c,W,max(t.r,t.g*.95));vec3 Y=vec3(1.,.847,.302);vec2 h=vec2(sin(D.x*2.*PI),cos(D.x*2.*PI)),m=vec2(sin(D.y*2.*PI),cos(D.y*2.*PI)),s=vec2(sin(D.z*2.*PI),cos(D.z*2.*PI));
 float q=seg(p,-h*.035,h*.165);c=mix(c,c*.55,S(.022,.004,seg(p-vec2(.004,-.007),-h*.035,h*.165))*.6);c=mix(c,Y,S(.0085+px(),.0085,q));c=mix(c,vec3(.04,.18,.385),S(.0035+px(),.0035,seg(p,h*.05,h*.145)));q=seg(p,-m*.045,m*.255);c=mix(c,c*.55,S(.018,.004,seg(p-vec2(.004,-.007),-m*.045,m*.255))*.6);c=mix(c,Y,S(.0055+px(),.0055,q));q=seg(p,-s*.06,s*.292);c=mix(c,vec3(1.,.45,.38),S(.0016+px(),.0016,q));c=mix(c,vec3(1.,.45,.38),S(.012,.0115,length(p)));c=mix(c,vec3(.04,.18,.385),S(.005,.0045,length(p)));}
 vec2 q=abs(p)-vec2(R.x/R.y*.5-.022,.478);float fr=max(q.x,q.y);c=mix(c,W,ln(fr,.0012)*.8);return c;}` },
};
// The scene that belongs to each skin.
const SCENE_OF = { glass: 'silk', minimal: 'ink', tiling: 'peaks', cyber: 'neon', tui: 'code', neu: 'clouds', clay: 'sea', brutal: 'shapes', skeu: 'rain', retro: 'stars', aero: 'meadow', pixel: 'town', nebula: 'space', blueprint: 'gears', archive: 'dunes' };
const sceneOf = c => SCENES[c.scene] ? c.scene : SCENE_OF[c.skin] || 'aurora';

const LIVE = (() => {
  const FONTS = { Rethink: 'Rethink', Caveat: 'Caveat', Monoton: 'Monoton', Orbitron: 'Orbitron', Josefin: 'Josefin', Gilda: 'Gilda', Comfortaa: 'Comfortaa', Archivo: 'Archivo', Pixelify: 'Pixelify', Nunito: 'Nunito', Cormorant: 'Cormorant', Marcellus: 'Marcellus', JetBrains: 'JetBrains' };
  const L = { h24: true };
  // Set one line of a clock on a W by H screen. Returns its box; `ink` false only measures.
  function put(c, o, W, H, ink) {
    let z = o.s * H; const font = z => `${o.f == 'Cormorant' ? 'italic ' : ''}${o.w} ${z}px ${FONTS[o.f]},sans-serif`; c.textBaseline = 'alphabetic'; c.textAlign = o.al; c.font = font(z); c.letterSpacing = o.ls * z + 'px';
    const wide = c.measureText(o.t).width, max = W * .88; if (wide > max) { z *= max / wide; c.font = font(z); c.letterSpacing = o.ls * z + 'px'; }
    // Centre on the figures themselves, because fonts place them differently within the line.
    const m = c.measureText(/^[\d:]+$/.test(o.t) ? '08' : 'Hx'), x = W / 2 + o.x * H + o.ls * z / 2, y = H / 2 - o.y * H + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, b = c.measureText(o.t);
    if (ink) { c.fillStyle = ink; c.fillText(o.t, x, y); }
    return [x - b.actualBoundingBoxLeft, y - b.actualBoundingBoxAscent, x + b.actualBoundingBoxRight, y + b.actualBoundingBoxDescent];
  }
  // A scene's clock without the scene, for use over any wallpaper: white with a soft shadow, cut to size.
  // Returns where its middle belongs, as a share of the screen.
  L.loose = (canvas, k, W, H, size, now = new Date()) => {
    const s = SCENES[k], c = canvas.getContext('2d'), d = devicePixelRatio, v = s.text(now), w = W * d, h = H * d, B = [1e9, 1e9, -1e9, -1e9], grow = b => { B[0] = Math.min(B[0], b[0]); B[1] = Math.min(B[1], b[1]); B[2] = Math.max(B[2], b[2]); B[3] = Math.max(B[3], b[3]); };
    v.forEach(o => grow(put(c, o, w, h))); const R = .33 * h; if (s.dial) grow([w / 2 - R, h / 2 - R, w / 2 + R, h / 2 + R]);
    const pad = .02 * h, bw = B[2] - B[0] + 2 * pad, bh = B[3] - B[1] + 2 * pad, z = Math.min(size * (s.alone || 1), w / bw, h / bh);
    canvas.width = Math.ceil(bw * z); canvas.height = Math.ceil(bh * z); canvas.style.width = canvas.width / d + 'px'; canvas.style.height = canvas.height / d + 'px';
    c.scale(z, z); c.translate(pad - B[0], pad - B[1]); c.shadowColor = '#000b'; c.shadowBlur = .012 * h * z; c.shadowOffsetY = .002 * h * z;
    if (s.dial) {
      const line = (a, r0, r1, t) => { c.lineWidth = t * h; c.beginPath(); c.moveTo(w / 2 + Math.sin(a) * r0 * h, h / 2 - Math.cos(a) * r0 * h); c.lineTo(w / 2 + Math.sin(a) * r1 * h, h / 2 - Math.cos(a) * r1 * h); c.stroke(); }, T = 2 * Math.PI, m = now.getMinutes() / 60;
      c.strokeStyle = '#fff'; c.lineCap = 'round'; c.lineWidth = .004 * h; c.beginPath(); c.arc(w / 2, h / 2, R - .002 * h, 0, T); c.stroke();
      for (let i = 0; i < 60; i++) line(i / 60 * T, i % 5 ? .300 : .278, .315, i % 5 ? .0016 : .006);
      line((now.getHours() % 12 + m) / 12 * T, -.035, .165, .015); line(m * T, -.045, .255, .010);
    }
    v.forEach(o => put(c, o, w, h, '#fff'));
    const [ax, ay] = s.at, cx = (B[0] + B[2]) / 2 / h - w / h / 2, cy = .5 - (B[1] + B[3]) / 2 / h;
    return [.5 + (ax + (cx - ax) * z) * h / w, .5 - (ay + (cy - ay) * z)];
  };
  function face(c, s, d) {
    const W = c.canvas.width, H = c.canvas.height; c.globalCompositeOperation = 'source-over'; c.filter = 'none'; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'lighter';
    const v = s.text(d); v.forEach(o => put(c, o, W, H, o.g ? '#0f0' : '#f00')); c.filter = `blur(${s.glow * H}px)`; v.forEach(o => put(c, o, W, H, '#00f')); c.filter = 'none';
  }
  // One canvas showing one scene at a time.
  L.Player = class {
    constructor(canvas, { cap = 1920, fps = 30 } = {}) {
      Object.assign(this, { canvas, cap, fps, low: 0, slow: 0, good: 0, wait: 60000, prog: {}, clock: true, size: 1, at: 40, face: document.createElement('canvas') });
      this.fc = this.face.getContext('2d', { willReadFrequently: false }); this.boot();
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; }); canvas.addEventListener('webglcontextrestored', () => { this.prog = {}; this.boot(); });
    }
    boot() {
      const g = this.gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' }); if (!g) return;
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); this.drawn = '';
    }
    program(k) {
      if (this.prog[k]) return this.prog[k]; const g = this.gl, p = g.createProgram();
      for (const [t, s] of [[g.VERTEX_SHADER, 'attribute vec2 v;void main(){gl_Position=vec4(v,0,1);}'], [g.FRAGMENT_SHADER, GLSL + SCENES[k].fs + MAIN]]) { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); g.attachShader(p, h); if (!g.getShaderParameter(h, g.COMPILE_STATUS) && !g.isContextLost()) console.error(k, g.getShaderInfoLog(h)); }
      g.bindAttribLocation(p, 0, 'v'); g.linkProgram(p); const u = {}; for (const n of 'RATCZDK') u[n] = g.getUniformLocation(p, n); return this.prog[k] = { p, u };
    }
    get ok() { return !!this.gl && !this.gl.isContextLost(); }
    draw(k = this.scene, now = new Date()) {
      if (!this.ok || !k) return; const g = this.gl, c = this.canvas, s = SCENES[k], { p, u } = this.program(k);
      const w = c.clientWidth || c.width, h = c.clientHeight || c.height, z = Math.min(this.fixed ? 1 : devicePixelRatio, (s.soft ? Math.min(this.cap, SOFT) : this.cap) / Math.max(w, h)) * .8 ** this.low, W = Math.max(2, Math.round(this.fixed ? c.width : w * z)), H = Math.max(2, Math.round(this.fixed ? c.height : h * z));
      if (c.width != W || c.height != H) { c.width = W; c.height = H; }
      const key = [k, W, H, L.h24, now.getHours(), now.getMinutes(), now.getDate(), this.fonts].join(); if (key != this.drawn) { this.drawn = key; const f = this.face; f.width = W; f.height = H; face(this.fc, s, now); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, f); }
      const sec = now.getSeconds(), min = now.getMinutes() + sec / 60; g.viewport(0, 0, W, H); g.useProgram(p); g.uniform2f(u.R, W, H); g.uniform2f(u.A, ...s.at); g.uniform1f(u.T, this.at); g.uniform1f(u.C, this.clock ? 1 : 0); g.uniform1f(u.Z, this.size); g.uniform3f(u.D, (now.getHours() % 12 + min / 60) / 12, min / 60, sec / 60); g.drawArrays(g.TRIANGLES, 0, 3);
    }
    show(k) { if (k != this.scene) { this.scene = k; this.at = 40; if (this.playing) this.draw(); } }
    // If this PC can't keep up, draw fewer pixels. Once it has kept up for a while, try one step back up,
    // and wait twice as long before the next try if that turned out to be too much.
    keep(d, want) {
      if (d > want * 1.6 && d < 1000) this.slow++; else { this.slow = Math.max(0, this.slow - .5); if (!this.slow) this.good += Math.min(d, 100); }
      if (this.slow > 25 && this.low < 4) { this.wait = this.tried && this.good < 30000 ? Math.min(this.wait * 2, 960000) : 60000; this.low++; this.slow = this.good = 0; this.tried = false; }
      else if (this.low && this.good > this.wait) { this.low--; this.good = 0; this.tried = true; }
    }
    play(on) {
      if (on == !!this.playing) return; cancelAnimationFrame(this.playing); this.playing = 0; if (!on) return;
      let last = performance.now(); const tick = t => {
        this.playing = requestAnimationFrame(tick); const d = t - last, want = 1000 / this.fps; if (d < want - 4) return; last = t;
        // After a long pause carry on from where it stopped. Start over now and then, before the numbers get too big for the graphics card.
        this.at += Math.min(d, 100) / 1000; if (this.at > 5400) this.at = 40;
        this.keep(d, want); this.draw(); };
      this.playing = requestAnimationFrame(tick);
    }
  };
  // Still pictures of scenes, for thumbnails and frosted panels.
  let still, busy = Promise.resolve(); const cache = {};
  L.ready = Promise.all(['800 20px Rethink', '700 20px Caveat', '20px Monoton', '600 20px Orbitron', '200 20px Josefin', '20px Gilda', '500 20px Comfortaa', '20px Archivo', '600 20px Pixelify', '900 20px Nunito', 'italic 500 20px Cormorant', '20px Marcellus', '600 20px JetBrains'].map(f => document.fonts.load(f, '0123').catch(() => {})));
  L.still = (k, clock = true, w = 480, h = 300) => {
    const id = [k, clock, w, h, L.h24].join(); return cache[id] ||= busy = busy.then(() => L.ready).then(() => new Promise(r => setTimeout(r, 12))).then(() => {
      if (!still) { still = new L.Player(document.createElement('canvas')); still.fixed = true; } if (!still.ok) return null;
      still.canvas.width = w; still.canvas.height = h; still.clock = clock; still.draw(k, new Date(2026, 0, 1, 10, 9, 36)); return still.canvas.toDataURL('image/jpeg', .86); });
  };
  // Give the graphics memory for stills back.
  L.done = () => { still?.gl?.getExtension('WEBGL_lose_context')?.loseContext(); still = null; };
  return L;
})();
