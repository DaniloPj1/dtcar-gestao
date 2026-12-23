import * as THREE from 'three';
import {EffectComposer} from './lib/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from './lib/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from './lib/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from './lib/jsm/postprocessing/OutputPass.js';

/* Núcleo do Jarvis em WebGL (three.js, MIT): esfera de malha luminosa, partículas, órbitas azul e dourada,
   base holográfica com feixe de luz e os especialistas como pontos na órbita azul. */
window.CORE3D=function(canvas){
  var renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:false,alpha:false,powerPreference:'high-performance'});
  var scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,.1,100);
  camera.position.set(0,1.3,8.2);camera.lookAt(0,.15,0);
  var Q={alta:{dpr:2,bloom:1,part:3500,fps:60},media:{dpr:1.25,bloom:.75,part:1800,fps:30},baixa:{dpr:1,bloom:0,part:700,fps:24}},q='media',dark=true,amp=0,orbit=0.14,t0=performance.now();
  var COL={dark:{bg:0x020a1c,blue:0x2f9bff,cyan:0x6fe9ff,gold:0xffb84a,blend:THREE.AdditiveBlending},light:{bg:0xe6effb,blue:0x0a58d0,cyan:0x0b86b5,gold:0xc77a00,blend:THREE.NormalBlending}};
  var mats=[],core=new THREE.Group();core.position.y=.55;scene.add(core);
  function M(base,color,op){var m=new base({color:color,transparent:true,opacity:op,depthWrite:false});mats.push([m,op]);return m;}
  /* esfera de malha */
  var ico=new THREE.IcosahedronGeometry(1.3,3),wire=new THREE.LineSegments(new THREE.WireframeGeometry(ico),M(THREE.LineBasicMaterial,0x6fe9ff,.55));core.add(wire);
  var ico2=new THREE.IcosahedronGeometry(1.0,2),wire2=new THREE.LineSegments(new THREE.WireframeGeometry(ico2),M(THREE.LineBasicMaterial,0x2f9bff,.45));core.add(wire2);
  var vp=new THREE.Points(new THREE.IcosahedronGeometry(1.3,2),M(THREE.PointsMaterial,0xbff4ff,.95));vp.material.size=.045;core.add(vp);
  var glowMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{c:{value:new THREE.Color(0x2f9bff)},k:{value:1.2}},
    vertexShader:'varying vec3 n;void main(){n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform vec3 c;uniform float k;varying vec3 n;void main(){float f=pow(1.-abs(dot(n,vec3(0.,0.,1.))),2.2);gl_FragColor=vec4(c*f*k,f*.8);}'});
  var glow=new THREE.Mesh(new THREE.SphereGeometry(1.42,48,32),glowMat);core.add(glow);
  /* órbitas */
  function ring(rx,rz,thick,color,op,rotx,rotz){var m=new THREE.Mesh(new THREE.TorusGeometry(1,thick,6,200),M(THREE.MeshBasicMaterial,color,op));m.scale.set(rx,rz,1);var g=new THREE.Group(),sp=new THREE.Group();m.rotation.x=Math.PI/2;sp.add(m);g.add(sp);g.rotation.x=rotx;g.rotation.z=rotz;core.add(g);return sp;}
  var ringA=ring(2.55,1.1,.012,0x2f9bff,.95,.42,.32),ringB=ring(2.75,1.0,.012,0xffb84a,.95,-.5,-.38);
  var ringC=ring(1.9,1.9,.006,0x6fe9ff,.5,1.2,.2);
  /* partículas */
  var N=4000,pos=new Float32Array(N*3),rnd=[];for(var i=0;i<N;i++){var r=1.5+Math.random()*2.6,th=Math.random()*6.283,ph=Math.acos(2*Math.random()-1);pos[i*3]=r*Math.sin(ph)*Math.cos(th);pos[i*3+1]=r*Math.cos(ph)*.8;pos[i*3+2]=r*Math.sin(ph)*Math.sin(th);}
  var pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(pos,3));pg.setDrawRange(0,1800);
  var pts=new THREE.Points(pg,M(THREE.PointsMaterial,0x9fe8ff,.8));pts.material.size=.03;core.add(pts);
  var RN=260,rp=new Float32Array(RN*3),rs=[];for(i=0;i<RN;i++){var a=Math.random()*6.283,rr=Math.random()*1.1;rp[i*3]=Math.cos(a)*rr;rp[i*3+1]=-2+Math.random()*3.2;rp[i*3+2]=Math.sin(a)*rr;rs.push(.3+Math.random()*.9);}
  var rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.BufferAttribute(rp,3));var rise=new THREE.Points(rg,M(THREE.PointsMaterial,0x6fe9ff,.9));rise.material.size=.035;core.add(rise);
  /* base holográfica e feixe */
  var base=new THREE.Group();base.position.y=-1.55;scene.add(base);
  [[1.3,1.34,.9],[1.9,1.93,.7],[2.5,2.53,.5],[3.2,3.22,.35]].forEach(function(r){var m=new THREE.Mesh(new THREE.RingGeometry(r[0],r[1],128),M(THREE.MeshBasicMaterial,0x6fe9ff,r[2]));m.rotation.x=-Math.PI/2;base.add(m);});
  var dash=[];for(i=0;i<3;i++){var m=new THREE.Mesh(new THREE.RingGeometry(1.55+i*.6,1.62+i*.6,64,1,0,2.2),M(THREE.MeshBasicMaterial,i?0x2f9bff:0xffb84a,.9));m.rotation.x=-Math.PI/2;base.add(m);dash.push(m);}
  var disc=new THREE.Mesh(new THREE.CircleGeometry(3.3,64),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{c:{value:new THREE.Color(0x2f9bff)}},vertexShader:'varying vec2 u;void main(){u=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform vec3 c;varying vec2 u;void main(){float d=length(u)/3.3;float a=pow(1.-d,2.)*.45;gl_FragColor=vec4(c,a);}'}));disc.rotation.x=-Math.PI/2;base.add(disc);
  var beamMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,uniforms:{c:{value:new THREE.Color(0x6fe9ff)},t:{value:0}},
    vertexShader:'varying float y;void main(){y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform vec3 c;uniform float t;varying float y;void main(){float h=(y+1.7)/3.4;float a=(1.-h)*.12*(.75+.25*sin(y*18.-t*3.));gl_FragColor=vec4(c,a);}'});
  var beam=new THREE.Mesh(new THREE.CylinderGeometry(.95,1.45,3.4,48,1,true),beamMat);beam.position.y=-1.55+1.7;scene.add(beam);
  /* especialistas na órbita azul */
  var nodes=[],hit=[],ray=new THREE.Raycaster(),NW=new THREE.Group();ringA.add(NW);
  function setNodes(list){while(NW.children.length)NW.remove(NW.children[0]);nodes=[];hit=[];
    list.forEach(function(n,i){var g=new THREE.Group(),s=new THREE.Mesh(new THREE.SphereGeometry(.06,16,12),new THREE.MeshBasicMaterial({color:n.color})),h=new THREE.Mesh(new THREE.SphereGeometry(.2,10,8),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
      var halo=new THREE.Mesh(new THREE.SphereGeometry(.12,16,12),new THREE.MeshBasicMaterial({color:n.color,transparent:true,opacity:.28,blending:THREE.AdditiveBlending,depthWrite:false}));
      g.add(s);g.add(halo);g.add(h);h.userData.id=n.id;g.userData={id:n.id,a:i/list.length*6.283,s:s,halo:halo,work:n.work,sel:n.sel};NW.add(g);nodes.push(g);hit.push(h);});}
  function updNodes(list){list.forEach(function(n){for(var i=0;i<nodes.length;i++)if(nodes[i].userData.id===n.id){var u=nodes[i].userData;u.s.material.color.set(n.color);u.halo.material.color.set(n.color);u.work=n.work;u.sel=n.sel;}});}
  /* pós-processamento */
  var comp=new EffectComposer(renderer),rp1=new RenderPass(scene,camera),bloom=new UnrealBloomPass(new THREE.Vector2(256,256),.7,.4,.5);comp.addPass(rp1);comp.addPass(bloom);comp.addPass(new OutputPass());
  var W=300,H=300;
  function applyQ(){var c=Q[q];renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,c.dpr));renderer.setSize(W,H,false);comp.setPixelRatio(Math.min(window.devicePixelRatio||1,c.dpr));comp.setSize(W,H);bloom.strength=dark?c.bloom*(W<500?.45:1):0;pg.setDrawRange(0,W<500?Math.round(c.part*.35):c.part);}
  function applyTheme(){var c=dark?COL.dark:COL.light;scene.background=new THREE.Color(c.bg);
    mats.forEach(function(p){p[0].blending=c.blend;p[0].needsUpdate=true;});
    wire.material.color.set(c.cyan);wire2.material.color.set(c.blue);vp.material.color.set(dark?0xbff4ff:0x0a58d0);pts.material.color.set(dark?0x9fe8ff:0x0a58d0);rise.material.color.set(c.cyan);
    ringA.children[0].material.color.set(c.blue);ringB.children[0].material.color.set(c.gold);ringC.children[0].material.color.set(c.cyan);
    dash[0].material.color.set(c.gold);dash[1].material.color.set(c.blue);dash[2].material.color.set(c.blue);
    base.children.forEach(function(m){if(m.material&&m.material.color&&m.material.isMeshBasicMaterial&&dash.indexOf(m)<0)m.material.color.set(c.cyan);});
    glowMat.uniforms.c.value.set(c.blue);glowMat.blending=dark?THREE.AdditiveBlending:THREE.NormalBlending;glowMat.uniforms.k.value=dark?.75:.22;beamMat.uniforms.c.value.set(c.cyan);beamMat.blending=c.blend;
    mats.forEach(function(p){p[0].opacity=dark?p[1]:Math.min(1,p[1]*.9);});applyQ();}
  applyTheme();
  var api={
    resize:function(w,h){W=Math.max(2,w|0);H=Math.max(2,h|0);camera.aspect=W/H;camera.fov=W/H<.9?46:36;camera.updateProjectionMatrix();applyQ();},
    setQuality:function(x){q=x;applyQ();},getQuality:function(){return q;},fps:function(){return Q[q].fps;},
    setTheme:function(d){dark=d;applyTheme();},setAmp:function(a){amp=a;},setNodes:setNodes,updateNodes:updNodes,
    compact:function(on){camera.position.set(0,on?1.0:1.3,on?6.8:8.2);},
    render:function(){var t=(performance.now()-t0)/1000,a=amp;
      wire.rotation.y=t*.15;wire2.rotation.y=-t*.22;wire2.rotation.x=t*.1;vp.rotation.y=t*.15;pts.rotation.y=t*.03;
      var s=1+a*.06+.012*Math.sin(t*2);core.scale.set(s,s,s);glowMat.uniforms.k.value=(dark?.75:.22)+a*.4;
      ringA.rotation.y=t*orbit;ringB.rotation.y=-t*orbit*.8;ringC.rotation.y=t*.2;beamMat.uniforms.t.value=t;
      dash.forEach(function(m,i){m.rotation.z=t*(.6+i*.25)*(i%2?-1:1);});
      var p=rg.attributes.position.array;for(var i=0;i<RN;i++){p[i*3+1]+=rs[i]*.012;if(p[i*3+1]>1.2)p[i*3+1]=-2;}rg.attributes.position.needsUpdate=true;
      nodes.forEach(function(g){var u=g.userData,ang=u.a;g.position.set(Math.cos(ang)*2.55,0,Math.sin(ang)*1.1);
        var pulse=u.work?1+.55*Math.sin(t*6):(u.sel?1.5:1);g.scale.setScalar(pulse);u.halo.material.opacity=u.work?.4:(u.sel?.5:.18);});
      /* o anel carrega os pontos: gira com ringA, mas o torus está deitado; os pontos usam o plano XY local do grupo */
      if(dark&&Q[q].bloom>0)comp.render();else renderer.render(scene,camera);},
    project:function(id){for(var i=0;i<nodes.length;i++)if(nodes[i].userData.id===id){var v=new THREE.Vector3();nodes[i].getWorldPosition(v);v.project(camera);return {x:(v.x*.5+.5)*W,y:(-v.y*.5+.5)*H,v:v.z<1};}return null;},
    pick:function(px,py){var v=new THREE.Vector2(px/W*2-1,-(py/H)*2+1);ray.setFromCamera(v,camera);var h=ray.intersectObjects(hit,false);return h.length?h[0].object.userData.id:null;}
  };
  api.resize(300,300);
  return api;};
window.CORE3D_READY=true;window.dispatchEvent(new Event('core3d-module'));
