// Fundo e gráfico do quadro "Dólar e outras moedas" do Painel (pedido do Danilo em 02/12/2026; protótipo aprovado por ele).
// O fundo é o MERCADO desenhado num canvas: grade, candles que andam e respiram, símbolos de moeda subindo devagar.
// A cor do quadro segue o dia da moeda (verde = em queda, azul da oficina = estável, do roxo ao vinho = em alta) e a
// situação fica SEMPRE escrita no quadro: o desenho é só enfeite (aria-hidden). Um quadro por vez, só desenha enquanto
// algo se mexe ou a janela está à vista; quem pediu menos movimento recebe um quadro parado.
// Nada aqui usa window/document ao carregar (a regra pura é testada em node: teste/teste_moedas.mjs).

/** Situação do dia da moeda: limite de cima (variação em %), chave da cor, nome escrito e agitação dos candles */
export const NIVEIS = [[-0.05, "queda", "Em queda", .8], [0.15, "estavel", "Estável", .6], [0.45, "leve", "Alta leve", .9],
  [0.8, "alta", "Em alta", 1.2], [1.5, "forte", "Alta forte", 1.7], [Infinity, "disparada", "Disparada", 2.4]];
export function nivelDe(pct) {
  const p = Number(pct) || 0;
  if (p < NIVEIS[0][0]) return NIVEIS[0];
  return NIVEIS.find((n, i) => i > 0 && p <= n[0]) || NIVEIS[NIVEIS.length - 1];
}

/** Os dias da série do mais velho para o mais novo, em 0..1 (0 = mínima do período, 1 = máxima) */
export function normalSerie(valores) {
  const v = (valores || []).map(Number).filter(x => Number.isFinite(x));
  if (v.length < 2) return null;
  const min = Math.min(...v), max = Math.max(...v), f = max - min || 1;
  return v.map(x => (x - min) / f);
}

// Fundo do widget do dólar: o "mercado" desenhado num canvas — grade, candles que andam e respiram, símbolos de moeda
// subindo devagar. É só enfeite (aria-hidden): quem diz a situação do dia é o texto do cartão. Um quadro por vez, para
// quando a aba fica escondida, e um quadro parado para quem pediu menos movimento.
export function Mercado(w,canvas,parado){
  const ctx=canvas.getContext("2d");
  const CW=15,CORPO=9,TROCA=3.4;                    // largura de cada candle, largura do corpo, segundos até entrar um candle novo
  let W=0,H=0,dpr=1,vol=.6,t=0,ultimo=0,raf=0,vivo=true,visivel=true,px=.5,pxs=.5,slide=0,prox=TROCA,M=0;
  let O=[],C=[],Hi=[],Lo=[],tO=[],tC=[],tH=[],tL=[],base=null,glifos=[];
  const sorteio=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let x=Math.imul(s^s>>>15,1|s);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296};
  const SIM=["$","US$","€","£","₿","R$","$"];
  function medir(){
    dpr=Math.min(2,devicePixelRatio||1);W=w.clientWidth;H=w.clientHeight;if(!W||!H)return false;
    canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    const novoM=Math.ceil(W/CW)+3;
    if(base&&novoM!==M){M=novoM;montaCandles(false)}
    const r=sorteio(4242);
    glifos=Array.from({length:16},()=>{const z=.35+r()*.65;return{x:r()*W,y:r()*H,z,s:SIM[Math.floor(r()*SIM.length)],tam:16+r()*40*z+8,v:5+r()*13*z,fase:r()*6.28,a:.06+.11*z}});
    return true;
  }
  // candles a partir dos dias da moeda: cada dia vira alguns candles, com a respiração do mercado (vol) por cima
  function montaCandles(imediato){
    if(!base)return;
    const v=base.map(x=>x.v),min=Math.min(...v),max=Math.max(...v),f=max-min||1,r=sorteio(7+M);
    const nO=[],nC=[],nH=[],nL=[];let ant=null;
    for(let i=0;i<M;i++){
      const tt=i/(M-1)*(v.length-1),a=Math.floor(tt),b=Math.min(v.length-1,a+1),y=v[a]+(v[b]-v[a])*(tt-a);
      let c=.15+.7*((y-min)/f)+(r()-.5)*vol*.07;c=Math.min(.95,Math.max(.05,c));
      const o=ant==null?c:ant,pav=vol*(.02+.045*r()),pvl=vol*(.02+.045*r());
      nO.push(o);nC.push(c);nH.push(Math.max(o,c)+pav);nL.push(Math.min(o,c)-pvl);ant=c;
    }
    tO=nO;tC=nC;tH=nH;tL=nL;
    if(imediato||!O.length){O=nO.slice();C=nC.slice();Hi=nH.slice();Lo=nL.slice()}
    else while(O.length<M){O.push(tO[O.length]);C.push(tC[C.length]);Hi.push(tH[Hi.length]);Lo.push(tL[Lo.length])}
  }
  function novoCandle(){
    const r=Math.random,o=tC[M-1],c=Math.min(.95,Math.max(.05,o+(r()-.5)*vol*.12)),pav=vol*(.02+.045*r()),pvl=vol*(.02+.045*r());
    for(const a of [O,C,Hi,Lo,tO,tC,tH,tL])a.shift();
    tO.push(o);tC.push(c);tH.push(Math.max(o,c)+pav);tL.push(Math.min(o,c)-pvl);
    O.push(o);C.push(o);Hi.push(o);Lo.push(o);          // o novo candle "abre" e cresce até o alvo
    slide=CW;
  }
  const yAt=v=>H*.9-v*H*.55;
  function desenha(dt){
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
    const off=(pxs-.5)*-14;
    // grade
    ctx.lineWidth=1;ctx.strokeStyle="rgba(255,255,255,.07)";ctx.beginPath();
    for(let i=1;i<9;i++){const y=Math.round(H*i/9)+.5;ctx.moveTo(0,y);ctx.lineTo(W,y)}
    const gx=64,desl=((t*-4+slide)%gx+gx)%gx;
    for(let x=-gx+desl+off;x<W;x+=gx){const xx=Math.round(x)+.5;ctx.moveTo(xx,0);ctx.lineTo(xx,H)}
    ctx.stroke();
    // símbolos de moeda subindo
    ctx.textAlign="center";ctx.textBaseline="middle";
    for(const g of glifos){
      if(!parado){g.y-=g.v*dt;if(g.y<-60){g.y=H+60;g.x=Math.random()*W}}
      const x=g.x+Math.sin(t*.5+g.fase)*14*g.z+(pxs-.5)*-46*g.z;
      ctx.globalAlpha=g.a;ctx.fillStyle="#fff";ctx.font=`700 ${g.tam}px "Barlow Condensed","Barlow",sans-serif`;ctx.fillText(g.s,x,g.y);
    }
    ctx.globalAlpha=1;
    // candles: o de cima é cheio quando o preço subiu naquele candle e vazado quando caiu (só enfeite)
    for(let i=0;i<M;i++){
      const e=i===M-1,tick=e&&!parado?Math.sin(t*1.9)*.012:0;
      const c=C[i]+tick,h=Math.max(Hi[i],c,O[i])+(e?Math.abs(tick):0),l=Math.min(Lo[i],c,O[i]);
      const x=i*CW-CW+slide+off+CW/2,yo=yAt(O[i]),yc=yAt(c);
      ctx.strokeStyle="rgba(255,255,255,.26)";ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(x,yAt(h));ctx.lineTo(x,yAt(l));ctx.stroke();
      const top=Math.min(yo,yc),alt=Math.max(2,Math.abs(yo-yc));
      if(c>=O[i]){ctx.fillStyle="rgba(255,255,255,.24)";ctx.fillRect(x-CORPO/2,top,CORPO,alt)}
      else{ctx.strokeStyle="rgba(255,255,255,.34)";ctx.lineWidth=1.4;ctx.strokeRect(x-CORPO/2+.7,top+.7,CORPO-1.4,Math.max(1,alt-1.4))}
    }
  }
  function passo(agora){
    if(!vivo)return;raf=requestAnimationFrame(passo);
    if(document.hidden||!visivel){ultimo=agora;return}
    const dt=ultimo?Math.min(.05,(agora-ultimo)/1000):0;ultimo=agora;t+=dt;
    if(!W&&!medir())return;
    const k=1-Math.pow(.02,dt),k2=1-Math.pow(.0005,dt);
    for(let i=0;i<M;i++){O[i]+=(tO[i]-O[i])*k;C[i]+=(tC[i]-C[i])*k;Hi[i]+=(tH[i]-Hi[i])*k;Lo[i]+=(tL[i]-Lo[i])*k}
    slide+=(0-slide)*k2;pxs+=(px-pxs)*(1-Math.pow(.004,dt));
    if(t>prox){novoCandle();prox=t+TROCA+Math.random()*1.5}
    desenha(dt);
  }
  const ro=typeof ResizeObserver!=="undefined"?new ResizeObserver(()=>{if(medir()&&parado)desenha(0)}):null;if(ro)ro.observe(w);
  const io=typeof IntersectionObserver!=="undefined"?new IntersectionObserver(es=>{visivel=es.some(e=>e.isIntersecting)}):null;if(io)io.observe(canvas);
  if(parado){t=3;medir()}else raf=requestAnimationFrame(passo);
  return{
    serie(ser){base=ser;if(!M&&!medir())return;if(!M)M=Math.ceil(W/CW)+3;montaCandles(!O.length);if(parado)desenha(0)},
    volatilidade(v){vol=v;if(base&&M)montaCandles(false)},
    paralaxe(r){px=Math.min(1,Math.max(0,r))},
    parar(){vivo=false;cancelAnimationFrame(raf);if(ro)ro.disconnect();if(io)io.disconnect()}
  };
}

const N=90;
function normal(ser){
  const v=ser.map(x=>x.v),min=Math.min(...v),max=Math.max(...v),f=max-min||1,out=new Float32Array(N);
  for(let i=0;i<N;i++){const t=i/(N-1)*(v.length-1),a=Math.floor(t),b=Math.min(v.length-1,a+1),y=v[a]+(v[b]-v[a])*(t-a);out[i]=1-(y-min)/f}
  return out;
}
/** Gráfico por cima do fundo: a linha dos dias, que acompanha o cursor; vao = faixa livre do quadro onde a linha desenha */
export function Grafico(w,cv,vao0,aoIndice){
  let vao=vao0;
  const ctx=cv.getContext("2d");
  let W=0,H=0,raf=0,disp=null,from=null,to=null,t0=0,tx=null,cx=0,al=0,ultimo=-1,bt=0,bh=0,n=2;
  const yAt=v=>bt+v*bh;
  function medir(){
    const dpr=Math.min(2,devicePixelRatio||1);W=w.clientWidth;H=w.clientHeight;cv.width=W*dpr;cv.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
    if(vao){const a=vao.getBoundingClientRect(),b=w.getBoundingClientRect();bt=a.top-b.top-6;bh=a.height+12}kick();
  }
  function desenha(){
    ctx.clearRect(0,0,W,H);
    ctx.beginPath();for(let i=0;i<N;i++){const x=i/(N-1)*W,y=yAt(disp[i]);i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
    ctx.save();ctx.lineJoin="round";ctx.lineWidth=2.5;ctx.strokeStyle="rgba(255,255,255,.9)";ctx.shadowColor="rgba(0,0,0,.4)";ctx.shadowBlur=5;ctx.stroke();ctx.restore();
    ctx.lineTo(W,H);ctx.lineTo(0,H);ctx.closePath();ctx.fillStyle="rgba(255,255,255,.10)";ctx.fill();
    if(al>.01){
      const f=Math.min(1,Math.max(0,cx/W))*(N-1),a=Math.floor(f),b=Math.min(N-1,a+1),y=yAt(disp[a]+(disp[b]-disp[a])*(f-a));
      ctx.globalAlpha=al;ctx.setLineDash([5,5]);ctx.strokeStyle="rgba(255,255,255,.85)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,H);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle="#fff";ctx.strokeStyle="rgba(20,35,58,.55)";ctx.lineWidth=3;ctx.beginPath();ctx.arc(cx,y,6.5,0,7);ctx.fill();ctx.stroke();ctx.globalAlpha=1;
    }
  }
  function quadro(now){
    raf=0;const p=Math.min(1,(now-t0)/420),e=1-Math.pow(1-p,3);
    for(let i=0;i<N;i++)disp[i]=from[i]+(to[i]-from[i])*e;
    if(tx!=null){cx+=(tx-cx)*.3;al+=(1-al)*.25}else al*=.82;
    desenha();
    if(p<1||(tx!=null&&(Math.abs(tx-cx)>.3||al<.98))||(tx==null&&al>.02))kick();
  }
  function kick(){if(disp&&!raf)raf=requestAnimationFrame(quadro)}
  const ro=typeof ResizeObserver!=="undefined"?new ResizeObserver(medir):null;if(ro)ro.observe(w);
  return{
    medir,
    vao(el){vao=el;medir()},
    serie(ser){n=ser.length;const nv=normal(ser);if(!disp){disp=nv.slice();from=nv.slice();to=nv}else{from=disp.slice();to=nv}t0=performance.now();if(W)desenha();kick()},
    mover(x){if(tx==null)cx=x;tx=x;const i=Math.round(Math.min(1,Math.max(0,cx/W))*(n-1));if(i!==ultimo){ultimo=i;aoIndice(i)}kick()},
    sair(){tx=null;ultimo=-1;aoIndice(null);kick()},
    parar(){cancelAnimationFrame(raf);raf=0;if(ro)ro.disconnect()}
  };
}

