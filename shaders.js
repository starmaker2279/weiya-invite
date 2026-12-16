// 位置在 CSS 像素空間運算。螢幕像素比僅用於最後的取樣與抗鋸齒。
const common = `
precision highp float;
uniform vec2 screen,origin;
uniform float dpr, time, still;
uniform highp sampler2D wind;
uniform float stepSize;
uniform vec4 flowBox,guard;
out vec4 ink;
out float diameter;
out float ray;
float hash(float x){
  vec3 p=fract(vec3(x)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
vec4 current(vec2 p){
  if(stepSize==0. || p.x<flowBox.x || p.y<flowBox.y || p.x>flowBox.z || p.y>flowBox.w)return vec4(0.);
  vec2 uv=clamp(p/stepSize+1.,vec2(0.),vec2(textureSize(wind,0))-1.001);
  ivec2 i=ivec2(floor(uv));
  vec2 t=fract(uv);
  vec4 a=mix(texelFetch(wind,i,0),texelFetch(wind,i+ivec2(1,0),0),t.x);
  vec4 b=mix(texelFetch(wind,i+ivec2(0,1),0),texelFetch(wind,i+ivec2(1,1),0),t.x);
  return mix(a,b,t.y);
}
// 每顆光點沿用自己的亂數種子，讓偏轉、慣性和回填時間各異，飄移時不會逐格抖動。
vec2 brushed(vec2 p, float r, float s, float j){
  vec4 v=current(p);
  float force=length(v.xy);
  if(force<.08) return p;
  float age=max(0.,time-v.z);
  float grain=fract(7.23*r+11.57*s+3.71*j);
  float fade=1.-smoothstep(.21+.23*grain,1.19+.49*j,age);
  if(fade<=0.) return p;
  vec2 dir=v.xy/force;
  vec2 side=vec2(-dir.y,dir.x);
  float across=clamp(v.w/force,-1.,1.);
  // 讓同一小撮粒子共用一點氣流，再混入每顆自己的偏轉和受力差異。
  float eddy=sin(dot(p,vec2(.129,.085))+sin(dot(p,vec2(-.067,.145)))*1.65);
  float strength=smoothstep(0.,18.+25.*grain,force*(1.+.42*eddy));
  float lift=1.-exp(-(5.5+3.*grain)*age);
  float angle=4.65*(s-.5)+.46*across+.66*eddy+(j-.5)*2.8*age;
  // 大多數留在手勢附近，少數沿著彎曲的路徑飛遠。接觸的第一格就有位移。
  float reach=(5.+49.*r+50.*r*r)*(.13+.87*lift);
  vec2 move=dir*(4.+10.*lift)+rot(angle)*dir*reach;
  move+=side*(9.*lift*sin(4.1*age+3.*eddy+5.8*j));
  move.y-=lift*(2.+13.*j);
  return p+move*strength*fade;
}
void show(vec2 p,float size,float shine){
  if(guard.w>0.)ink.a*=1.-guard.w*smoothstep(guard.z-(guard.y>.5?6.:24.),guard.z,dot(p,guard.xy));
  gl_Position=vec4(((p-origin)/screen*2.-1.)*vec2(1,-1),0.,1.);
  diameter=size*dpr;
  gl_PointSize=ceil(diameter+1.);
  ray=shine;
}
`;
export const vertex = `#version 300 es
${common}
layout(location=0) in vec4 posA;
layout(location=1) in vec4 inkA;
layout(location=2) in vec4 posB;
layout(location=3) in vec4 inkB;
uniform vec4 figureA,figureB;
uniform int sceneA,sceneB;
uniform bool sampled;
uniform float progress,flap,bow,clink,knob;
out vec4 savedPoint,savedColor;
vec3 shape(vec4 samplePos,int n,float r){
  vec3 p=samplePos.xyz/32.;
  float part=samplePos.w>90.?samplePos.w-100.:samplePos.w;
  float idle=1.-still;
  if(n==0){
    if(part>0.){
      float lift=smoothstep(.27*r,.73+.27*r,flap);
      p.y+=150.;
      p.x*=1.+.054*sin(lift*3.14159)*clamp(p.y/180.,0.,1.);
      p.yz=rot(lift*2.98)*(p.yz-vec2(0.,8.))+vec2(0.,8.);
      p.y-=150.;
    }
    p.y+=74.*flap;
    p.xz=rot(.047*sin(time*.52)*idle)*p.xz;
    p.xy=rot(.009*sin(time*.53)*idle)*p.xy;
    p.y+=idle*3.*sin(time*1.04);
  }
  if(n==1){
    // 繞胸口的水平軸鞠躬，身體和雙臂使用同一個連續權重。
    float weight=1.-smoothstep(-20.,164.,p.y);
    float a=(bow*.131+idle*.009*sin(time*1.85))*weight;
    p.yz=rot(-a)*(p.yz-vec2(50.,-22.))+vec2(50.,-22.);
    p.xz=rot(idle*.028*sin(time*.91)*weight)*p.xz;
    p.y+=idle*1.9*sin(time*1.85)*weight+bow*weight*6.;
  }
  if(n==2){
    float side=sign(part);
    if(abs(part)==2.){
      p.y-=4.*sin(time*1.5+floor(p.y*.05))*idle;
    }
    if(abs(part)==3.){
      p.y+=idle*(5.*sin(time*1.9+p.x*.12)-clink*15.);
    } else {
      p.xy-=vec2(side*158.,174.);
      p.xy=rot(side*(.028*(1.-clink)+.009*sin(time*1.18)*idle))*p.xy;
      p.xy+=vec2(side*158.,174.);
    }
    // 杯口、酒面與杯座都有深度
    p.y+=p.z*.138+idle*3.*sin(time*1.12);
  }
  if(n==3){
    p.y+=idle*1.65*sin(time+p.x*.013);
    p.x+=idle*.83*sin(time*.66);
  }
  if(n==4){
    float on=smoothstep(.4*r,.6+.4*r,knob);
    if(part>.5){
      float cloud=sin(on*3.14159);
      p.x-=200.*(1.-on);
      p.xy+=cloud*vec2(8.*sin(p.y*.1+time*2.),18.*sin(p.x*.046+time*2.6)+11.*(r-.5));
    }
    else p.z=smoothstep(64.,83.,distance(p.xy,vec2(on*200.-100.,0.)));
  }
  return p;
}
// 各自的起點、終點與飛行時間。幾何、亮度和粒徑一起連續過渡。
vec4 samplePoint(vec4 point,vec4 style,vec4 pose,int id,float r){
  vec3 local=shape(point,id,r);
  float intensity=(id==4 && point.w==0.)?local.z:1.;
  float d=style.w*(point.w>90.?31.875:3.984375)*pose.z;
  return vec4(pose.xy+local.xy*pose.z,d,intensity);
}
void main(){
  float i=float(gl_VertexID);
  float r=hash(i+12.7),s=hash(i*.711+1.),j=hash(i*.531+4.9);
  bool star=posB.w>90.;
  vec4 endPoint=samplePoint(posB,inkB,figureB,sceneB,r);
  vec4 point=endPoint;
  vec3 hue=inkB.rgb;
  float bend=0.;
  if(progress<1.){
    vec4 startPoint=sampled?posA:samplePoint(posA,inkA,figureA,sceneA,r);
    vec2 travel=endPoint.xy-startPoint.xy;
    float speed=length(travel);
    vec2 axis=travel/max(1.,speed);
    float wave=sin(startPoint.x*.018-startPoint.y*.012);
    float sequence=mix(r,smoothstep(0.,1.,r),.46);
    sequence+=.46*wave*sequence*(1.-sequence);
    // 讓即將出現的表單有完整留白，越靠近欄位的光點越早起飛。
    if(sceneB==3) sequence*=1.-.74*smoothstep(guard.z-79.,guard.z+23.,dot(startPoint.xy,guard.xy));
    float span=.334+.172*j;
    float start=(1.-span)*sequence;
    // 只有進入 RSVP 時依筆順抵達。粒子起飛仍錯開，沿用原本的轉場時間。
    float landing=0.;
    if(sceneB==3 && !star){
      landing=.34+.60*(posB.z/32000.)+.056*(r-.5);
      start=min(1.-span,landing-.215)*sequence;
      span=min(span+.10*j,landing-start);
    }
    float f=smoothstep(start,start+span,progress);
    point=mix(startPoint,endPoint,f);
    hue=mix(inkA.rgb,inkB.rgb,f);
    bend=4.*f*(1.-f);
    if(bend>0.){
      // 弧線只沿此光點的路徑偏轉，兩端自然歸零。沒有共用的中途目標。
      float phase=dot(startPoint.xy,vec2(.024,.012))+time*.86;
      float roll=sin(phase+2.24*f);
      float turn=sin(dot(endPoint.xy,vec2(.017,-.022))+.73*time+1.4*s);
      float curve=roll*.54+turn*.49+(s-.5)*.82;
      float radius=min(85.,19.+.26*speed);
      point.xy+=bend*radius*(vec2(-axis.y,axis.x)*curve+vec2(.18*turn,-.32+.19*wave));
      vec3 warm=mix(vec3(1.,.47,.12),vec3(1.,.9,.64),hash(i*.349+8.));
      hue=mix(hue,warm,.76*bend);
      point.z=mix(point.z,.8+.72*hash(i*.83),bend);
      point.w*=1.-bend*(.24+.26*j);
    }
    if(sceneB==3 && !star){
      // 經過表單區的粒子提早離開，等筆尖抵達才點亮，避免預先露出整個字。
      float stroke=smoothstep(landing-.055,landing+.014,progress);
      point.w*=mix(1.,stroke,smoothstep(.29,.91,f));
    }
  }
  // 快速換頁時只保留當下的位置與顏色。手勢留在螢幕座標，不會被重複套用。
  savedPoint=point;
  savedColor=vec4(hue,1.);
  vec2 p=point.xy;
  if(star){
    float peak=pow(.5+.5*sin(time*2.16+r*23.8),3.);
    float bright=still==1.?.65:.22+.78*peak;
    float visible=1.-smoothstep(.0,.19,min(progress,1.-progress));
    ink=vec4(1.,.92,.7,bright*visible);
    show(brushed(p,r,s,j),point.z*(.69+.65*bright),1.);
    return;
  }
  vec2 local=(p-figureB.xy)/figureB.z;
  float motion=sin(.031*local.x+.023*local.y+time*.9);
  p+=figureB.z*(1.-still)*vec2(.49*motion,.36*sin(.047*local.y+time*.74+2.*s));
  p=brushed(p,r,s,j);
  float flash=(1.-still)*pow(max(0.,sin(time*1.69+6.28*s+local.x*.017)),14.)*smoothstep(.84,1.,r);
  hue+=flash*.41*smoothstep(.23,.79,hue.r);
  // 撥散後仍保留光點本身的亮度，手勢痕跡由疏密變化自然形成。
  ink=vec4(hue,point.w);
  show(p,max(point.z+flash*.68*figureB.z,.94/dpr),0.);
}`;
export const fragment = `#version 300 es
precision highp float;
in vec4 ink;
in float diameter,ray;
out vec4 color;
void main(){
  vec2 point=abs(gl_PointCoord-.5)*ceil(diameter+1.);
  float radius=diameter*.5;
  float a=1.-smoothstep(radius-.52,radius+.43,length(point));
  if(ray>.5){
    float d=min(point.x,point.y);
    float l=max(point.x,point.y)/radius;
    a=pow(max(0.,1.-l),1.95)*exp(-d*1.84)+max(0.,1.-length(point)*.39);
  }
  float alpha=min(1.,a)*ink.a;
  color=vec4(ink.rgb*alpha,alpha);
}`;
