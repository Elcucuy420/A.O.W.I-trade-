(()=>{
  const $=s=>document.querySelector(s);
  const files=$('#files'), analyzeBtn=$('#analyze'), updateBtn=$('#update'), tickets=$('#tickets'), det=$('#det'), logEl=$('#log'), state=$('#state'), postureSel=$('#posture');
  const log=m=>{ logEl.textContent+=m+'\n'; logEl.scrollTop=logEl.scrollHeight; };

  let images=[]; files.addEventListener('change', async e=>{
    images=[]; for(const f of e.target.files){ try{ const u=URL.createObjectURL(f); const im=new Image(); im.src=u; await im.decode(); images.push(im);}catch(err){log('Image decode error '+err);}}
    log(`Loaded ${images.length} image(s).`);
  });

  const canvas=document.createElement('canvas'); canvas.width=1400; canvas.height=900; const ctx=canvas.getContext('2d');
  function drawFit(img){const sc=Math.min(canvas.width/img.width,canvas.height/img.height);const w=img.width*sc,h=img.height*sc,x=(canvas.width-w)/2,y=(canvas.height-h)/2;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#0b0f14';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,x,y,w,h);return {x,y,w,h};}
  function crop(r){const t=document.createElement('canvas'); t.width=r.w; t.height=r.h; const g=t.getContext('2d'); g.drawImage(canvas,r.x,r.y,r.w,r.h,0,0,r.w,r.h); return t.toDataURL('image/png');}
  async function ocr(data,label){ try{ if(!window.Tesseract){ log('Tesseract missing'); return ''; } const {data:{text}}=await Tesseract.recognize(data,'eng'); log(`OCR ${label}: `+text.replace(/\s+/g,' ').slice(0,120)); return text; } catch(e){ log('OCR error '+label+': '+e); return ''; } }
  function parseNums(t){return (t.match(/\d{3,5}(?:\.\d+)?/g)||[]).map(Number).filter(v=>v>100&&v<10000);}
  function numFrom(re,txt){const m=txt.match(re); return m? parseFloat(m[1]): null;}

  function sma(a,p){const o=[];let s=0;for(let i=0;i<a.length;i++){s+=a[i];if(i>=p)s-=a[i-p];o.push(i>=p-1?s/p:a[i]);}return o;}
  function ema(a,p){const k=2/(p+1);const o=[];let e=a[0];for(let i=0;i<a.length;i++){e=i?(a[i]*k+e*(1-k)):a[0];o.push(e);}return o;}
  function linreg(x,y){const n=x.length,sx=x.reduce((a,b)=>a+b,0),sy=y.reduce((a,b)=>a+b,0),sxx=x.reduce((a,b)=>a+b*b,0),sxy=x.reduce((a,b,i)=>a+b*y[i],0);const d=n*sxx-sx*sx||1e-6;const m=(n*sxy-sx*sy)/d;const b=(sy-m*sx)/n;return {m,b};}
  function macdHist(cl,a=12,b=26,s=9){const e1=ema(cl,a),e2=ema(cl,b);const m=e1.map((v,i)=>v-(e2[i]||v));const sig=ema(m,s);return m.map((v,i)=>v-(sig[i]||0));}

  async function readOne(img){
    const fit=drawFit(img);
    const fullText=await ocr(canvas.toDataURL('image/png'),'full');
    const tf=((fullText.match(/\b(M5|M15|H1|H4)\b/i)||[])[1]||'M15').toUpperCase();

    const stripW=Math.round(fit.w*0.12);
    const leftRect={x:fit.x,y:fit.y,w:stripW,h:fit.h};
    const rightRect={x:fit.x+fit.w-stripW,y:fit.y,w:stripW,h:fit.h};
    const leftTxt=await ocr(crop(leftRect),'axisL'); const rightTxt=await ocr(crop(rightRect),'axisR');
    const leftNums=parseNums(leftTxt), rightNums=parseNums(rightTxt);
    const axisTxt= rightNums.length>=leftNums.length? rightTxt : leftTxt;
    const pxNums=parseNums(axisTxt).sort((a,b)=>a-b);
    const px= pxNums.length? pxNums[Math.floor(pxNums.length*0.6)] : null;
    const pxSrc= rightNums.length>=leftNums.length? 'Right axis' : 'Left axis';

    const atr = numFrom(/ATR\s*\(\s*14\s*\)\s*([0-9]+(?:\.[0-9]+)?)/i, fullText) || numFrom(/ATR[^0-9]*([0-9]+(?:\.[0-9]+)?)/i, fullText);
    const rsi = numFrom(/RSI\s*\(\s*14\s*\)\s*([0-9]+(?:\.[0-9]+)?)/i, fullText) || numFrom(/RSI[^0-9]*([0-9]+(?:\.[0-9]+)?)/i, fullText);
    const macd = numFrom(/MACD\s*\(\s*12\s*,\s*26\s*,\s*9\s*\)\s*([\-\+]?\d+(?:\.\d+)?)/i, fullText) || numFrom(/MACD[^\-\+0-9]*([\-\+]?\d+(?:\.\d+)?)/i, fullText);

    // Visual slope & BB proxy
    const seriesRect={x:fit.x+Math.round(fit.w*0.20),y:fit.y+Math.round(fit.h*0.12),w:Math.round(fit.w*0.55),h:Math.round(fit.h*0.52)};
    const bg=ctx.getImageData(seriesRect.x+2,seriesRect.y+2,1,1).data; const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
    const step=Math.max(2,Math.floor(seriesRect.w/240)); const H=[],L=[],C=[];
    for(let xi=seriesRect.x;xi<seriesRect.x+seriesRect.w;xi+=step){let hi=null,lo=null;for(let yi=seriesRect.y;yi<seriesRect.y+seriesRect.h;yi++){const p=ctx.getImageData(xi,yi,1,1).data;if(dist(p,bg)>28){hi=yi;break;}} for(let yi=seriesRect.y+seriesRect.h-1;yi>=seriesRect.y;yi--){const p=ctx.getImageData(xi,yi,1,1).data;if(dist(p,bg)>28){lo=yi;break;}} if(hi==null||lo==null) continue; const closeY=lo-Math.min(5,lo-seriesRect.y); H.push(hi);L.push(lo);C.push(closeY);}
    const sc=100/(C.at(-1)||100), cl=C.map(v=>v*sc), hi=H.map(v=>v*sc), lo=L.map(v=>v*sc);
    const slope=linreg([...Array(cl.length).keys()],cl).m;
    const bb=(sma(hi.map((v,i)=>hi[i]-lo[i]),20).at(-1)||8)/100;

    const conf=(px?1:0)+(atr?1:0)+(rsi?1:0)+(macd!=null?1:0);
    const baseW= tf==='H4'?0.35: tf==='H1'?0.30: tf==='M15'?0.20: tf==='M5'?0.15:0.10;
    const weight= baseW*(1+0.08*conf);

    return {tf,weight,px,atr,rsi,macd,bb,slope,pxSrc,conf};
  }

  function median(a){const s=a.slice().sort((x,y)=>x-y); const n=s.length; if(!n) return null; return n%2? s[(n-1)//2] : (s[n//2-1]+s[n//2])/2; }
  function aggregate(rows){
    const pxVals=rows.map(r=>r.px).filter(v=>v>0); const atrVals=rows.map(r=>r.atr).filter(v=>v>0);
    const anchor= (median(pxVals)??3335), atr=(median(atrVals)??10);
    const W=rows.reduce((s,r)=>s+r.weight,0)||1;
    const slope=rows.reduce((s,r)=>s+r.slope*r.weight,0)/W;
    const rsi=rows.reduce((s,r)=>s+((r.rsi??50)*r.weight),0)/W;
    const macd=rows.reduce((s,r)=>s+((r.macd??0)*r.weight),0)/W;
    const bb=rows.reduce((s,r)=>s+((r.bb??0.02)*r.weight),0)/W;

    let dir='Fade'; if(slope>0 && rsi>52 && macd>0) dir='LONG'; else if(slope<0 && rsi<48 && macd<0) dir='SHORT';
    const srcTrend=rows.filter(r=>r.tf==='H4'||r.tf==='H1').map(r=>r.tf);
    const srcTrig=rows.filter(r=>r.tf==='M15'||r.tf==='M5').map(r=>r.tf);
    const pxSource=rows.find(r=>r.px!=null)?.pxSrc||'Axis'; const atrSource=atrVals.length?'OCR ATR':'Default';
    let score=60; if(bb<0.015) score+=8; if(dir!=='Fade') score+=10; score+=Math.min(12,Math.abs(rsi-50)/4);
    const P=Math.max(5,Math.min(95,Math.round(30+(score-50)*0.7)));
    return {anchor,atr,dir,score:Math.round(score),P,srcTrend,srcTrig,pxSource,atrSource};
  }

  function prices(anchor, atr, dir, posture){
    const mult= posture==='aggr'?1.2: posture==='safe'?0.8:1.0;
    const a=(atr||10)*mult, band=0.05*mult;
    if(dir==='LONG'){ const base=anchor+0.10; return {entry:`${(base-band/2).toFixed(2)}`, entry2:`${(base+band/2).toFixed(2)}`, tp1:(base+0.8*a).toFixed(2), tp2:(base+1.6*a).toFixed(2), sl:(base-1.0*a).toFixed(2), dir:'LONG', side:'BUY'}; }
    if(dir==='SHORT'){ const base=anchor-0.10; return {entry:`${(base-band/2).toFixed(2)}`, entry2:`${(base+band/2).toFixed(2)}`, tp1:(base-0.8*a).toFixed(2), tp2:(base-1.6*a).toFixed(2), sl:(base+1.0*a).toFixed(2), dir:'SHORT', side:'SELL'}; }
    const base=anchor; return {entry:`${(base-0.05).toFixed(2)}`, entry2:`${(base+0.05).toFixed(2)}`, tp1:(base+0.6*a).toFixed(2), tp2:(base-0.6*a).toFixed(2), sl:(base-1.0*a).toFixed(2), dir:'Fade', side:'—'};
  }

  function sessions(){
    return [
      ['08:00–10:00','London Open','Breakout'],
      ['10:30–11:00','US Data','Breakout'],
      ['13:30–15:00','Midday','Situational'],
      ['16:00–17:00','London Close','Mean‑reversion'],
      ['20:00–22:00','Asia Pulse','Mean‑reversion']
    ];
  }

  function render(rows,agg){
    // snapshots
    det.innerHTML='<tr><th>TF</th><th>Price</th><th>ATR</th><th>RSI</th><th>MACD</th><th>BB%</th><th>Slope</th><th>Conf</th></tr>';
    const tfOrder={'H4':1,'H1':2,'M15':3,'M5':4};
    rows.sort((a,b)=>(tfOrder[a.tf]||9)-(tfOrder[b.tf]||9)).forEach(r=>{
      det.innerHTML += `<tr><td><span class="badge">${r.tf}</span></td><td>${r.px? r.px.toFixed(2):'—'}</td><td>${r.atr? r.atr.toFixed(2):'—'}</td><td>${r.rsi??'—'}</td><td>${(r.macd??0).toFixed(2)}</td><td>${((r.bb??0)*100).toFixed(1)}%</td><td>${r.slope>0?'↑':r.slope<0?'↓':'→'}</td><td>${r.conf}</td></tr>`;
    });

    // cards
    tickets.innerHTML='';
    const posture=postureSel.value;
    for(const [range,label,kind] of sessions()){
      const pr=prices(agg.anchor, agg.atr, agg.dir, posture);
      const el=document.createElement('div'); el.className='card';
      el.innerHTML = `
        <div class="row">
          <div class="time">${range} → <span class="dir ${pr.dir==='LONG'?'long':'short'}">${pr.dir}</span></div>
          <div class="pill">${label} • Score ${agg.score}</div>
        </div>
        <div class="order ${pr.side==='BUY'?'buy':'sell'}">${pr.side}</div>
        <div class="entry">Entry: ${pr.entry} – ${pr.entry2}</div>
        <div class="tp">TP1: ${pr.tp1} | TP2: ${pr.tp2}</div>
        <div class="stop">Stop: ${pr.sl}</div>
        <div class="rule"></div>
        <div class="note">Classic+ — tap “Update prediction” anytime to refresh using the current hour. Sources: Trend/Bias ${agg.srcTrend.join('/')} • Trigger ${agg.srcTrig.join('/')} • Anchor ${agg.pxSource} • ATR ${agg.atrSource}.</div>
      `;
      tickets.appendChild(el);
    }
  }

  async function run(){
    try{
      state.textContent='Analyzing…'; log('Analyzing '+images.length+' image(s)…');
      const rows=[];
      for(const im of images){ rows.push(await readOne(im)); }
      if(rows.length===0){ rows.push({tf:'M15',weight:1,px:3335.6,atr:10,rsi:50,macd:0,bb:0.02,slope:0,pxSrc:'—',conf:0}); }
      const agg=aggregate(rows);
      render(rows,agg);
      state.textContent='Done';
    }catch(e){ state.textContent='Error'; log('Error: '+(e?.message||e)); }
  }

  analyzeBtn.addEventListener('click', run);
  updateBtn.addEventListener('click', run);
})();