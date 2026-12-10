// Each frame draws in output pixels; the same renderer also paints its gallery tile.
const PhotoFrames = (() => {
  const choices = {none:'なし', film:'黒フィルム', inset:'ぼかし背景', glow:'ピンクの光',
    instant:'クリップ付きポラロイド', video:'レトロビデオ', scrap:'スクラップブック', chalk:'白チョーク',
    love:'ピンクハート', vintage:'ヴィンテージプリント', moment:'The Moment.', feather:'白い羽根', journal:'Squishy Journal'};
  const blur = document.createElement('canvas');
  const grain = document.createElement('canvas');
  grain.width = grain.height = 96;
  const gc = grain.getContext('2d'), noise = gc.createImageData(96,96);
  let seed = 103;
  for (let i=0;i<noise.data.length;i+=4) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    noise.data[i]=noise.data[i+1]=noise.data[i+2]=seed&1?255:64;
    noise.data[i+3]=(seed>>>24)%27;
  }
  gc.putImageData(noise,0,0);

  function pose(id,w,h) {
    const options = {love:[.5,.51,.78,0],vintage:[.5,.5,.78,-.024],moment:[.5,.425,.66,0],chalk:[.5,.5,.79,.065],film:[.5,.5,.79,0], inset:[.5,.5,.82,0],
      instant:[.5,.46,.76,-.052], scrap:[.37,.51,.57,-.067]};
    const [x,y,k,a]=options[id]||[.5,.5,1,0];
    return new DOMMatrix().translate(x*w,y*h).rotate(a*180/Math.PI).scale(k).translate(-w/2,-h/2);
  }
  function paper(c,x,y,w,h,color) {
    c.fillStyle=color;c.fillRect(x,y,w,h);
    c.fillStyle=c.createPattern(grain,'repeat');c.fillRect(x,y,w,h);
  }
  function blurred(c,src,w,h) {
    blur.width=Math.max(5,Math.round(16*w/Math.max(w,h)));
    blur.height=Math.max(5,Math.round(16*h/Math.max(w,h)));
    blur.getContext('2d').drawImage(src,0,0,blur.width,blur.height);
    c.drawImage(blur,0,0,w,h);c.fillStyle='rgba(48,33,32,.23)';c.fillRect(0,0,w,h);
  }
  function clip(c,m) {
    c.save();c.scale(m,m);c.rotate(.38);c.beginPath();
    c.moveTo(.014,.085);c.lineTo(.014,-.025);c.bezierCurveTo(.014,-.065,-.034,-.065,-.034,-.025);
    c.lineTo(-.034,.09);c.bezierCurveTo(-.034,.121,.003,.121,.003,.09);c.lineTo(.003,-.011);
    c.lineCap='round';c.shadowColor='#4f3e36aa';c.shadowBlur=.007;c.shadowOffsetY=.003;
    c.strokeStyle='#84612e';c.lineWidth=.009;c.stroke();c.shadowColor='transparent';
    c.strokeStyle='#f8d88d';c.lineWidth=.004;c.stroke();c.restore();
  }
  function spark(c,x,y,r) {
    const g=c.createRadialGradient(x,y,0,x,y,r*2);g.addColorStop(0,'#fff2d9');g.addColorStop(1,'#ffdde000');
    c.fillStyle=g;c.fillRect(x-r*2,y-r*2,r*4,r*4);c.fillStyle='#fff7e5';
    c.beginPath();c.moveTo(x,y-r);c.quadraticCurveTo(x,y,x+r*.75,y);
    c.quadraticCurveTo(x,y,x,y+r);c.quadraticCurveTo(x,y,x-r*.75,y);c.quadraticCurveTo(x,y,x,y-r);c.fill();
  }
  function chalkFrame(c,src,w,h) {
    const m=Math.min(w,h);
    blurred(c,src,w,h);
    c.save();c.setTransform(pose('chalk',w,h));c.drawImage(src,0,0,w,h);
    c.lineJoin='round';c.lineCap='round';
    let state=347;
    const jitter=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
    function pencil(points,width=.0024){
      for(let pass=0;pass<3;pass++){
        c.beginPath();c.moveTo(...points[0]);
        for(let i=1;i<points.length;i++){
          const [x,y]=points[i-1],[ex,ey]=points[i];
          const steps=Math.max(1,Math.ceil(Math.hypot(ex-x,ey-y)/(m*.008)));
          for(let j=1;j<=steps;j++)c.lineTo(x+(ex-x)*j/steps+(jitter()-.5)*m*.0028,y+(ey-y)*j/steps+(jitter()-.5)*m*.0028);
        }
        c.lineWidth=width*m*(pass===0?.75:.48);c.strokeStyle=pass===0?'#fff9eede':'#fffdf4a8';c.stroke();
      }
    }
    function star(x,y,r){
      const points=Array.from({length:6},(_,i)=>[x+Math.sin(i*4*Math.PI/5)*r,y-Math.cos(i*4*Math.PI/5)*r]);
      pencil(points,.002);
    }
    pencil([[0,0],[w,0],[w,h],[0,h],[0,-.007*m]]);
    c.save();c.translate(w/2,h/2);c.rotate(-.049);c.translate(-w/2,-h/2);
    pencil([[-.002*w,.004*h],[.995*w,.002*h],[1.001*w,1.005*h],[.002*w,.998*h],[-.002*w,.004*h]]);c.restore();
    const x=.83*w,y=-.032*m;
    pencil([[x+.135*m,y-.083*m],[x,y],[x+.009*m,y-.019*m],[x+.021*m,y-.002*m],[x,y]]);
    for(const [sx,sy,r] of [[.92,-.034,.015],[.79,-.094,.009],[.97,-.072,.008],[-.025,.79,.015],[.24,1.037,.008]])
      star(sx*w,sy*h,r*m);
    c.save();c.translate(.073*w,.997*h);c.rotate(.48);
    for(let k=0;k<2;k++){
      const pts=Array.from({length:55},(_,i)=>{const a=i*Math.PI*2/54;return [(.012*Math.cos(a)+.008*k)*m,.085*Math.sin(a)*m]});
      pencil(pts,.002);
    }
    c.restore();c.fillStyle='#fffaf0';c.font='italic '+m*.033+'px cursive';c.textAlign='right';c.fillText('nice day',.906*w,h+.046*m);
    c.save();c.translate(.95*w,h+.036*m);c.scale(m,m);c.strokeStyle='#fffaf0';c.lineWidth=.002;
    c.beginPath();c.ellipse(0,0,.022,.017,-.1,0,2*Math.PI);c.stroke();
    c.beginPath();c.moveTo(-.008,-.007);c.lineTo(-.008,-.003);c.moveTo(.007,-.007);c.lineTo(.007,-.003);c.moveTo(-.011,.002);c.quadraticCurveTo(0,.014,.011,.001);c.stroke();c.restore();
    c.restore();
  }
  function mountedPrint(c,src,id,w,h,m) {
    c.save();c.setTransform(pose(id,w,h));
    const rim=m*.026;
    c.shadowColor='#57494248';c.shadowBlur=m*.016;c.shadowOffsetY=m*.008;
    c.fillStyle='#fcfaf5';c.fillRect(-rim,-rim,w+2*rim,h+2*rim);
    c.shadowColor='transparent';c.drawImage(src,0,0,w,h);c.restore();
  }
  function lovePrint(c,src,w,h,m){
    paper(c,0,0,w,h,'#fffcfa');mountedPrint(c,src,'love',w,h,m);
    c.save();c.scale(w,h);c.beginPath();c.moveTo(.36,.86);
    c.bezierCurveTo(.23,.65,-.13,.36,.10,.19);c.bezierCurveTo(.24,.085,.44,.19,.51,.32);
    c.bezierCurveTo(.64,.16,.92,.14,.986,.28);c.bezierCurveTo(1.13,.49,.67,.71,.32,.87);
    c.lineCap='round';c.lineWidth=.02;c.strokeStyle='#efa2cbcb';c.stroke();
    c.translate(.76,.83);c.rotate(-.09);c.fillStyle='#f6ece7dd';c.fillRect(-.148,-.052,.296,.103);
    c.scale(1,w/h);c.fillStyle='#725e65';c.textAlign='center';c.font='italic .065px Georgia,serif';c.fillText('Love.',0,.018);c.restore();
  }
  let distressedEdge;
  function vintagePrint(c,src,w,h,m){
    paper(c,0,0,w,h,'#f6f2ed');
    if(!distressedEdge){
      distressedEdge=document.createElement('canvas');distressedEdge.width=distressedEdge.height=512;
      const ctx=distressedEdge.getContext('2d'),pixels=ctx.createImageData(512,512);let seed=7653;
      for(let y=0;y<512;y++)for(let x=0;x<512;x++){
        const distance=Math.min(x,y,511-x,511-y);if(distance>19)continue;
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const i=4*(y*512+x);pixels.data.set([251,248,238,Math.round(235*Math.exp(-distance/4.8)*(seed/4294967296))],i);
      }
      ctx.putImageData(pixels,0,0);
    }
    for(const [dy,tilt,offset] of [[-.84,.03,.045],[.84,.035,-.04],[0,0,0]]){
      c.save();c.translate(w*offset,h*dy);c.translate(w/2,h/2);c.rotate(tilt-.024);c.scale(.78,.78);c.translate(-w/2,-h/2);
      c.shadowColor='#5a504844';c.shadowBlur=m*.012;c.shadowOffsetY=m*.007;
      c.fillStyle='#fffdf9';c.fillRect(-m*.027,-m*.027,w+m*.054,h+m*.054);c.shadowColor='transparent';
      c.drawImage(src,0,0,w,h);c.drawImage(distressedEdge,0,0,w,h);c.restore();
    }
  }
  function momentPrint(c,src,w,h,m){
    const tint=c.createLinearGradient(0,0,w*.35,h);tint.addColorStop(0,'#f6f2e9');tint.addColorStop(.33,'#e6e0d6');tint.addColorStop(.51,'#f9f5ee');tint.addColorStop(.82,'#ece6dc');tint.addColorStop(1,'#f6f3ed');
    paper(c,0,0,w,h,tint);mountedPrint(c,src,'moment',w,h,m);
    c.save();c.translate(w*.50,h*.08);c.rotate(.025);c.globalAlpha=.83;paper(c,-w*.122,-m*.024,w*.244,m*.057,'#e5dfd3');c.restore();
    c.textAlign='center';c.fillStyle='#665d55';c.font='italic bold '+m*.045+'px Georgia,serif';
    c.fillText('The Moment.',w*.5,h*.884);c.font=m*.016+'px Georgia,serif';c.fillText('A little memory, kept on paper.',w*.5,h*.923);
  }
  function feather(c,x,y,length,angle){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(length,length);
    c.beginPath();c.moveTo(0,0);c.bezierCurveTo(.22,-.13,.7,-.12,1,-.24);c.bezierCurveTo(.83,.01,.42,.18,0,0);
    c.fillStyle='#fffdf430';c.fill();c.strokeStyle='#fffdf4bf';c.lineWidth=.006;c.stroke();
    for(let i=1;i<46;i++){
      const t=i/47,mid=-.24*t*t,amp=Math.sin(t*Math.PI)*(.10+.02*Math.sin(i*2.3));
      c.beginPath();c.moveTo(t,mid);c.quadraticCurveTo(t+.024,mid-amp*.7,t+.07*(1-t),mid-amp);c.moveTo(t,mid);
      c.quadraticCurveTo(t+.044,mid+amp*.5,t+.10*(1-t),mid+amp*1.12);c.lineWidth=.0035;c.stroke();
    }
    c.beginPath();c.moveTo(-.09,.006);c.quadraticCurveTo(.48,.015,1,-.24);c.lineWidth=.008;c.stroke();c.restore();
  }
  function featherFrame(c,src,w,h,m){
    c.drawImage(src,0,0,w,h);c.strokeStyle='#fffdf2';c.lineWidth=m*.003;
    for(const a of [-.017,.011]){
      c.save();c.translate(w*.5,h*.5);c.rotate(a);c.strokeRect(-w*.444,-h*.445,w*.888,h*.89);c.restore();
    }
    feather(c,-.025*w,.20*h,.22*m,-.32);feather(c,.98*w,.29*h,.24*m,-2.23);
    feather(c,.15*w,.965*h,.31*m,-.37);
    for(const [x,y,r] of [[.08,.057,.019],[.93,.064,.024],[.05,.93,.021],[.94,.70,.014]])spark(c,w*x,h*y,m*r);
  }
  function journalFrame(c,src,w,h,m){
    c.drawImage(src,0,0,w,h);c.save();c.strokeStyle=c.fillStyle='#fffdf5';c.lineCap='round';c.lineJoin='round';c.shadowColor='#34313980';c.shadowBlur=m*.005;
    c.translate(w*.053,h*.09);c.rotate(-.13);c.scale(m,m);c.lineWidth=.003;
    for(const delta of [0,.012]){
      c.beginPath();c.moveTo(-.015,.23+delta);c.quadraticCurveTo(.035,.193+delta,.047,.161+delta);
      c.bezierCurveTo(.014,.022+delta,.096,-.053+delta,.18,-.04+delta);
      c.moveTo(.327,.03+delta);c.bezierCurveTo(.38,.053+delta,.405,.025+delta,.443,.044+delta);c.stroke();
    }
    for(let i=0;i<7;i++){const a=-1.9+i*.24;c.beginPath();c.moveTo(.202+.08*Math.cos(a),.025+.073*Math.sin(a));c.lineTo(.202+.103*Math.cos(a),.025+.098*Math.sin(a));c.stroke()}
    c.font='bold .049px "Trebuchet MS",sans-serif';c.fillText('Squishy',.077,.075);c.fillText('Journal',.105,.132);c.restore();
    c.save();c.translate(w*.72,h*.91);c.rotate(-.13);c.strokeStyle='#fffdf3';c.lineWidth=m*.0027;
    for(const offset of [0,.014*m]){c.beginPath();c.moveTo(-.20*w,-.017*m+offset);c.lineTo(-.197*w,offset);c.lineTo(.194*w,offset);c.lineTo(.196*w,-.025*m+offset);c.stroke()}c.restore();
  }
  function render(c,src,id) {
    const w=c.canvas.width,h=c.canvas.height,m=Math.min(w,h);
    c.save();
    const prints={love:lovePrint,vintage:vintagePrint,moment:momentPrint,feather:featherFrame,journal:journalFrame};
    if(Object.hasOwn(prints,id)){
      prints[id](c,src,w,h,m);
    }else if(id==='chalk'){
      chalkFrame(c,src,w,h);
    }else if(id==='film'){
      c.fillStyle='#1c1918';c.fillRect(0,0,w,h);
      for(const shift of [-.82,0,.82])c.drawImage(src,.105*w,(.105+shift)*h,.79*w,.79*h);
      for(const side of [.036,.932])for(let j=0;j<12;j++){
        c.fillStyle='#c0b49c';c.beginPath();c.roundRect(side*w,(j+.3)*h/12,.032*w,.031*h,.005*m);c.fill();
      }
      c.save();c.translate(.093*w,.69*h);c.rotate(-Math.PI/2);c.font='bold '+m*.016+'px monospace';
      c.fillStyle='#cfb080';c.fillText('FELIX  400   ▸   01',0,0);c.restore();
    }else if(['instant','inset','scrap'].includes(id)){
      if(id==='scrap'){
        paper(c,0,0,w,h,'#d8c3aa');
        for(const [y,angle,fx,fy] of [[.29,.10,.2,.15],[.73,-.06,.50,.48]]){
          c.save();c.translate(w*.81,h*y);c.rotate(angle);c.shadowColor='#503e375e';c.shadowBlur=m*.012;
          paper(c,-w*.166,-h*.194,w*.332,h*.388,'#f7f0e5');c.shadowColor='transparent';
          c.drawImage(src,src.width*fx,src.height*fy,src.width*.36,src.height*.39,-w*.15,-h*.178,w*.30,h*.347);c.restore();
        }
      }else blurred(c,src,w,h);
      c.save();c.setTransform(pose(id,w,h));
      const edge=m*(id==='inset'?.013:.037);
      c.shadowColor='#41332e80';c.shadowBlur=m*.035;c.shadowOffsetY=m*.012;
      paper(c,-edge,-edge,w+2*edge,h+edge+(id==='instant'?m*.125:edge),'#f7efe0');
      c.shadowColor='transparent';c.drawImage(src,0,0,w,h);
      if(id==='instant'){c.save();c.translate(m*.063,0);clip(c,m);c.restore()}
      if(id==='scrap'){c.save();c.translate(w*.46,0);c.rotate(-.09);c.globalAlpha=.86;paper(c,-w*.13,-m*.036,w*.26,m*.072,'#e8bdb0');c.restore()}
      c.restore();
    }else{
      c.drawImage(src,0,0,w,h);
      if(id==='glow'){
        for(const [x,y,r] of [[0,0,.53],[1,.04,.41],[.05,1,.48],[1,.91,.39]]){
          const g=c.createRadialGradient(w*x,h*y,0,w*x,h*y,m*r);
          g.addColorStop(0,'#fac2cecf');g.addColorStop(.55,'#f5b8c85c');g.addColorStop(1,'#f8c6d000');
          c.fillStyle=g;c.fillRect(0,0,w,h);
        }
        for(const [x,y,r] of [[.07,.10,.018],[.12,.16,.007],[.92,.19,.012],[.08,.78,.009],[.88,.91,.018],[.95,.82,.006]])spark(c,x*w,y*h,r*m);
      }else if(id==='video'){
        c.fillStyle='rgba(62,45,47,.09)';c.fillRect(0,0,w,h);
        c.fillStyle='rgba(30,27,32,.07)';for(let y=0;y<h;y+=Math.max(3,m/225))c.fillRect(0,y,w,Math.max(1,m/1000));
        c.strokeStyle='#fff3d6';c.lineWidth=m*.004;
        for(const [x,y,dx,dy] of [[.04,.04,1,1],[.96,.04,-1,1],[.04,.96,1,-1],[.96,.96,-1,-1]]){
          c.beginPath();c.moveTo(w*x+m*.065*dx,h*y);c.lineTo(w*x,h*y);c.lineTo(w*x,h*y+m*.055*dy);c.stroke();
        }
        c.shadowColor='#33292c';c.shadowBlur=m*.005;c.fillStyle='#fff4da';c.font='bold '+m*.034+'px monospace';
        c.fillText('PLAY ▶',w*.07,h*.11);c.textAlign='right';c.fillText('XXXX-XX-XX',w*.93,h*.11);
      }
    }
    c.restore();
  }
  return {choices,pose,render};
})();
