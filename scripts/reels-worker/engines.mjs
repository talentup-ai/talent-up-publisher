/**
 * Flagship Reels Engine for @catatancompany (100% Free, Zero-VPS, Pure HTML/CSS/SVG)
 * - Primary locked format (mq-lTGn-ykM 77% rule): `editorial_story` (Modal Cerita vHlvwdyEhzg style)
 *   Fast ~1-2 min cloud render, warm Newsprint / Slate-Blue / Espresso radial vignettes,
 *   6 clean animated DOM/SVG storytelling modules switching every ~4-6s!
 * - Growth-first end-card controlled by MONETIZE_MODE (`grow` = 0% jualan / follow CTA, `sell` = Komen AI + careerclarity-app.vercel.app)
 */

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const safeJson = (obj) => JSON.stringify(obj).replace(/<\//g, "<\\/");

function buildEndCardHtml(avatarSrc, questionHtml, monetizeMode) {
  const isSell = monetizeMode === "sell";
  const ctaPill = isSell
    ? `<div style="background:#F5C542;color:#141413;border-radius:999px;padding:22px 50px;font-size:32px;font-weight:900;box-shadow:0 12px 30px rgba(245,197,66,0.28);">Komen &ldquo;AI&rdquo; untuk link di DM</div>
       <div style="font-size:28px;font-weight:800;color:#E8E3D8;letter-spacing:.01em;">careerclarity-app.vercel.app</div>`
    : `<div style="background:#D97757;color:#F5EFE2;border-radius:999px;padding:22px 52px;font-size:32px;font-weight:900;box-shadow:0 12px 30px rgba(217,119,87,0.32);">Follow @catatancompany</div>
       <div style="font-size:25px;font-weight:600;color:#C8C2B4;">Riset &amp; cerita jujur dunia kerja tiap minggu</div>`;

  return `
  <div id="end-card" style="position:absolute;inset:0;background:rgba(24,26,28,0.94);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;opacity:0;z-index:90;color:#F5EFE2;text-align:center;padding:0 72px;">
    ${avatarSrc ? `<img src="${avatarSrc}" style="width:132px;height:132px;border-radius:30px;border:4px solid #D4A359;box-shadow:0 16px 40px rgba(0,0,0,0.45);" />` : ""}
    <div style="font-size:46px;font-weight:900;line-height:1.22;letter-spacing:-.02em;max-width:860px;text-wrap:balance;">${questionHtml}</div>
    ${ctaPill}
  </div>`;
}

const CAPTION_JS = `
function buildChunks(words){
  const chunks=[];let cur=[];
  for(let i=0;i<words.length;i++){
    const w=words[i];const nxt=words[i+1];
    cur.push(w);
    const punctEnd=/[.?!]$/.test(w.text);
    const gap=(nxt?.start??999)-w.end;
    if(cur.length>=5||punctEnd||gap>0.36||!nxt){
      chunks.push({start:cur[0].start,end:cur[cur.length-1].end+(punctEnd?0.12:0.24),words:cur});
      cur=[];
    }
  }
  return chunks;
}
function renderCaption(el, chunks, t, speechEnd){
  if(!el)return;
  if(t>=speechEnd){el.style.opacity="0";return;}
  const c=chunks.find(x=>t>=x.start-0.06&&t<=x.end);
  if(!c){el.style.opacity="0";return;}
  el.style.opacity="1";
  el.innerHTML=c.words.map(w=>'<span class="cw '+(t>=w.start-0.03&&t<=w.end+0.07?'act':'')+'">'+w.text.replace(/&/g,"&amp;").replace(/</g,"&lt;")+'</span>').join(" ");
}`;

/**
 * Primary Paten Engine: `editorial_story` (Modal Cerita vHlvwdyEhzg + Tested for Creators mq-lTGn-ykM)
 * Supported scene types inside `script.scenes`:
 *  - icon_grid:         { type, theme, eyebrow, bigFrom, bigTo, unit, totalIcons, activeIcons, note }
 *  - window_typewriter: { type, theme, eyebrow, winTitle, lines: [{ text, tag, tone }], footer }
 *  - node_diagram:      { type, theme, eyebrow, nodes: [{ val, label, tone }], note }
 *  - bar_compare:       { type, theme, eyebrow, bars: [{ label, valueText, pct, tone }], note }
 *  - concept_card:      { type, theme, eyebrow, headline, italicNote, accentLabel }
 */
function buildEditorialStory(script, words, duration, speechEnd, assets, monetizeMode) {
  const scenes = Array.isArray(script.scenes) && script.scenes.length >= 2
    ? script.scenes.slice(0, 6)
    : [
        {
          type: "icon_grid",
          theme: "light",
          eyebrow: script.kicker || "FAKTA DUNIA KERJA",
          bigFrom: "788",
          bigTo: "94",
          unit: "lowongan aktif & ramah Indonesia",
          totalIcons: 20,
          activeIcons: 2,
          note: "Data scan 9 perusahaan remote global",
        },
        {
          type: "concept_card",
          theme: "slate",
          eyebrow: "INTI CERITA",
          headline: script.hookBanner || "Pintunya mungkin memang terkunci.",
          italicNote: "Cek sebelum melamar buta.",
          accentLabel: "Catatan Company",
        },
      ];

  const endQ = script.endQuestion || `Mau aku bongkar temuan<br/><span style="color:#6ECF8E">dunia kerja nyata berikutnya?</span>`;

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#1F282E;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Helvetica,Arial,sans-serif}
#stage{position:relative;width:1080px;height:1920px;overflow:hidden}
.scene{position:absolute;inset:0;width:1080px;height:1920px;padding:190px 68px 340px;display:flex;flex-direction:column;justify-content:center;align-items:center;opacity:0}
.t-light{background:radial-gradient(circle at 50% 42%,#F5EFE2 0%,#DFD4BE 68%,#C2B49C 100%);color:#1E1E1E}
.t-slate{background:radial-gradient(circle at 50% 38%,#3B4D58 0%,#26323A 68%,#182026 100%);color:#F5EFE2}
.t-espresso{background:radial-gradient(circle at 50% 38%,#543B2C 0%,#33241A 68%,#1F150F 100%);color:#F5EFE2}
.prog{position:absolute;top:44px;left:64px;right:64px;height:6px;border-radius:999px;background:rgba(128,128,128,.28);z-index:50;overflow:hidden}
#prog-fill{height:100%;width:0%;background:#D97757;border-radius:999px}
.brand{position:absolute;top:76px;left:64px;display:flex;align-items:center;gap:12px;z-index:50;background:rgba(20,20,19,.86);border:2px solid rgba(245,239,226,.22);border-radius:999px;padding:9px 22px 9px 10px;color:#F5EFE2;font-size:23px;font-weight:800}
.brand img{width:36px;height:36px;border-radius:10px}
.src-badge{position:absolute;top:82px;right:64px;z-index:50;background:rgba(20,20,19,.72);border:2px solid rgba(245,239,226,.18);border-radius:999px;padding:9px 20px;color:#E5DEC9;font-size:19px;font-weight:700;letter-spacing:.04em}
.eyebrow{font-family:Georgia,"Times New Roman",serif;font-style:italic;font-size:32px;font-weight:600;color:#C96442;margin-bottom:24px;letter-spacing:.02em;text-align:center}
.t-slate .eyebrow,.t-espresso .eyebrow{color:#E69A76}
/* 1. ICON GRID */
.big-ratio{display:flex;align-items:baseline;justify-content:center;gap:26px;margin-bottom:18px}
.big-num{font-size:128px;font-weight:900;letter-spacing:-.04em;line-height:1}
.big-arrow{font-size:66px;color:#C96442;font-weight:900}
.big-to{color:#267355}
.t-slate .big-to,.t-espresso .big-to{color:#6ECF8E}
.grid-unit{font-size:30px;font-weight:700;opacity:.78;text-align:center;margin-bottom:44px}
.icon-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:22px 26px;padding:40px 44px;border-radius:30px;border:3px solid rgba(30,30,30,.14);background:rgba(255,255,255,.36);box-shadow:0 18px 46px rgba(0,0,0,.09)}
.t-slate .icon-grid,.t-espresso .icon-grid{background:rgba(0,0,0,.22);border-color:rgba(255,255,255,.12)}
.p-ico{width:92px;height:106px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;opacity:.26}
.p-ico.on{opacity:1}
.p-head{width:38px;height:38px;border-radius:50%;background:currentColor}
.p-body{width:62px;height:44px;border-radius:30px 30px 10px 10px;background:currentColor}
.scene-note{margin-top:34px;font-family:Georgia,serif;font-style:italic;font-size:27px;opacity:.72;text-align:center;max-width:860px}
/* 2. MACOS WINDOW TYPEWRITER */
.mac-win{width:920px;border-radius:26px;overflow:hidden;border:3px solid #1E1E1E;box-shadow:0 26px 60px rgba(0,0,0,.32);background:#1A2024;color:#F5EFE2}
.mac-bar{height:60px;background:#2C3338;display:flex;align-items:center;padding:0 24px;gap:12px;border-bottom:2px solid rgba(255,255,255,.08)}
.dot-r{width:18px;height:18px;border-radius:50%;background:#E06C5A}.dot-y{width:18px;height:18px;border-radius:50%;background:#E5BE62}.dot-g{width:18px;height:18px;border-radius:50%;background:#6ECF8E}
.mac-title{margin-left:auto;margin-right:auto;font-family:"Courier New",Consolas,monospace;font-size:23px;color:#B8C0C6;font-weight:700}
.mac-body{padding:44px 48px;min-height:480px;display:flex;flex-direction:column;gap:28px;justify-content:center}
.tw-row{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:24px 28px;border-radius:16px;background:rgba(255,255,255,.06);border:2px solid rgba(255,255,255,.1);font-family:"Courier New",Consolas,monospace;font-size:32px;font-weight:700;opacity:0}
.tw-tag{font-family:-apple-system,sans-serif;font-size:22px;font-weight:900;padding:8px 18px;border-radius:999px;white-space:nowrap}
.tag-bad{background:#C96442;color:#FFF}
.tag-ok{background:#267355;color:#FFF}
.tag-warn{background:#D4A359;color:#141413}
.mac-foot{margin-top:26px;font-family:"Courier New",Consolas,monospace;font-size:24px;color:#8FA3B0;text-align:center}
/* 3. NODE & CABLE DIAGRAM */
.pipe{display:flex;flex-direction:column;align-items:center;width:820px;gap:0}
.node-card{width:100%;border-radius:26px;padding:34px 44px;display:flex;align-items:center;justify-content:space-between;border:3.5px solid #1E1E1E;box-shadow:0 16px 36px rgba(0,0,0,.18);background:#FFFFFF;color:#1E1E1E;opacity:0}
.node-card.bad{background:#C96442;color:#FFF}
.node-card.ok{background:#267355;color:#FFF}
.node-val{font-size:66px;font-weight:900;letter-spacing:-.03em}
.node-lbl{font-size:30px;font-weight:800;line-height:1.25;text-align:right;max-width:480px}
.cable{width:8px;height:78px;border-left:8px dashed #C96442;opacity:0}
.t-slate .cable,.t-espresso .cable{border-left-color:#E5BE62}
/* 4. BAR COMPARE */
.bar-wrap{width:900px;display:flex;flex-direction:column;gap:42px;padding:44px 42px;border-radius:30px;background:rgba(255,255,255,.08);border:2.5px solid rgba(255,255,255,.14)}
.t-light .bar-wrap{background:rgba(255,255,255,.45);border-color:rgba(30,30,30,.14)}
.bar-head{display:flex;justify-content:space-between;font-size:32px;font-weight:900;margin-bottom:14px}
.bar-track{height:44px;border-radius:999px;background:rgba(128,128,128,.24);overflow:hidden}
.bar-fill{height:100%;border-radius:999px;width:0%}
/* 5. CONCEPT CARD */
.c-card{width:900px;padding:68px 56px;border-radius:32px;border:3.5px solid currentColor;text-align:center;background:rgba(255,255,255,.26);box-shadow:0 24px 56px rgba(0,0,0,.16)}
.t-slate .c-card,.t-espresso .c-card{background:rgba(0,0,0,.22);border-color:rgba(245,239,226,.22)}
.c-rule{width:140px;height:8px;background:#C96442;margin:34px auto;border-radius:999px}
.c-head{font-size:62px;font-weight:900;line-height:1.18;letter-spacing:-.025em}
.c-ital{font-family:Georgia,serif;font-style:italic;font-size:34px;opacity:.85;margin-top:20px}
/* Clean Editorial Captions */
#cap-wrap{position:absolute;bottom:176px;left:58px;right:58px;display:flex;justify-content:center;z-index:60}
#cap{background:rgba(20,22,24,.84);border:2px solid rgba(245,239,226,.18);border-radius:22px;padding:18px 34px;text-align:center;font-size:40px;font-weight:800;line-height:1.28;color:#F5EFE2;max-width:950px;box-shadow:0 14px 36px rgba(0,0,0,.24)}
#cap .cw.act{color:#F5C542}
.disc{position:absolute;bottom:108px;left:0;right:0;text-align:center;font-size:20px;font-weight:600;color:rgba(245,239,226,.58);z-index:45;transition:none}
.disc.on-light{color:rgba(30,26,22,.56)}
</style></head><body><div id="stage">
<div class="prog" id="hud-prog"><div id="prog-fill"></div></div>
<div class="brand" id="hud-brand">${assets.avatar ? `<img src="${assets.avatar}" />` : ""}<span>@catatancompany</span></div>
<div class="src-badge" id="hud-src">${esc((script.sourceBadge || "DATA & RISET").slice(0, 20).toUpperCase())}</div>
${scenes.map((sc, idx) => {
  const theme = sc.theme === "slate" ? "t-slate" : sc.theme === "espresso" ? "t-espresso" : "t-light";
  if (sc.type === "icon_grid") {
    const total = Math.max(10, Math.min(20, Number(sc.totalIcons) || 20));
    const active = Math.max(1, Math.min(total, Number(sc.activeIcons) || 2));
    return `<section id="sc-${idx}" class="scene ${theme}">
      <div class="eyebrow">${esc(sc.eyebrow || "Temuan Nyata")}</div>
      <div class="big-ratio"><span class="big-num">${esc(sc.bigFrom || "788")}</span><span class="big-arrow">→</span><span class="big-num big-to">${esc(sc.bigTo || "94")}</span></div>
      <div class="grid-unit">${esc(sc.unit || "lolos cek aktif")}</div>
      <div class="icon-grid">${Array.from({ length: total }).map((_, k) => `<div id="sc-${idx}-ic-${k}" class="p-ico ${k < active ? "on" : ""}" style="color:${k < active ? "#C96442" : "currentColor"}"><div class="p-head"></div><div class="p-body"></div></div>`).join("")}</div>
      ${sc.note ? `<div class="scene-note">${esc(sc.note)}</div>` : ""}
    </section>`;
  }
  if (sc.type === "window_typewriter") {
    const lines = (sc.lines || []).slice(0, 4);
    return `<section id="sc-${idx}" class="scene ${theme}">
      <div class="eyebrow">${esc(sc.eyebrow || "Cek Detailnya")}</div>
      <div class="mac-win">
        <div class="mac-bar"><div class="dot-r"></div><div class="dot-y"></div><div class="dot-g"></div><div class="mac-title">${esc(sc.winTitle || "audit-loker")}</div></div>
        <div class="mac-body">${lines.map((ln, k) => `<div id="sc-${idx}-ln-${k}" class="tw-row"><span id="sc-${idx}-tx-${k}"></span><span id="sc-${idx}-tg-${k}" class="tw-tag ${ln.tone === "ok" ? "tag-ok" : ln.tone === "warn" ? "tag-warn" : "tag-bad"}">${esc(ln.tag || "SKIP")}</span></div>`).join("")}</div>
      </div>
      ${sc.footer ? `<div class="mac-foot">${esc(sc.footer)}</div>` : ""}
    </section>`;
  }
  if (sc.type === "node_diagram") {
    const nodes = (sc.nodes || []).slice(0, 3);
    return `<section id="sc-${idx}" class="scene ${theme}">
      <div class="eyebrow">${esc(sc.eyebrow || "Alur Penyaringan")}</div>
      <div class="pipe">${nodes.map((nd, k) => `${k > 0 ? `<div id="sc-${idx}-cb-${k}" class="cable"></div>` : ""}<div id="sc-${idx}-nd-${k}" class="node-card ${nd.tone === "ok" ? "ok" : nd.tone === "bad" ? "bad" : ""}"><span class="node-val">${esc(nd.val || "")}</span><span class="node-lbl">${esc(nd.label || "")}</span></div>`).join("")}</div>
      ${sc.note ? `<div class="scene-note">${esc(sc.note)}</div>` : ""}
    </section>`;
  }
  if (sc.type === "bar_compare") {
    const bars = (sc.bars || []).slice(0, 3);
    return `<section id="sc-${idx}" class="scene ${theme}">
      <div class="eyebrow">${esc(sc.eyebrow || "Perbandingan")}</div>
      <div class="bar-wrap">${bars.map((b, k) => `<div><div class="bar-head"><span>${esc(b.label || "")}</span><span style="color:${b.tone === "ok" ? "#6ECF8E" : "#C96442"}">${esc(b.valueText || "")}</span></div><div class="bar-track"><div id="sc-${idx}-bf-${k}" class="bar-fill" style="background:${b.tone === "ok" ? "#267355" : "#C96442"}"></div></div></div>`).join("")}</div>
      ${sc.note ? `<div class="scene-note">${esc(sc.note)}</div>` : ""}
    </section>`;
  }
  return `<section id="sc-${idx}" class="scene ${theme}">
    <div class="eyebrow">${esc(sc.eyebrow || "Pelajaran Utama")}</div>
    <div id="sc-${idx}-cc" class="c-card"><div class="c-head">${esc(sc.headline || "")}</div><div class="c-rule"></div><div class="c-ital">${esc(sc.italicNote || "")}</div></div>
  </section>`;
}).join("")}
<div id="cap-wrap"><div id="cap"></div></div>
<div class="disc" id="hud-disc">${esc(script.disclaimer || "Catatan Company • Data nyata & ilustrasi edukasi")}</div>
${buildEndCardHtml(assets.avatar, endQ, monetizeMode)}
</div>
<script>
const WORDS=${safeJson(words)};const D=${duration.toFixed(3)};const SE=${speechEnd.toFixed(3)};
const SCENES=${safeJson(scenes)};
const CHUNKS=buildChunks(WORDS);
${CAPTION_JS}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const $=id=>document.getElementById(id);
window.__setTime=function(t){
  $("prog-fill").style.width=(clamp(t/D,0,1)*100)+"%";
  const n=SCENES.length;
  const span=SE/n;
  SCENES.forEach((sc,i)=>{
    const el=$("sc-"+i);if(!el)return;
    const s=i*span,e=(i+1)*span;
    let op=0;
    if(i===0&&t<0.22){op=1;} // Frame 0 poster ALWAYS crisp at 100%!
    else if(t>=s&&t<=e){
      const fIn=i===0?1:eo((t-s)/0.18);
      const fOut=i===n-1?1:(1-eo((t-(e-0.14))/0.14));
      op=Math.min(fIn,fOut);
    }
    el.style.opacity=String(clamp(op,0,1));
    if(op<=0.01)return;
    const p=clamp((t-s)/span,0,1);
    if(sc.type==="icon_grid"){
      const tot=Math.max(10,Math.min(20,Number(sc.totalIcons)||20));
      const act=Math.max(1,Math.min(tot,Number(sc.activeIcons)||2));
      for(let k=0;k<tot;k++){
        const ic=$("sc-"+i+"-ic-"+k);if(!ic)continue;
        if(k<act){ic.style.opacity="1";ic.style.transform="scale("+(1+Math.sin(t*4+k)*0.06)+")";}
        else{const fade=p>0.25?Math.max(0.16,0.52-eo((p-0.25)/0.35)*0.36):0.52;ic.style.opacity=String(fade);ic.style.transform="scale(1)";}
      }
    }else if(sc.type==="window_typewriter"){
      const lines=sc.lines||[];
      lines.forEach((ln,k)=>{
        const row=$("sc-"+i+"-ln-"+k),tx=$("sc-"+i+"-tx-"+k),tg=$("sc-"+i+"-tg-"+k);if(!row||!tx)return;
        const st=k*0.18;const kIn=eo((p-st)/0.08);row.style.opacity=String(kIn);row.style.transform="translateY("+((1-kIn)*18)+"px)";
        const full=String(ln.text||"");
        const frac=clamp((p-st)/0.16,0,1);
        const count=Math.floor(full.length*frac);
        tx.textContent=full.slice(0,count)+(count<full.length&&kIn>0.2?"_":"");
        if(tg){const kTag=eo((frac-0.55)/0.35);tg.style.opacity=String(kTag);tg.style.transform="scale("+(0.85+0.15*kTag)+")";}
      });
    }else if(sc.type==="node_diagram"){
      const nodes=sc.nodes||[];
      nodes.forEach((_,k)=>{
        const nd=$("sc-"+i+"-nd-"+k);if(nd){const kn=eo((p-k*0.18)/0.10);nd.style.opacity=String(kn);nd.style.transform="translateY("+((1-kn)*26)+"px)";}
        const cb=$("sc-"+i+"-cb-"+k);if(cb){cb.style.opacity=String(eo((p-(k*0.18-0.06))/0.06));}
      });
    }else if(sc.type==="bar_compare"){
      const bars=sc.bars||[];
      bars.forEach((b,k)=>{const bf=$("sc-"+i+"-bf-"+k);if(bf){bf.style.width=(clamp(Number(b.pct)||50,8,100)*eo((p-k*0.14)/0.28))+"%";}});
    }else{
      const cc=$("sc-"+i+"-cc");if(cc){const kc=eo(p/0.18);cc.style.transform="translateY("+((1-kc)*28)+"px) scale("+(0.95+0.05*kc)+")";}
    }
  });
  const actIdx=Math.min(n-1,Math.max(0,Math.floor(t/span)));
  const actTheme=SCENES[actIdx]?.theme||"light";
  const disc=$("hud-disc");if(disc)disc.className="disc"+(actTheme==="light"?" on-light":"");
  const endOp=t>=SE?eo((t-SE)/0.35):0;
  const hudOp=String(1-endOp);
  ["hud-prog","hud-brand","hud-src","hud-disc"].forEach(id=>{const el=$(id);if(el)el.style.opacity=hudOp;});
  renderCaption($("cap"),CHUNKS,t,SE);
  $("end-card").style.opacity=String(endOp);
};
window.__setTime(0);
</script></body></html>`;
}

export function buildEngineHtml(engine, script, words, duration, speechEnd, assets, monetizeMode = "grow") {
  // All auto runs lock cleanly onto `editorial_story` (Modal Cerita style — 1 format paten per mq-lTGn-ykM!)
  return buildEditorialStory(script, words, duration, speechEnd, assets, monetizeMode);
}

export const ALL_ENGINES = ["editorial_story"];
