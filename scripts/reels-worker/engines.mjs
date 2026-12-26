/**
 * 5 Studio-Grade Visual Engines for @catatancompany IG Reels (1080x1920, 9:16 Safe Zone)
 * 1. diorama_3d        - Three.js 3D Isometric Career Diorama (r147 offline UMD, sRGB->linear)
 * 2. dual_card_psych   - Split Team A vs Team B + morphing chapter pill + hazard track
 * 3. office_padlock    - Overhead warm desk + Offering/Doc + locked yellow padlock (fixed cup pos)
 * 4. dark_spotlight    - Midnight spotlight + rain + red-eyed critics + balance scale (full hair dome)
 * 5. editorial_cutaway - Monochrome technical diagram + spot-color callouts (fixed dot clearance)
 */

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const safeJson = (obj) => JSON.stringify(obj).replace(/<\//g, "<\\/");

function endCardHtml(avatarSrc, questionHtml, ctaText) {
  return `
  <div id="end-card" style="position:absolute;inset:0;background:rgba(20,20,19,0.91);backdrop-filter:blur(10px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;opacity:0;z-index:90;color:#F4F1EA;text-align:center;padding:0 68px;">
    ${avatarSrc ? `<img src="${avatarSrc}" style="width:136px;height:136px;border-radius:32px;border:4px solid #F5C542;box-shadow:0 16px 40px rgba(0,0,0,0.45);" />` : ""}
    <div style="font-size:54px;font-weight:900;line-height:1.18;letter-spacing:-.02em;">${questionHtml}</div>
    <div style="background:#F5C542;color:#141413;border-radius:999px;padding:22px 50px;font-size:33px;font-weight:900;box-shadow:0 12px 30px rgba(245,197,66,0.28);">${esc(ctaText)}</div>
    <div style="font-size:28px;font-weight:800;color:#E8E3D8;letter-spacing:.01em;">careerclarity-app.vercel.app</div>
  </div>`;
}

const CAPTION_JS = `
function buildChunks(words){
  const chunks=[];let cur=[];
  for(let i=0;i<words.length;i++){
    cur.push(words[i]);
    const gap=(words[i+1]?.start??999)-words[i].end;
    if(cur.length>=4||gap>0.42||i===words.length-1){
      chunks.push({start:cur[0].start,end:cur[cur.length-1].end+0.28,words:cur});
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

function buildDualCardPsych(script, words, duration, speechEnd, assets) {
  const leftName = (script.leftLabel || "ARIF").slice(0, 12).toUpperCase();
  const rightName = (script.rightLabel || "NADIA").slice(0, 12).toUpperCase();
  const leftSub = (script.leftSub || "Asal Sebar CV").slice(0, 22);
  const rightSub = (script.rightSub || "Strategi Terukur").slice(0, 22);
  const leftPills = (script.leftPills || ["ghosting", "ditolak", "burnout", "stuck"]).slice(0, 4);
  const rightPills = (script.rightPills || ["CV ATS rapi", "bukti angka", "latihan suara"]).slice(0, 3);
  const trackSteps = (script.trackSteps || ["APPLY", "SCREENING", "INTERVIEW"]).slice(0, 3);
  const chapters = (script.chapters || ["1  BULAN KE-1", "2  BULAN KE-2", "3  HASIL AKHIR"]).slice(0, 3);
  const offerBadge = (script.rightBadge || "2 INTERVIEW").slice(0, 14).toUpperCase();
  const endQ = script.endQuestion || `Kamu lebih dekat ke <span style="color:#E07A5B">${esc(leftName)}</span><br/>atau <span style="color:#6ED39A">${esc(rightName)}</span>?`;

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#14131B;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif;color:#F4F1EA}
#stage{position:relative;width:1080px;height:1920px;background:radial-gradient(circle at 50% 35%, #232132 0%, #14131B 68%, #0E0D13 100%);overflow:hidden}
.brand{position:absolute;top:58px;left:58px;display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.07);border:2px solid rgba(255,255,255,.14);border-radius:999px;padding:10px 24px 10px 12px;font-size:24px;font-weight:800}
.brand img{width:38px;height:38px;border-radius:10px}
#chapter{position:absolute;top:148px;left:50%;transform:translateX(-50%);background:rgba(245,197,66,.12);border:2.5px solid #F5C542;color:#F5C542;border-radius:999px;padding:12px 34px;font-size:26px;font-weight:900;letter-spacing:.08em;white-space:nowrap}
.cards{position:absolute;top:256px;left:56px;right:56px;height:860px;display:flex;gap:34px;align-items:stretch}
.card{flex:1;border-radius:36px;padding:42px 30px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;position:relative}
#card-l{background:linear-gradient(180deg, rgba(184,74,46,.18) 0%, rgba(30,22,22,.88) 100%);border:3.5px solid #E07A5B;box-shadow:0 0 40px rgba(184,74,46,.22)}
#card-r{background:linear-gradient(180deg, rgba(27,122,70,.20) 0%, rgba(16,32,26,.88) 100%);border:3.5px solid #6ED39A;box-shadow:0 0 40px rgba(110,211,154,.20)}
.name-pill{padding:10px 30px;border-radius:999px;font-size:26px;font-weight:900;letter-spacing:.08em}
#card-l .name-pill{background:#B84A2E;color:#fff}
#card-r .name-pill{background:#1B7A46;color:#fff}
.csub{font-size:26px;font-weight:600;color:#DCD8CE;margin-top:14px;text-align:center}
.pills{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;width:100%}
.pill{padding:10px 20px;border-radius:999px;font-size:24px;font-weight:800;opacity:0}
.p-bad{background:rgba(184,74,46,.24);border:2px solid #E07A5B;color:#FFD5C8}
.p-good{background:rgba(27,122,70,.26);border:2px solid #6ED39A;color:#D6FBE5}
#vs{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:86px;height:86px;border-radius:50%;background:#14131B;border:4px solid #F5C542;color:#F5C542;font-size:32px;font-weight:900;display:flex;align-items:center;justify-content:center;z-index:10;box-shadow:0 8px 24px rgba(0,0,0,.5)}
#offer-badge{position:absolute;top:140px;right:24px;background:#F5C542;color:#141413;border:4px solid #141413;border-radius:18px;padding:10px 20px;font-size:22px;font-weight:900;transform:rotate(6deg);opacity:0}
#track-box{position:absolute;top:1170px;left:56px;right:56px;background:rgba(255,255,255,.06);border:2px solid rgba(255,255,255,.14);border-radius:26px;padding:28px 34px}
.track-labels{display:flex;justify-content:space-between;font-size:22px;font-weight:800;letter-spacing:.08em;color:#C8C4B8;margin-bottom:18px}
.bar-row{height:24px;background:rgba(255,255,255,.12);border-radius:999px;overflow:visible;position:relative;margin-bottom:16px}
.bar-fill{height:100%;border-radius:999px;width:0%}
#barrier{position:absolute;top:-10px;left:46%;width:18px;height:44px;background:repeating-linear-gradient(45deg,#F5C542,#F5C542 8px,#141413 8px,#141413 16px);border:2px solid #141413;border-radius:4px}
#cap-wrap{position:absolute;bottom:186px;left:54px;right:54px;display:flex;justify-content:center}
#cap{background:rgba(20,19,24,.90);border:2px solid rgba(245,197,66,.26);border-radius:24px;padding:20px 36px;text-align:center;font-size:44px;font-weight:900;line-height:1.25;max-width:950px;color:#F4F1EA}
.cw.act{color:#F5C542}
.prog{position:absolute;bottom:112px;left:64px;right:64px;height:8px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden}
#prog-fill{height:100%;width:0%;background:#F5C542;border-radius:999px}
.disc{position:absolute;bottom:64px;left:0;right:0;text-align:center;font-size:20px;color:rgba(244,241,234,.45);font-weight:600}
</style></head><body><div id="stage">
  <div class="brand">${assets.avatar ? `<img src="${assets.avatar}" />` : ""}<span>@catatancompany</span></div>
  <div id="chapter">${esc(chapters[0])}</div>
  <div class="cards">
    <div id="card-l" class="card">
      <div style="text-align:center"><div class="name-pill">${esc(leftName)}</div><div class="csub">${esc(leftSub)}</div></div>
      <svg width="260" height="320" viewBox="0 0 260 320">
        <rect x="42" y="182" width="176" height="122" rx="60" fill="#B84A2E" stroke="#141413" stroke-width="7"/>
        <circle cx="130" cy="112" r="72" fill="#F0C7A1" stroke="#141413" stroke-width="7"/>
        <path d="M58 100 C54 32, 206 32, 202 100 C186 78, 152 68, 130 78 C108 68, 74 78, 58 100 Z" fill="#18171C"/>
        <path d="M58 98 A72 72 0 0 1 202 98 C184 82, 160 80, 130 84 C100 80, 76 82, 58 98 Z" fill="#18171C"/>
        <line x1="88" y1="88" x2="118" y2="96" stroke="#141413" stroke-width="7" stroke-linecap="round"/>
        <line x1="172" y1="88" x2="142" y2="96" stroke="#141413" stroke-width="7" stroke-linecap="round"/>
        <circle cx="103" cy="112" r="9" fill="#141413"/><circle cx="157" cy="112" r="9" fill="#141413"/>
        <rect id="tear-l" x="96" y="122" width="14" height="72" rx="7" fill="#64B5F6" opacity=".85"/>
        <rect id="tear-r" x="150" y="122" width="14" height="72" rx="7" fill="#64B5F6" opacity=".85"/>
        <path d="M106 154 Q130 132 154 154" fill="none" stroke="#141413" stroke-width="7" stroke-linecap="round"/>
      </svg>
      <div class="pills">${leftPills.map((p, i) => `<div id="lp-${i}" class="pill p-bad">${esc(p)}</div>`).join("")}</div>
    </div>
    <div id="vs">VS</div>
    <div id="card-r" class="card">
      <div style="text-align:center"><div class="name-pill">${esc(rightName)}</div><div class="csub">${esc(rightSub)}</div></div>
      <div id="offer-badge">${esc(offerBadge)}</div>
      <svg width="260" height="320" viewBox="0 0 260 320">
        <path d="M40 304 C40 205, 62 42, 130 42 C198 42, 220 205, 220 304 Z" fill="#1B7A46" stroke="#141413" stroke-width="7"/>
        <circle cx="130" cy="126" r="64" fill="#F2CAA4" stroke="#141413" stroke-width="7"/>
        <path d="M90 118 Q106 102 122 118" fill="none" stroke="#141413" stroke-width="7" stroke-linecap="round"/>
        <path d="M138 118 Q154 102 170 118" fill="none" stroke="#141413" stroke-width="7" stroke-linecap="round"/>
        <path d="M106 146 Q130 172 154 146" fill="none" stroke="#141413" stroke-width="7" stroke-linecap="round"/>
      </svg>
      <div class="pills">${rightPills.map((p, i) => `<div id="rp-${i}" class="pill p-good">${esc(p)}</div>`).join("")}</div>
    </div>
  </div>
  <div id="track-box">
    <div class="track-labels"><span>${esc(trackSteps[0])}</span><span>${esc(trackSteps[1])}</span><span style="color:#6ED39A">${esc(trackSteps[2])} ✓</span></div>
    <div class="bar-row"><div id="bar-l" class="bar-fill" style="background:#E07A5B"></div><div id="barrier"></div></div>
    <div class="bar-row" style="margin-bottom:0"><div id="bar-r" class="bar-fill" style="background:#6ED39A"></div></div>
  </div>
  <div id="cap-wrap"><div id="cap"></div></div>
  <div class="prog"><div id="prog-fill"></div></div>
  <div class="disc">Ilustrasi simulasi • Catatan Company</div>
  ${endCardHtml(assets.avatar, endQ, 'Komen "AI" untuk link di DM')}
</div>
<script>
const WORDS=${safeJson(words)};const D=${duration.toFixed(3)};const SE=${speechEnd.toFixed(3)};
const CH=${safeJson(chapters)};
const CHUNKS=buildChunks(WORDS);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const $=id=>document.getElementById(id);
${CAPTION_JS}
window.__setTime=function(t){
  const p=clamp(t/D,0,1);
  $("prog-fill").style.width=(p*100)+"%";
  $("chapter").textContent=p<0.33?CH[0]:p<0.66?CH[1]:CH[2];
  const cl=eo(t/0.4);
  $("card-l").style.transform="translateY("+((1-cl)*24)+"px)";
  $("card-r").style.transform="translateY("+((1-cl)*24)+"px)";
  const tears=45+Math.abs(Math.sin(t*5))*36;
  $("tear-l").setAttribute("height",String(tears));
  $("tear-r").setAttribute("height",String(tears));
  for(let i=0;i<${leftPills.length};i++){
    const el=$("lp-"+i);if(el){const k=eo((p-(0.12+i*0.09))/0.06);el.style.opacity=String(k);el.style.transform="scale("+(0.8+0.2*k)+")";}
  }
  for(let i=0;i<${rightPills.length};i++){
    const el=$("rp-"+i);if(el){const k=eo((p-(0.42+i*0.1))/0.06);el.style.opacity=String(k);el.style.transform="scale("+(0.8+0.2*k)+")";}
  }
  const ob=eo((p-0.70)/0.07);
  $("offer-badge").style.opacity=String(ob);
  $("offer-badge").style.transform="rotate(6deg) scale("+(1.4-0.4*ob)+")";
  $("bar-l").style.width=Math.min(46,eo(p/0.38)*46)+"%";
  $("bar-r").style.width=Math.min(100,eo((p-0.15)/0.65)*100)+"%";
  renderCaption($("cap"),CHUNKS,t,SE);
  $("end-card").style.opacity=String(t>=SE?eo((t-SE)/0.45):0);
};
window.__setTime(0);
</script></body></html>`;
}

function buildOfficePadlock(script, words, duration, speechEnd, assets) {
  const quote = (script.quoteBubble || "Budgetnya belum bisa segitu dulu, ya.").slice(0, 56);
  const docTitle = (script.docTitle || "OFFERING LETTER").slice(0, 22).toUpperCase();
  const statusPill = (script.statusPill || "PENDING").slice(0, 12).toUpperCase();
  const rows = (script.rows || [
    { title: "Skill teknis cocok", ok: true },
    { title: "Interview HR lolos", ok: true },
    { title: "Negosiasi gaji buntu", ok: false },
  ]).slice(0, 3);
  const signLabel = (script.signLabel || "Tanda Tangan Persetujuan HRD").slice(0, 36);
  const stamp = (script.stampLabel || "TERKUNCI").slice(0, 14).toUpperCase();
  const endQ = script.endQuestion || `Pernah kejadian begini?<br/><span style="color:#F5C542">Siapin bukti &amp; strategi dulu.</span>`;

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#C79A6B;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif;color:#141413}
#stage{position:relative;width:1080px;height:1920px;background:#C79A6B;overflow:hidden}
.plank{position:absolute;left:0;right:0;height:6px;background:#B08152}
.brand{position:absolute;top:56px;left:58px;display:flex;align-items:center;gap:12px;background:#FFFFFF;border:4px solid #141413;border-radius:999px;padding:10px 24px;font-size:24px;font-weight:900;z-index:20}
.brand img{height:30px}
.ep{position:absolute;top:58px;right:58px;background:#B84A2E;color:#fff;border:4px solid #141413;border-radius:999px;padding:12px 26px;font-size:24px;font-weight:900;z-index:20}
/* Coffee cup placed cleanly in BOTTOM-RIGHT on wood desk — ZERO overlap with card! */
#mug{position:absolute;bottom:340px;right:34px;width:132px;height:132px;border-radius:50%;background:#FFFFFF;border:7px solid #141413;box-shadow:8px 10px 0 rgba(20,20,19,.24);z-index:12;display:flex;align-items:center;justify-content:center}
#mug-inner{width:88px;height:88px;border-radius:50%;background:#5A3921;border:5px solid #141413;display:flex;align-items:center;justify-content:center;color:#F4F1EA;font-size:32px}
#desk-tray{position:absolute;top:172px;left:58px;right:58px;height:1210px;background:#EFE9DC;border:7px solid #141413;border-radius:36px;box-shadow:14px 16px 0 rgba(20,20,19,.22);padding:38px 34px;z-index:15}
#quote{background:#FFFFFF;border:6px solid #141413;border-radius:26px;padding:24px 30px;font-size:36px;font-weight:900;line-height:1.25;margin-bottom:28px;box-shadow:0 6px 0 #141413}
#doc{background:#FFFFFF;border:7px solid #141413;border-radius:28px;overflow:hidden;box-shadow:10px 10px 0 rgba(20,20,19,.16)}
.doc-head{background:#141413;color:#F4F1EA;padding:28px 36px;display:flex;justify-content:space-between;align-items:center}
.doc-head h2{font-size:38px;font-weight:900;letter-spacing:.02em}
.status{background:#9E3C23;color:#fff;padding:10px 24px;border-radius:999px;font-size:24px;font-weight:900}
.doc-body{padding:36px}
.row{display:flex;align-items:center;gap:20px;font-size:36px;font-weight:800;margin-bottom:28px;opacity:0}
.ico{width:52px;height:52px;border-radius:14px;border:5px solid #141413;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:900;flex-shrink:0}
.ico.ok{background:#E9F5EE;color:#1B7A46}
.ico.bad{background:#FBEAE6;color:#B84A2E}
.sig-box{margin-top:16px;border:6px dashed #141413;border-radius:22px;background:#F9F6F0;padding:26px 32px;min-height:310px;position:relative}
#lock-svg{position:absolute;left:50%;top:56%;transform:translate(-50%,-50%)}
#stamp-tag{position:absolute;top:24px;right:24px;background:#B84A2E;color:#fff;border:6px solid #141413;border-radius:16px;padding:10px 24px;font-size:30px;font-weight:900;transform:rotate(-8deg);opacity:0}
#cap-wrap{position:absolute;bottom:146px;left:58px;right:58px;display:flex;justify-content:center;z-index:30}
#cap{background:#FFFFFF;border:6px solid #141413;box-shadow:0 9px 0 #141413;border-radius:24px;padding:20px 36px;font-size:44px;font-weight:900;text-align:center;max-width:950px;color:#141413}
.cw.act{color:#B84A2E}
.disc{position:absolute;bottom:78px;left:0;right:0;text-align:center;font-size:20px;font-weight:700;color:rgba(20,20,19,.55);z-index:20}
</style></head><body><div id="stage">
  <div class="plank" style="top:340px"></div><div class="plank" style="top:760px"></div>
  <div class="plank" style="top:1180px"></div><div class="plank" style="top:1600px"></div>
  <div class="brand">${assets.logoInline ? `<img src="${assets.logoInline}" />` : `Catatan Company`}</div>
  <div class="ep">${esc((script.kicker || "REALITA HR").slice(0, 14).toUpperCase())}</div>
  <div id="desk-tray">
    <div id="quote">&ldquo;${esc(quote)}&rdquo;</div>
    <div id="doc">
      <div class="doc-head"><h2>${esc(docTitle)}</h2><div id="doc-status" class="status">${esc(statusPill)}</div></div>
      <div class="doc-body">
        ${rows.map((r, i) => `<div id="dr-${i}" class="row"><div class="ico ${i < 2 && r.ok !== false ? "ok" : "bad"}">${i < 2 && r.ok !== false ? "✓" : "✕"}</div><div>${esc((r.title || "").slice(0, 32))}</div></div>`).join("")}
        <div class="sig-box">
          <div style="font-size:26px;font-weight:800;color:#6B6A66">${esc(signLabel)}</div>
          <svg id="lock-svg" width="160" height="175" viewBox="0 0 160 175">
            <path id="shackle" d="M44 74 V50 A36 36 0 0 1 116 50 V74" fill="none" stroke="#141413" stroke-width="14" stroke-linecap="round"/>
            <rect x="24" y="72" width="112" height="88" rx="18" fill="#F5C542" stroke="#141413" stroke-width="9"/>
            <circle cx="80" cy="108" r="14" fill="#141413"/>
            <rect x="74" y="114" width="12" height="24" rx="5" fill="#141413"/>
          </svg>
          <svg id="pencil" width="180" height="180" viewBox="0 0 180 180" style="position:absolute;right:18px;bottom:22px;">
            <g transform="rotate(-38 90 90)">
              <rect x="52" y="72" width="108" height="32" rx="6" fill="#B84A2E" stroke="#141413" stroke-width="7"/>
              <polygon points="52,72 18,88 52,104" fill="#F4EFE6" stroke="#141413" stroke-width="7"/>
              <polygon points="28,83 18,88 28,93" fill="#141413"/>
            </g>
          </svg>
          <div id="stamp-tag">${esc(stamp)}</div>
        </div>
      </div>
    </div>
  </div>
  <!-- Moved coffee cup clear of card header! -->
  <div id="mug"><div id="mug-inner">♥</div></div>
  <div id="cap-wrap"><div id="cap"></div></div>
  <div class="disc">Ilustrasi simulasi • Catatan Company</div>
  ${endCardHtml(assets.avatar, endQ, 'Komen "AI" untuk link di DM')}
</div>
<script>
const WORDS=${safeJson(words)};const D=${duration.toFixed(3)};const SE=${speechEnd.toFixed(3)};
const CHUNKS=buildChunks(WORDS);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const $=id=>document.getElementById(id);
${CAPTION_JS}
window.__setTime=function(t){
  const p=clamp(t/D,0,1);
  const enter=eo(t/0.45);
  $("desk-tray").style.transform="translateY("+((1-enter)*46)+"px)";
  for(let i=0;i<3;i++){const el=$("dr-"+i);if(el){const k=eo((p-(0.12+i*0.14))/0.07);el.style.opacity=String(k);el.style.transform="translateX("+((1-k)*-30)+"px)";}}
  const shake=p>0.48&&p<0.68?Math.sin(t*36)*6:0;
  $("lock-svg").style.transform="translate(calc(-50% + "+shake+"px), -50%) scale("+(0.95+eo((p-0.42)/0.08)*0.1)+")";
  const penY=Math.sin(t*3.2)*10;
  $("pencil").style.transform="translateY("+penY+"px)";
  const st=eo((p-0.72)/0.07);
  $("stamp-tag").style.opacity=String(st);
  $("stamp-tag").style.transform="rotate(-8deg) scale("+(1.5-0.5*st)+")";
  renderCaption($("cap"),CHUNKS,t,SE);
  $("end-card").style.opacity=String(t>=SE?eo((t-SE)/0.45):0);
};
window.__setTime(0);
</script></body></html>`;
}

function buildDarkSpotlight(script, words, duration, speechEnd, assets) {
  const kicker = (script.kicker || "REALITA KANTOR").slice(0, 18).toUpperCase();
  const title1 = (script.hookLine1 || script.hookBanner || "KENAPA BANYAK ORANG").slice(0, 26).toUpperCase();
  const title2 = (script.hookLine2 || "RESIGN DIAM-DIAM?").slice(0, 26).toUpperCase();
  const criticL = (script.criticLeft || "Gitu doang ngeluh?").slice(0, 26);
  const criticR = (script.criticRight || "Bersyukur masih kerja!").slice(0, 26);
  const scaleL = (script.scaleLeft || "GAJI").slice(0, 12).toUpperCase();
  const scaleR = (script.scaleRight || "BEBAN 3x").slice(0, 14).toUpperCase();
  const endQ = script.endQuestion || `Pernah ngerasa begini?<br/><span style="color:#F5C542">Cek opsi karirmu lebih awal.</span>`;

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#0F1522;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif;color:#F4F1EA}
#stage{position:relative;width:1080px;height:1920px;background:#0F1522;overflow:hidden}
#kicker{position:absolute;top:148px;width:100%;text-align:center;font-size:26px;font-weight:900;letter-spacing:.14em;color:#E07A5B}
#headline{position:absolute;top:206px;left:56px;right:56px;text-align:center;font-size:66px;font-weight:900;line-height:1.12;letter-spacing:-.02em}
#headline span{color:#F5C542}
.bubble{position:absolute;background:#FFFFFF;color:#141413;border:4px solid #141413;border-radius:20px;padding:18px 28px;font-size:28px;font-weight:900;box-shadow:0 12px 30px rgba(0,0,0,.4);opacity:0}
#cap-wrap{position:absolute;bottom:192px;left:56px;right:56px;display:flex;justify-content:center;z-index:30}
#cap{background:rgba(15,21,34,.88);border:2px solid rgba(245,197,66,.26);border-radius:24px;padding:20px 36px;text-align:center;font-size:46px;font-weight:900;line-height:1.25;max-width:950px;color:#F4F1EA}
.cw.act{color:#F5C542}
.disc{position:absolute;bottom:92px;left:0;right:0;text-align:center;font-size:20px;color:rgba(244,241,234,.42);font-weight:600}
</style></head><body><div id="stage">
  <svg width="1080" height="1920" viewBox="0 0 1080 1920" style="position:absolute;inset:0">
    <!-- Spotlight beam -->
    <polygon points="540,340 160,1320 920,1320" fill="rgba(245,210,120,0.12)"/>
    <ellipse cx="540" cy="1290" rx="340" ry="72" fill="rgba(245,210,120,0.14)"/>
    <!-- Rain streaks -->
    <g id="rain" stroke="rgba(200,220,255,0.22)" stroke-width="3" stroke-linecap="round">
      <line x1="120" y1="300" x2="100" y2="390"/><line x1="260" y1="540" x2="240" y2="620"/>
      <line x1="890" y1="420" x2="870" y2="510"/><line x1="970" y1="780" x2="950" y2="870"/>
      <line x1="180" y1="900" x2="160" y2="990"/><line x1="810" y1="1060" x2="790" y2="1150"/>
    </g>
    <!-- Red-eyed Shadow Critics -->
    <g id="crit-l" opacity="0.9">
      <rect x="78" y="880" width="176" height="360" rx="88" fill="#070A10" stroke="#1E2738" stroke-width="4"/>
      <circle cx="166" cy="830" r="62" fill="#070A10" stroke="#1E2738" stroke-width="4"/>
      <circle cx="144" cy="824" r="9" fill="#FF3B30"/><circle cx="188" cy="824" r="9" fill="#FF3B30"/>
    </g>
    <g id="crit-r" opacity="0.9">
      <rect x="826" y="880" width="176" height="360" rx="88" fill="#070A10" stroke="#1E2738" stroke-width="4"/>
      <circle cx="914" cy="830" r="62" fill="#070A10" stroke="#1E2738" stroke-width="4"/>
      <circle cx="892" cy="824" r="9" fill="#FF3B30"/><circle cx="936" cy="824" r="9" fill="#FF3B30"/>
    </g>
    <!-- Hero Worker with FULL rounded hair dome (fixed!) -->
    <g id="hero">
      <rect x="444" y="920" width="192" height="270" rx="72" fill="#2A3A54" stroke="#0C1018" stroke-width="8"/>
      <circle cx="540" cy="842" r="80" fill="#F0C59D" stroke="#0C1018" stroke-width="8"/>
      <!-- Solid full rounded hair dome covering crown cleanly -->
      <path d="M458 836 A82 82 0 0 1 622 836 C600 804, 574 798, 540 804 C506 798, 480 804, 458 836 Z" fill="#141413"/>
      <ellipse cx="540" cy="788" rx="74" ry="36" fill="#141413"/>
      <line x1="494" y1="844" x2="524" y2="844" stroke="#141413" stroke-width="8" stroke-linecap="round"/>
      <line x1="556" y1="844" x2="586" y2="844" stroke="#141413" stroke-width="8" stroke-linecap="round"/>
      <line x1="518" y1="882" x2="562" y2="882" stroke="#141413" stroke-width="8" stroke-linecap="round"/>
      <path id="sweat" d="M618 820 C630 848, 630 864, 618 864 C606 864, 606 848, 618 820 Z" fill="#5AA9E6"/>
    </g>
    <!-- Tipping Balance Scale -->
    <g transform="translate(540,1275)">
      <rect x="-12" y="0" width="24" height="150" rx="6" fill="#6D727A"/>
      <rect x="-90" y="138" width="180" height="22" rx="8" fill="#6D727A"/>
      <g id="beam">
        <rect x="-260" y="-12" width="520" height="24" rx="12" fill="#8C929C"/>
        <rect x="-252" y="-66" width="166" height="58" rx="12" fill="#1B7A46" stroke="#0C1018" stroke-width="5"/>
        <text x="-169" y="-28" text-anchor="middle" font-size="28" font-weight="900" fill="#FFFFFF">${esc(scaleL)}</text>
        <rect x="86" y="-66" width="186" height="58" rx="12" fill="#B84A2E" stroke="#0C1018" stroke-width="5"/>
        <text x="179" y="-28" text-anchor="middle" font-size="28" font-weight="900" fill="#FFFFFF">${esc(scaleR)}</text>
      </g>
    </g>
  </svg>
  <div id="kicker">${esc(kicker)}</div>
  <div id="headline">${esc(title1)}<br/><span>${esc(title2)}</span></div>
  <div id="bl" class="bubble" style="top:660px;left:42px">&ldquo;${esc(criticL)}&rdquo;</div>
  <div id="br" class="bubble" style="top:700px;right:42px">&ldquo;${esc(criticR)}&rdquo;</div>
  <div id="cap-wrap"><div id="cap"></div></div>
  <div class="disc">Ilustrasi simulasi • Catatan Company</div>
  ${endCardHtml(assets.avatar, endQ, 'Komen "AI" untuk link di DM')}
</div>
<script>
const WORDS=${safeJson(words)};const D=${duration.toFixed(3)};const SE=${speechEnd.toFixed(3)};
const CHUNKS=buildChunks(WORDS);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const $=id=>document.getElementById(id);
${CAPTION_JS}
window.__setTime=function(t){
  const p=clamp(t/D,0,1);
  const rainY=(t*360)%260;
  $("rain").setAttribute("transform","translate(0,"+rainY+")");
  const bl=eo((p-0.14)/0.07);$("bl").style.opacity=String(bl);$("bl").style.transform="scale("+(0.8+0.2*bl)+")";
  const br=eo((p-0.30)/0.07);$("br").style.opacity=String(br);$("br").style.transform="scale("+(0.8+0.2*br)+")";
  const tilt=4+eo((p-0.25)/0.45)*11;
  $("beam").setAttribute("transform","rotate("+tilt+")");
  $("sweat").setAttribute("transform","translate(0,"+((t*24)%18)+")");
  renderCaption($("cap"),CHUNKS,t,SE);
  $("end-card").style.opacity=String(t>=SE?eo((t-SE)/0.45):0);
};
window.__setTime(0);
</script></body></html>`;
}

function buildEditorialCutaway(script, words, duration, speechEnd, assets) {
  const kicker = (script.kicker || "BEDAH REKRUTMEN").slice(0, 18).toUpperCase();
  const h1 = (script.hookLine1 || "CV bagus bisa gagal").slice(0, 26);
  const h2 = (script.hookLine2 || "sebelum dibaca manusia.").slice(0, 28);
  const stats = script.funnelStats || [
    { lbl: "MASUK", val: "100%", col: "#F4F1EA" },
    { lbl: "TERSARING", val: "SISTEM", col: "#E07A5B" },
    { lbl: "LOLOS", val: "SHORTLIST", col: "#6ED39A" },
  ];
  const layers = (script.rows || [
    { title: "PARSER & KEYWORD", sub: "Cek skor %" },
    { title: "GAMBAR / TABEL", sub: "NYANGKUT!" },
    { title: "TEKS 1 KOLOM", sub: "TERBACA RAPI" },
  ]).slice(0, 3);
  const bottomTag = (script.stampLabel || "AUTO-SKIP").slice(0, 16).toUpperCase();
  const endQ = script.endQuestion || `Mau tahu format yang<br/><span style="color:#6ED39A">aman kebaca ATS?</span>`;

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#F4F1EA;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif;color:#141413}
#stage{position:relative;width:1080px;height:1920px;background:#F4F1EA;overflow:hidden}
.brand{position:absolute;top:58px;left:58px;display:flex;align-items:center;gap:12px;font-size:24px;font-weight:900}
.brand img{height:34px}
.kicker{position:absolute;top:56px;right:58px;background:#141413;color:#F4F1EA;border-radius:999px;padding:12px 26px;font-size:22px;font-weight:900;letter-spacing:.08em}
#headline{position:absolute;top:148px;left:58px;right:58px;font-size:60px;font-weight:900;line-height:1.12;letter-spacing:-.025em}
#headline span{color:#B84A2E}
#sub-disc{position:absolute;top:304px;left:58px;font-size:24px;color:#6B6A66;font-weight:600}
#funnel{position:absolute;top:376px;left:58px;right:58px;background:#141413;color:#F4F1EA;border-radius:26px;padding:28px 36px;display:flex;justify-content:space-between;align-items:center;box-shadow:0 16px 36px rgba(20,20,19,.18)}
.fcol .fl{font-size:19px;font-weight:700;letter-spacing:.08em;color:#A8A49A;margin-bottom:6px}
.fcol .fv{font-size:38px;font-weight:900}
#diagram{position:absolute;top:560px;left:50%;transform:translateX(-50%);width:980px;height:780px}
.layer-card{position:absolute;left:50%;transform:translateX(-50%);width:480px;height:122px;border:6px solid #141413;border-radius:20px;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:900;text-align:center;padding:0 26px;opacity:0}
.callout{position:absolute;background:#141413;color:#F4F1EA;border-radius:14px;padding:16px 24px;font-size:24px;font-weight:900;letter-spacing:.04em;opacity:0;white-space:nowrap}
.dot{position:absolute;width:28px;height:28px;border-radius:50%;border:5px solid #141413;opacity:0}
#cap-wrap{position:absolute;bottom:164px;left:56px;right:56px;display:flex;justify-content:center;z-index:30}
#cap{background:#141413;border-radius:26px;padding:24px 40px;text-align:center;font-size:44px;font-weight:900;color:#F4F1EA;max-width:960px;box-shadow:0 14px 32px rgba(20,20,19,.2)}
.cw.act{background:#F5C542;color:#141413;padding:0 10px;border-radius:10px}
.disc{position:absolute;bottom:84px;left:0;right:0;text-align:center;font-size:20px;color:rgba(20,20,19,.52);font-weight:600}
</style></head><body><div id="stage">
  <div class="brand">${assets.logoInline ? `<img src="${assets.logoInline}" />` : `Catatan Company`}</div>
  <div class="kicker">${esc(kicker)}</div>
  <div id="headline">${esc(h1)}<br/><span>${esc(h2)}</span></div>
  <div id="sub-disc">Ilustrasi simulasi alur screening perusahaan</div>
  <div id="funnel">
    <div class="fcol"><div class="fl">${esc((stats[0]?.lbl || "MASUK").toUpperCase())}</div><div class="fv" style="color:${stats[0]?.col || "#F4F1EA"}">${esc(stats[0]?.val || "100%")}</div></div>
    <div style="font-size:32px;color:#6B6A66">→</div>
    <div class="fcol"><div class="fl">${esc((stats[1]?.lbl || "TERSARING").toUpperCase())}</div><div class="fv" style="color:${stats[1]?.col || "#E07A5B"}">${esc(stats[1]?.val || "SISTEM")}</div></div>
    <div style="font-size:32px;color:#6B6A66">→</div>
    <div class="fcol"><div class="fl">${esc((stats[2]?.lbl || "SHORTLIST").toUpperCase())}</div><div class="fv" style="color:${stats[2]?.col || "#6ED39A"}">${esc(stats[2]?.val || "LOLOS")}</div></div>
  </div>
  <div id="diagram">
    <!-- Outer Blueprint Frame -->
    <div style="position:absolute;left:50%;top:18px;transform:translateX(-50%);width:548px;height:550px;background:#E2DFD6;border:8px solid #141413;border-radius:36px"></div>
    <!-- Layer 1 + outer-right yellow dot (ZERO collision with text!) -->
    <div id="ly-0" class="layer-card" style="top:72px;background:#FFFFFF">${esc((layers[0]?.title || "PARSER & KEYWORD").slice(0, 22))}</div>
    <div id="ln-0" style="position:absolute;left:732px;top:131px;width:72px;height:5px;background:#141413;opacity:0"></div>
    <div id="dt-0" class="dot" style="left:722px;top:120px;background:#F5C542"></div>
    <div id="co-0" class="callout" style="left:800px;top:102px">${esc((layers[0]?.sub || "CEK SKOR %").slice(0, 14).toUpperCase())}</div>

    <!-- Layer 2 + outer-left terracotta dot -->
    <div id="ly-1" class="layer-card" style="top:234px;background:#B84A2E;color:#FFFFFF">✕ ${esc((layers[1]?.title || "GAMBAR / TABEL").slice(0, 18))}</div>
    <div id="ln-1" style="position:absolute;left:184px;top:293px;width:74px;height:5px;background:#141413;opacity:0"></div>
    <div id="dt-1" class="dot" style="left:238px;top:282px;background:#B84A2E"></div>
    <div id="co-1" class="callout" style="left:0;top:264px">${esc((layers[1]?.sub || "NYANGKUT!").slice(0, 14).toUpperCase())}</div>

    <!-- Layer 3 clean emerald checkmark -->
    <div id="ly-2" class="layer-card" style="top:396px;background:#FFFFFF;color:#141413">✓ ${esc((layers[2]?.title || "TEKS 1 KOLOM").slice(0, 20))}</div>

    <!-- Dashed drop line to AUTO-SKIP -->
    <div id="drop-line" style="position:absolute;left:540px;top:568px;width:8px;height:98px;border-left:8px dashed #B84A2E;opacity:0"></div>
    <div id="skip-tag" class="callout" style="left:50%;top:668px;transform:translateX(-50%);background:#B84A2E;border:5px solid #141413;font-size:28px;padding:16px 40px">${esc(bottomTag)}</div>
  </div>
  <div id="cap-wrap"><div id="cap"></div></div>
  <div class="disc">Catatan Company • Simulasi alur ilustrasi</div>
  ${endCardHtml(assets.avatar, endQ, 'Komen "AI" untuk link di DM')}
</div>
<script>
const WORDS=${safeJson(words)};const D=${duration.toFixed(3)};const SE=${speechEnd.toFixed(3)};
const CHUNKS=buildChunks(WORDS);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const $=id=>document.getElementById(id);
${CAPTION_JS}
window.__setTime=function(t){
  const p=clamp(t/D,0,1);
  [0,1,2].forEach(i=>{
    const el=$("ly-"+i);const k=eo((p-(0.08+i*0.18))/0.08);
    el.style.opacity=String(k);el.style.transform="translateX(-50%) translateY("+((1-k)*24)+"px)";
  });
  ["ln-0","dt-0","co-0"].forEach(id=>{const el=$(id);el.style.opacity=String(eo((p-0.22)/0.06));});
  ["ln-1","dt-1","co-1"].forEach(id=>{const el=$(id);el.style.opacity=String(eo((p-0.42)/0.06));});
  $("drop-line").style.opacity=String(eo((p-0.58)/0.08));
  $("skip-tag").style.opacity=String(eo((p-0.64)/0.08));
  renderCaption($("cap"),CHUNKS,t,SE);
  $("end-card").style.opacity=String(t>=SE?eo((t-SE)/0.45):0);
};
window.__setTime(0);
</script></body></html>`;
}

function buildDiorama3d(script, words, duration, speechEnd, assets) {
  const hudTitle = (script.hookBanner || "100x Apply vs 20/80").slice(0, 26);
  const leftBadge = (script.leftBadge || "0 BALASAN").slice(0, 14).toUpperCase();
  const leftSub = (script.leftSub || "Cara acak").slice(0, 20);
  const rightBadge = (script.rightBadge || "2 INTERVIEW").slice(0, 14).toUpperCase();
  const rightSub = (script.rightSub || "Terarah 20/80").slice(0, 20);
  const pedLabels = (Array.isArray(script.pedLabels) && script.pedLabels.length >= 3
    ? script.pedLabels
    : (script.rows || []).map((r) => String(r.title || "").replace(/[&+]/g, " "))
  ).slice(0, 3).map((s) => String(s || "LANGKAH").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 12));
  while (pedLabels.length < 3) pedLabels.push(["CV ATS", "BUKTI", "ORDAL"][pedLabels.length]);
  const endQ = script.endQuestion || `Kamu masih di sisi <span style="color:#E07A5B">kiri</span><br/>atau udah pindah ke <span style="color:#6ED39A">kanan</span>?`;
  const chaosNotes = (script.chaosNotes || ["APPLY?", "GHOST", "0 REPLY", "STUCK", "SPAM"]).slice(0, 5);
  const boardItems = (script.rows || []).slice(0, 3).map((r) => (r.title || "Langkah").slice(0, 18));
  while (boardItems.length < 3) boardItems.push("Langkah rapi");

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#ECE5D8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Arial,sans-serif}
#gl{position:absolute;inset:0;width:1080px;height:1920px;display:block}
.brand{position:absolute;top:56px;left:58px;display:flex;align-items:center;gap:12px;z-index:20;background:rgba(20,20,19,.92);border:2px solid rgba(255,255,255,.16);border-radius:999px;padding:10px 24px 10px 12px;color:#F4F1EA;font-size:24px;font-weight:800}
.brand img{width:38px;height:38px;border-radius:10px}
#hud{position:absolute;top:138px;left:58px;right:58px;background:rgba(20,19,18,.92);border:2.5px solid rgba(255,255,255,.14);border-radius:26px;padding:24px 32px;color:#F4F1EA;z-index:20;display:flex;align-items:center;justify-content:space-between}
#hud-kicker{font-size:19px;font-weight:800;letter-spacing:.12em;color:#E07A5B;text-transform:uppercase}
#hud-title{font-size:34px;font-weight:900;margin-top:4px;letter-spacing:-.02em}
#hud-metric{font-size:44px;font-weight:900;color:#F5C542;text-align:right;line-height:1}
#hud-sub{font-size:18px;color:#C2BCB0;font-weight:600;text-align:right;margin-top:6px}
#bars{position:absolute;top:294px;left:58px;right:58px;display:flex;gap:18px;z-index:20}
.stat{flex:1;background:rgba(20,19,18,.88);border-radius:18px;padding:13px 20px;border:2px solid rgba(255,255,255,.12);color:#F4F1EA}
.stat-row{display:flex;justify-content:space-between;font-size:18px;font-weight:800;letter-spacing:.08em;margin-bottom:8px}
.bar-bg{height:14px;border-radius:999px;background:rgba(255,255,255,.18);overflow:hidden}
.bar-fill{height:100%;border-radius:999px;width:50%}
#cap-wrap{position:absolute;bottom:206px;left:54px;right:54px;display:flex;justify-content:center;z-index:25}
#cap{background:rgba(20,19,18,.88);border:2px solid rgba(245,197,66,.28);border-radius:26px;padding:20px 36px;text-align:center;font-size:44px;font-weight:900;line-height:1.24;color:#F4F1EA;max-width:950px}
.cw.act{color:#F5C542}
.disc{position:absolute;bottom:134px;left:0;right:0;text-align:center;font-size:20px;font-weight:700;color:rgba(20,20,19,.56);z-index:20}
</style></head><body>
<canvas id="gl" width="1080" height="1920"></canvas>
<div class="brand">${assets.avatar ? `<img src="${assets.avatar}" />` : ""}<span>@catatancompany</span></div>
<div id="hud"><div><div id="hud-kicker">SIMULASI 3D</div><div id="hud-title">${esc(hudTitle)}</div></div><div><div id="hud-metric">12 CV</div><div id="hud-sub">Ilustrasi strategi</div></div></div>
<div id="bars">
  <div class="stat"><div class="stat-row"><span>STAMINA</span><span id="val-stam">90%</span></div><div class="bar-bg"><div id="bar-stam" class="bar-fill" style="background:#D96B4B;width:90%"></div></div></div>
  <div class="stat"><div class="stat-row"><span>PELUANG</span><span id="val-odds">12%</span></div><div class="bar-bg"><div id="bar-odds" class="bar-fill" style="background:#6ED39A;width:12%"></div></div></div>
</div>
<div id="cap-wrap"><div id="cap"></div></div>
<div class="disc">Simulasi ilustrasi • Strategi Talent Up</div>
${endCardHtml(assets.avatar, endQ, 'Komen "AI" untuk link di DM')}
<script src="${assets.threeUrl}"></script>
<script>
const WORDS=${safeJson(words)};const D=${duration.toFixed(3)};const SE=${speechEnd.toFixed(3)};
const PEDS=${safeJson(pedLabels)};const CNOTES=${safeJson(chaosNotes)};const BITEMS=${safeJson(boardItems)};
const L_BADGE=${safeJson(leftBadge)};const L_SUB=${safeJson(leftSub)};
const R_BADGE=${safeJson(rightBadge)};const R_SUB=${safeJson(rightSub)};
const CHUNKS=buildChunks(WORDS);
${CAPTION_JS}
const srgb=h=>new THREE.Color(h).convertSRGBToLinear();
const renderer=new THREE.WebGLRenderer({canvas:document.getElementById("gl"),antialias:true,preserveDrawingBuffer:true});
renderer.setSize(1080,1920,false);renderer.setPixelRatio(1);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=0.98;
const scene=new THREE.Scene();scene.background=srgb("#ECE5D8");scene.fog=new THREE.Fog(srgb("#ECE5D8"),28,56);
const camera=new THREE.PerspectiveCamera(47,1080/1920,0.1,100);
scene.add(new THREE.HemisphereLight(srgb("#FFFDF7"),srgb("#6E5F4D"),0.56));
const key=new THREE.DirectionalLight(srgb("#FFF0D2"),1.05);key.position.set(10,16,12);key.castShadow=true;
key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-11;key.shadow.camera.right=11;key.shadow.camera.top=11;key.shadow.camera.bottom=-11;key.shadow.normalBias=0.04;scene.add(key);
const rim=new THREE.DirectionalLight(srgb("#D96B4B"),0.36);rim.position.set(-10,8,-9);scene.add(rim);
const lampL=new THREE.PointLight(srgb("#FFD982"),0.55,6,2);lampL.position.set(4.1,2.35,-0.5);scene.add(lampL);

function makeLabel(txt,bg,fg,sub){
  const c=document.createElement("canvas");c.width=512;c.height=188;const g=c.getContext("2d");
  g.fillStyle=bg;g.beginPath();g.roundRect(14,14,484,160,36);g.fill();g.lineWidth=10;g.strokeStyle="#141413";g.stroke();
  g.fillStyle=fg;const fsz=txt.length>10?42:txt.length>8?48:54;g.font="900 "+fsz+"px sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(txt,256,sub?74:96);
  if(sub){g.font="700 30px sans-serif";g.globalAlpha=0.88;g.fillText(sub,256,130);}
  const tex=new THREE.CanvasTexture(c);tex.encoding=THREE.sRGBEncoding;return tex;
}
function makeCoinTex(sym){
  const c=document.createElement("canvas");c.width=256;c.height=256;const g=c.getContext("2d");
  g.fillStyle="#F5C542";g.fillRect(0,0,256,256);g.strokeStyle="#C9961A";g.lineWidth=18;g.beginPath();g.arc(128,128,108,0,Math.PI*2);g.stroke();
  g.fillStyle="#8A5E06";g.font="900 120px sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(sym,128,136);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t;
}
function makeFace(mood){
  const c=document.createElement("canvas");c.width=256;c.height=192;const g=c.getContext("2d");g.clearRect(0,0,256,192);
  g.fillStyle="rgba(200,90,70,0.26)";g.beginPath();g.arc(62,118,22,0,Math.PI*2);g.fill();g.beginPath();g.arc(194,118,22,0,Math.PI*2);g.fill();
  g.fillStyle="#141413";g.beginPath();g.arc(88,92,12,0,Math.PI*2);g.fill();g.beginPath();g.arc(168,92,12,0,Math.PI*2);g.fill();
  g.strokeStyle="#141413";g.lineWidth=9;g.lineCap="round";
  if(mood==="stress"){g.beginPath();g.moveTo(62,58);g.lineTo(106,74);g.stroke();g.beginPath();g.moveTo(194,58);g.lineTo(150,74);g.stroke();g.beginPath();g.arc(128,152,26,Math.PI*1.15,Math.PI*1.85);g.stroke();g.fillStyle="#4DA1E3";g.beginPath();g.moveTo(214,38);g.quadraticCurveTo(234,72,214,82);g.quadraticCurveTo(194,72,214,38);g.fill();}
  else{g.beginPath();g.moveTo(68,68);g.lineTo(106,62);g.stroke();g.beginPath();g.moveTo(150,62);g.lineTo(188,68);g.stroke();g.beginPath();g.arc(128,126,26,Math.PI*0.15,Math.PI*0.85);g.stroke();}
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t;
}
function makeBoard(type){
  const c=document.createElement("canvas");c.width=512;c.height=320;const g=c.getContext("2d");
  if(type==="chaos"){
    g.fillStyle="#2E2623";g.fillRect(0,0,512,320);g.strokeStyle="#B84A2E";g.lineWidth=14;g.strokeRect(7,7,498,306);
    [[40,44,"#F5C542",-0.1],[190,38,"#E07A5B",0.08],[338,52,"#F4F1EA",-0.06],[75,165,"#E07A5B",0.12],[250,170,"#F5C542",-0.08]].forEach(([x,y,col,rot],i)=>{
      g.save();g.translate(x+66,y+48);g.rotate(rot);g.fillStyle=col;g.fillRect(-66,-48,132,96);g.fillStyle="#141413";g.font="900 22px sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText((CNOTES[i]||"STUCK").slice(0,9),0,0);g.restore();
    });
  }else{
    g.fillStyle="#F4F1EA";g.fillRect(0,0,512,320);g.strokeStyle="#1B7A46";g.lineWidth=14;g.strokeRect(7,7,498,306);
    g.fillStyle="#1B7A46";g.font="900 36px sans-serif";g.fillText("SOLUSI 20/80",40,66);
    BITEMS.forEach((it,i)=>{const y=132+i*66;g.fillStyle="#1B7A46";g.beginPath();g.arc(64,y-8,16,0,Math.PI*2);g.fill();g.fillStyle="#fff";g.font="900 22px sans-serif";g.textAlign="center";g.fillText("✓",64,y);g.textAlign="left";g.fillStyle="#141413";g.font="800 30px sans-serif";g.fillText(it,100,y);});
  }
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t;
}

const gnd=new THREE.Mesh(new THREE.PlaneGeometry(90,90),new THREE.MeshStandardMaterial({color:srgb("#E2DACB"),roughness:0.96}));gnd.rotation.x=-Math.PI/2;gnd.receiveShadow=true;scene.add(gnd);
function plat(topH,sideH,x){
  const b=new THREE.Mesh(new THREE.BoxGeometry(4.7,0.24,5.4),new THREE.MeshStandardMaterial({color:srgb(sideH),roughness:0.72}));b.position.set(x,0.12,0);b.castShadow=b.receiveShadow=true;scene.add(b);
  const t=new THREE.Mesh(new THREE.BoxGeometry(4.64,0.36,5.34),new THREE.MeshStandardMaterial({color:srgb(topH),roughness:0.86}));t.position.set(x,0.42,0);t.castShadow=t.receiveShadow=true;scene.add(t);
}
plat("#DFC5B4","#6D3A2A",-2.55);plat("#C3DCCB","#164A2E",2.55);
const div=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.72,5.5),new THREE.MeshStandardMaterial({color:srgb("#141413"),roughness:0.55}));div.position.set(0,0.36,0);div.castShadow=true;scene.add(div);
function wall(x,y,z,w,h,d,hex){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:srgb(hex),roughness:0.9}));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;scene.add(m);}
wall(-2.55,2.05,-2.52,4.7,2.9,0.28,"#EAD7CB");wall(2.55,2.05,-2.52,4.7,2.9,0.28,"#D9E9DF");
wall(-2.55,3.53,-2.52,4.76,0.14,0.34,"#B84A2E");wall(2.55,3.53,-2.52,4.76,0.14,0.34,"#1B7A46");
const cb=new THREE.Mesh(new THREE.BoxGeometry(2.55,1.6,0.08),new THREE.MeshStandardMaterial({map:makeBoard("chaos")}));cb.position.set(-2.55,2.28,-2.34);scene.add(cb);
const tb=new THREE.Mesh(new THREE.BoxGeometry(2.55,1.6,0.08),new THREE.MeshStandardMaterial({map:makeBoard("tidy")}));tb.position.set(2.55,2.28,-2.34);scene.add(tb);

function peg(sh,sk,mood,ac){
  const g=new THREE.Group();
  const f=new THREE.Mesh(new THREE.CylinderGeometry(0.45,0.48,0.12,24),new THREE.MeshStandardMaterial({color:srgb("#1B1A18")}));f.position.y=0.06;f.castShadow=true;g.add(f);
  const b=new THREE.Mesh(new THREE.CylinderGeometry(0.32,0.44,0.96,24),new THREE.MeshStandardMaterial({color:srgb(sh),roughness:0.62}));b.position.y=0.56;b.castShadow=true;g.add(b);
  const col=new THREE.Mesh(new THREE.TorusGeometry(0.27,0.05,10,20),new THREE.MeshStandardMaterial({color:srgb(ac)}));col.rotation.x=Math.PI/2;col.position.y=1.04;g.add(col);
  const am=new THREE.MeshStandardMaterial({color:srgb(sh),roughness:0.62});
  const aL=new THREE.Mesh(new THREE.CapsuleGeometry(0.09,0.28,6,10),am);aL.position.set(-0.44,0.68,0.06);aL.rotation.z=mood==="stress"?0.6:0.25;aL.castShadow=true;g.add(aL);
  const aR=new THREE.Mesh(new THREE.CapsuleGeometry(0.09,0.28,6,10),am);aR.position.set(0.44,0.68,0.06);aR.rotation.z=mood==="stress"?-0.6:-0.25;aR.castShadow=true;g.add(aR);
  const hd=new THREE.Mesh(new THREE.SphereGeometry(0.38,24,18),new THREE.MeshStandardMaterial({color:srgb(sk),roughness:0.52}));hd.position.y=1.42;hd.castShadow=true;g.add(hd);
  const fp=new THREE.Mesh(new THREE.PlaneGeometry(0.5,0.38),new THREE.MeshBasicMaterial({map:makeFace(mood),transparent:true,depthWrite:false}));fp.position.set(0,1.38,0.382);g.add(fp);
  const hr=new THREE.Mesh(new THREE.SphereGeometry(0.395,20,14,0,Math.PI*2,0,Math.PI*0.55),new THREE.MeshStandardMaterial({color:srgb("#1D1B18")}));hr.position.set(0,1.46,-0.02);hr.rotation.x=-0.18;hr.castShadow=true;g.add(hr);
  return {group:g,armL:aL,armR:aR};
}
function desk(x,z,ry,scr,lamp,mug){
  const g=new THREE.Group();g.position.set(x,0.60,z);g.rotation.y=ry;
  const top=new THREE.Mesh(new THREE.BoxGeometry(1.72,0.13,0.92),new THREE.MeshStandardMaterial({color:srgb("#8C5E36"),roughness:0.72}));top.position.y=0.70;top.castShadow=top.receiveShadow=true;g.add(top);
  const lm=new THREE.MeshStandardMaterial({color:srgb("#232220")});
  [[-0.74,-0.35],[0.74,-0.35],[-0.74,0.35],[0.74,0.35]].forEach(([lx,lz])=>{const l=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.70,0.11),lm);l.position.set(lx,0.35,lz);l.castShadow=true;g.add(l);});
  const lb=new THREE.Mesh(new THREE.BoxGeometry(0.74,0.05,0.50),new THREE.MeshStandardMaterial({color:srgb("#2B2B2E"),metalness:0.35}));lb.position.set(-0.15,0.79,0.06);g.add(lb);
  const sc=new THREE.Mesh(new THREE.BoxGeometry(0.74,0.48,0.04),new THREE.MeshStandardMaterial({color:srgb(scr),emissive:srgb(scr),emissiveIntensity:0.42}));sc.position.set(-0.15,1.03,-0.18);sc.rotation.x=-0.16;g.add(sc);
  if(lamp){const st=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.05,0.58,10),lm);st.position.set(0.56,1.04,-0.16);g.add(st);const sh=new THREE.Mesh(new THREE.ConeGeometry(0.24,0.24,14),new THREE.MeshStandardMaterial({color:srgb("#F5C542"),emissive:srgb("#F5C542"),emissiveIntensity:0.25}));sh.position.set(0.52,1.38,-0.14);sh.rotation.z=0.25;g.add(sh);}
  if(mug){const mg=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.08,0.19,12),new THREE.MeshStandardMaterial({color:srgb("#B84A2E")}));mg.position.set(0.52,0.85,0.12);mg.rotation.z=1.48;g.add(mg);}
  scene.add(g);
}
desk(-3.35,-0.55,0.48,"#B84A2E",false,true);desk(3.35,-0.55,-0.48,"#1B7A46",true,false);
const lChar=peg("#B84A2E","#E8BA92","stress","#F4F1EA");lChar.group.position.set(-1.72,0.60,-0.78);lChar.group.rotation.y=-0.15;scene.add(lChar.group);
const rChar=peg("#1B7A46","#F0C59D","calm","#F5C542");rChar.group.position.set(1.72,0.60,-0.92);rChar.group.rotation.y=0.15;scene.add(rChar.group);

const envs=[];
for(let i=0;i<21;i++){
  const e=new THREE.Group();
  const bs=new THREE.Mesh(new THREE.BoxGeometry(0.68,0.07,0.48),new THREE.MeshStandardMaterial({color:srgb("#F4F1EA")}));bs.castShadow=true;
  const bd=new THREE.Mesh(new THREE.BoxGeometry(0.70,0.08,0.14),new THREE.MeshStandardMaterial({color:srgb("#B84A2E")}));e.add(bs,bd);
  const col=i%3,row=Math.floor(i/3);const tx=-4.05+col*1.15,tz=1.62-(row%2)*0.18,ty=0.64+row*0.10;
  e.position.set(tx,ty,tz);e.rotation.y=((i*29)%100-50)*0.015;scene.add(e);
  envs.push({mesh:e,ty,frac:i<3?-1:0.10+((i-3)/18)*0.32});
}

const peds=[{x:1.25,h:0.9,c:"#1B7A46",r:"#6ED39A",l:PEDS[0],s:"✓",f:0.48},{x:2.55,h:1.42,c:"#D99F14",r:"#F5C542",l:PEDS[1],s:"★",f:0.55},{x:3.85,h:1.92,c:"#2B2926",r:"#F5C542",l:PEDS[2],s:"⚡",f:0.62}].map(p=>{
  const g=new THREE.Group();
  const b=new THREE.Mesh(new THREE.CylinderGeometry(0.45,0.5,p.h,24),new THREE.MeshStandardMaterial({color:srgb(p.c),roughness:0.36,metalness:0.24}));b.castShadow=true;g.add(b);
  const cp=new THREE.Mesh(new THREE.CylinderGeometry(0.49,0.49,0.08,24),new THREE.MeshStandardMaterial({color:srgb(p.r)}));cp.position.y=p.h/2-0.02;g.add(cp);
  g.position.set(p.x,0.60,1.38);scene.add(g);
  const ct=makeCoinTex(p.s),cg=new THREE.Group();
  const cb=new THREE.Mesh(new THREE.CylinderGeometry(0.30,0.30,0.09,24),new THREE.MeshStandardMaterial({color:srgb("#D49B1A"),metalness:0.65,roughness:0.28}));cb.rotation.x=Math.PI/2;cg.add(cb);
  const fm=new THREE.MeshBasicMaterial({map:ct});
  const ff=new THREE.Mesh(new THREE.CircleGeometry(0.285,24),fm);ff.position.z=0.048;cg.add(ff);
  const bf=new THREE.Mesh(new THREE.CircleGeometry(0.285,24),fm);bf.position.z=-0.048;bf.rotation.y=Math.PI;cg.add(bf);
  cg.position.set(p.x,0.6+p.h+0.44,1.38);scene.add(cg);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:makeLabel(p.l,"#F4F1EA","#141413",""),depthTest:false}));sp.scale.set(1.22,0.45,1);sp.position.set(p.x,0.6+p.h+1,1.38);scene.add(sp);
  return {...p,grp:g,coin:cg,spr:sp};
});

const bL=new THREE.Sprite(new THREE.SpriteMaterial({map:makeLabel(L_BADGE,"#B84A2E","#FFFFFF",L_SUB),depthTest:false}));bL.scale.set(2.35,0.86,1);bL.position.set(-2.55,4.18,-1.6);scene.add(bL);
const bR=new THREE.Sprite(new THREE.SpriteMaterial({map:makeLabel(R_BADGE,"#1B7A46","#FFFFFF",R_SUB),depthTest:false}));bR.scale.set(2.45,0.9,1);bR.position.set(2.55,4.18,-1.6);scene.add(bR);

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const eio=t=>{t=clamp(t,0,1);return t<0.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;};
const $=id=>document.getElementById(id);

window.__setTime=function(t){
  const p=clamp(t/SE,0,1);
  let camPos=[-0.9,6.4,21.8],look=[0,2.1,0];
  if(p<0.22){const k=eio(p/0.22);camPos=[-0.9+k*1.8,6.4-k*0.2,21.8-k*1.0];look=[0,2.1,0];}
  else if(p<0.50){const k=eo((p-0.22)/0.10);camPos=[0.9-k*3.7,6.2-k*0.9,20.8-k*7.2];look=[-2.55*k,2.1-k*0.15,0.3*k];}
  else if(p<0.80){const k=eio((p-0.50)/0.12);camPos=[-2.8+k*5.8,5.3-k*0.1,13.6+k*0.4];look=[-2.55+k*5.1,1.95+k*0.20,0.25];}
  else{const k=eio((p-0.80)/0.18);camPos=[3.0-k*3.0,5.2+k*1.6,14.0+k*7.8];look=[2.55*(1-k),2.12,0.25*(1-k)];}
  camera.position.set(camPos[0],camPos[1],camPos[2]);camera.lookAt(look[0],look[1],look[2]);
  envs.forEach(cv=>{if(cv.frac<0){cv.mesh.visible=true;cv.mesh.position.y=cv.ty;}else{const k=eo((p-cv.frac)/0.04);cv.mesh.visible=p>=cv.frac-0.01;cv.mesh.position.y=cv.ty+(1-k)*2.8;}});
  const st=p>0.18&&p<0.54;
  lChar.group.position.y=0.60+(st?Math.abs(Math.sin(t*8.5))*0.14:Math.sin(t*2.4)*0.03);
  lChar.group.rotation.z=st?Math.sin(t*15)*0.07:0;
  lChar.armL.rotation.z=st?0.65+Math.sin(t*14)*0.25:0.35;
  lChar.armR.rotation.z=st?-0.65-Math.sin(t*14)*0.25:-0.35;
  rChar.group.position.y=0.60+Math.sin(t*2.6)*0.035;
  peds.forEach(pd=>{const k=eo((p-pd.f)/0.07);pd.grp.visible=k>0.03;const sy=Math.max(0.03,k);pd.grp.scale.y=sy;pd.grp.position.y=0.6+(pd.h*sy)/2;pd.coin.visible=k>0.48;pd.coin.rotation.y=Math.sin(t*2.4+pd.x)*0.36;pd.coin.position.y=0.6+pd.h*sy+0.46+Math.sin(t*3+pd.x)*0.06;pd.spr.visible=k>0.62;pd.spr.position.y=0.6+pd.h*sy+1.04;});
  bL.position.y=4.18+Math.sin(t*2.2)*0.07;bR.position.y=4.18+Math.sin(t*2.2+1.4)*0.07;
  if(p<0.48){
    $("hud-kicker").textContent="MODE: "+L_BADGE;
    $("hud-metric").textContent=Math.min(100,Math.round(12+eo(p/0.40)*88))+" CV";
    const s=Math.round(90-eo(p/0.40)*72),o=Math.round(12-eo(p/0.40)*9);
    $("bar-stam").style.width=s+"%";$("val-stam").textContent=s+"%";$("bar-odds").style.width=o+"%";$("val-odds").textContent=o+"%";
  }else{
    $("hud-kicker").textContent="MODE: "+R_BADGE;
    $("hud-metric").textContent=R_BADGE.split(" ")[0]+"+";
    const s=Math.round(18+eo((p-0.48)/0.3)*68),o=Math.round(10+eo((p-0.48)/0.34)*78);
    $("bar-stam").style.width=s+"%";$("val-stam").textContent=s+"%";$("bar-odds").style.width=o+"%";$("val-odds").textContent=o+"%";
  }
  renderCaption($("cap"),CHUNKS,t,SE);
  $("end-card").style.opacity=String(t>=SE?eo((t-SE)/0.45):0);
  renderer.render(scene,camera);
};
window.__setTime(0);
</script></body></html>`;
}

export function buildEngineHtml(engine, script, words, duration, speechEnd, assets) {
  switch (engine) {
    case "diorama_3d":
      return buildDiorama3d(script, words, duration, speechEnd, assets);
    case "dual_card_psych":
      return buildDualCardPsych(script, words, duration, speechEnd, assets);
    case "office_padlock":
      return buildOfficePadlock(script, words, duration, speechEnd, assets);
    case "dark_spotlight":
      return buildDarkSpotlight(script, words, duration, speechEnd, assets);
    case "editorial_cutaway":
    default:
      return buildEditorialCutaway(script, words, duration, speechEnd, assets);
  }
}

export const ALL_ENGINES = [
  "diorama_3d",
  "dual_card_psych",
  "office_padlock",
  "dark_spotlight",
  "editorial_cutaway",
];
