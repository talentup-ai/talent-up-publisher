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
/* 6. CHAT THREAD (WA / Email / Slack Proof Insert — sadarin.id / lewatmalam.id style) */
.chat-win{width:900px;border-radius:30px;border:3px solid rgba(30,30,30,.18);background:rgba(255,255,255,.55);padding:38px 34px;display:flex;flex-direction:column;gap:22px;box-shadow:0 22px 50px rgba(0,0,0,.18)}
.t-slate .chat-win,.t-espresso .chat-win{background:rgba(15,20,24,.58);border-color:rgba(245,239,226,.16)}
.chat-hdr{font-size:23px;font-weight:800;letter-spacing:.03em;opacity:.7;padding-bottom:14px;border-bottom:2px solid rgba(128,128,128,.22);display:flex;justify-content:space-between}
.cb-row{display:flex;flex-direction:column;max-width:82%;opacity:0}
.cb-row.l{align-self:flex-start;align-items:flex-start}
.cb-row.r{align-self:flex-end;align-items:flex-end}
.cb-who{font-size:20px;font-weight:800;margin-bottom:6px;opacity:.78}
.cb-bub{padding:20px 26px;border-radius:22px;font-size:30px;font-weight:700;line-height:1.3;box-shadow:0 8px 20px rgba(0,0,0,.12)}
.cb-row.l .cb-bub{background:#FFFFFF;color:#1E1E1E;border-bottom-left-radius:6px}
.t-slate .cb-row.l .cb-bub,.t-espresso .cb-row.l .cb-bub{background:#2A343B;color:#F5EFE2}
.cb-row.r .cb-bub{background:#267355;color:#FFFFFF;border-bottom-right-radius:6px}
.cb-row.r.warn .cb-bub{background:#C96442;color:#FFFFFF}
.cb-time{font-size:18px;opacity:.55;margin-top:6px}
/* 7. SPLIT COMPARE (Dual-Card Contrast: Budi vs Sari — sadarin.id / Nara vs Dimas style) */
.sp-wrap{width:940px;display:flex;align-items:stretch;gap:22px;position:relative}
.sp-card{flex:1;border-radius:28px;padding:38px 28px;border:3.5px solid #1E1E1E;background:rgba(255,255,255,.72);color:#1E1E1E;display:flex;flex-direction:column;gap:20px;box-shadow:0 20px 44px rgba(0,0,0,.16);opacity:0}
.t-slate .sp-card,.t-espresso .sp-card{background:rgba(24,30,34,.72);color:#F5EFE2;border-color:rgba(245,239,226,.2)}
.sp-card.good{border-color:#267355}
.sp-card.bad{border-color:#C96442}
.sp-name{font-size:40px;font-weight:900;letter-spacing:-.02em}
.sp-tag{align-self:flex-start;font-size:20px;font-weight:900;padding:7px 16px;border-radius:999px;background:#C96442;color:#FFF}
.sp-card.good .sp-tag{background:#267355}
.sp-list{display:flex;flex-direction:column;gap:14px;font-size:26px;font-weight:700;line-height:1.3}
.sp-item{padding-left:20px;border-left:5px solid currentColor;opacity:.92}
.sp-card.good .sp-item{border-left-color:#267355}.t-slate .sp-card.good .sp-item,.t-espresso .sp-card.good .sp-item,.t-flashback .sp-card.good .sp-item{border-left-color:#6ECF8E}
.sp-card.bad .sp-item{border-left-color:#D97757}
.sp-res{margin-top:auto;padding-top:18px;border-top:2px solid rgba(128,128,128,.24);font-size:28px;font-weight:900}
.sp-card.good .sp-res{color:#267355}.t-slate .sp-card.good .sp-res,.t-espresso .sp-card.good .sp-res{color:#6ECF8E}
.sp-card.bad .sp-res{color:#C96442}
.sp-vs{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:68px;height:68px;border-radius:50%;background:#1E1E1E;color:#F5C542;border:4px solid #F5EFE2;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:900;z-index:5;box-shadow:0 10px 24px rgba(0,0,0,.35)}
/* 8. STORY BEAT (In-Medias-Res / Desaturated Blue Flashback — yiqizx9ixcxf style) */
.t-flashback{background:radial-gradient(circle at 50% 38%,#34465C 0%,#1F2C3D 68%,#131B26 100%);color:#E9F1FA}
.sb-card{width:900px;border-radius:30px;padding:56px 50px;border:3px solid rgba(245,239,226,.22);background:rgba(16,20,24,.38);box-shadow:0 24px 56px rgba(0,0,0,.28);text-align:left;opacity:0}
.t-light .sb-card{background:rgba(255,255,255,.58);border-color:rgba(30,30,30,.16);color:#1E1E1E}
.sb-stamp{display:inline-block;font-family:"Courier New",Consolas,monospace;font-size:22px;font-weight:800;letter-spacing:.08em;padding:8px 18px;border-radius:8px;background:#D97757;color:#FFF;margin-bottom:28px}
.t-flashback .sb-stamp{background:#6C9ED4;color:#0F1824}
.sb-quote{font-family:Georgia,"Times New Roman",serif;font-size:50px;font-weight:700;line-height:1.28;letter-spacing:-.01em}
.sb-speaker{margin-top:26px;font-size:25px;font-weight:800;opacity:.78}
/* OPTIONAL CARTOON EXPLAINER STICKER (Explainer mode ONLY — Opsi A) */
#sticker-wrap{position:absolute;bottom:284px;right:108px;width:264px;z-index:55;pointer-events:none;opacity:0;transform-origin:50% 90%;display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 16px 26px rgba(0,0,0,.32))}
#sticker-img{width:258px;height:258px;object-fit:contain}
#sticker-role{margin-top:-12px;background:#1A1C1E;color:#F5EFE2;border:2.5px solid #D4A359;border-radius:999px;padding:7px 20px;font-size:20px;font-weight:900;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;display:flex;align-items:center;gap:8px;box-shadow:0 8px 18px rgba(0,0,0,.35)}
#sticker-role .rdot{width:9px;height:9px;border-radius:50%;background:#6ECF8E}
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
  const theme = sc.theme === "flashback" ? "t-flashback" : sc.theme === "slate" ? "t-slate" : sc.theme === "espresso" ? "t-espresso" : "t-light";
  if (sc.type === "chat_thread") {
    const msgs = (sc.messages || []).slice(0, 4);
    return `<section id="sc-${idx}" class="scene ${theme}">
      <div class="eyebrow">${esc(sc.eyebrow || "Isi Pesan Asli")}</div>
      <div class="chat-win">
        <div class="chat-hdr"><span>${esc(sc.channel || "Grup Kantor")}</span><span>${esc(sc.meta || "Ilustrasi")}</span></div>
        ${msgs.map((m, k) => `<div id="sc-${idx}-cm-${k}" class="cb-row ${m.side === "right" ? "r" : "l"} ${m.tone === "warn" ? "warn" : ""}">
          ${m.sender ? `<div class="cb-who">${esc(m.sender)}</div>` : ""}
          <div class="cb-bub">${esc(m.text || "")}</div>
          ${m.time ? `<div class="cb-time">${esc(m.time)}</div>` : ""}
        </div>`).join("")}
      </div>
      ${sc.note ? `<div class="scene-note">${esc(sc.note)}</div>` : ""}
    </section>`;
  }
  if (sc.type === "split_compare") {
    const L = sc.left || {}; const R = sc.right || {};
    const side = (d, idSfx) => `<div id="sc-${idx}-sp-${idSfx}" class="sp-card ${d.tone === "good" ? "good" : "bad"}">
      <div class="sp-tag">${esc(d.tag || (d.tone === "good" ? "HASIL A" : "HASIL B"))}</div>
      <div class="sp-name">${esc(d.name || "Kandidat")}</div>
      <div class="sp-list">${(d.points || []).slice(0, 3).map((pt) => `<div class="sp-item">${esc(pt)}</div>`).join("")}</div>
      ${d.result ? `<div class="sp-res">${esc(d.result)}</div>` : ""}
    </div>`;
    return `<section id="sc-${idx}" class="scene ${theme}">
      <div class="eyebrow">${esc(sc.eyebrow || "2 Orang, Kondisi Awal Sama")}</div>
      <div class="sp-wrap">${side(L, "l")}<div class="sp-vs">VS</div>${side(R, "r")}</div>
      ${sc.note ? `<div class="scene-note">${esc(sc.note)}</div>` : ""}
    </section>`;
  }
  if (sc.type === "story_beat") {
    return `<section id="sc-${idx}" class="scene ${theme}">
      <div class="eyebrow">${esc(sc.eyebrow || "Di Balik Layar")}</div>
      <div id="sc-${idx}-sb" class="sb-card">
        <div class="sb-stamp">${esc(sc.stamp || "ADEGAN")}</div>
        <div class="sb-quote">&ldquo;${esc(sc.quote || sc.headline || "")}&rdquo;</div>
        ${sc.speaker ? `<div class="sb-speaker">${esc(sc.speaker)}</div>` : ""}
      </div>
      ${sc.note ? `<div class="scene-note">${esc(sc.note)}</div>` : ""}
    </section>`;
  }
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
<div id="sticker-wrap"><img id="sticker-img" alt="" /><div id="sticker-role"><span class="rdot"></span><span id="sticker-role-txt">${esc(script.stickerRole || "HR Global")}</span></div></div>
<div id="cap-wrap"><div id="cap"></div></div>
<div class="disc" id="hud-disc">${esc(script.disclaimer || "Catatan Company • Data nyata & ilustrasi edukasi")}</div>
${buildEndCardHtml(assets.avatar, endQ, monetizeMode)}
</div>
<script>
const WORDS=${safeJson(words)};const D=${duration.toFixed(3)};const SE=${speechEnd.toFixed(3)};
const SCENES=${safeJson(scenes)};
const STICKERS=${safeJson(assets.stickers || null)};
const SHOW_STICKER=${JSON.stringify(Boolean(script.showSticker && assets.stickers && Object.keys(assets.stickers).length))};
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
    }else if(sc.type==="chat_thread"){
      const msgs=sc.messages||[];
      msgs.forEach((_,k)=>{const cm=$("sc-"+i+"-cm-"+k);if(cm){const km=eo((p-k*0.20)/0.10);cm.style.opacity=String(km);cm.style.transform="translateY("+((1-km)*22)+"px) scale("+(0.95+0.05*km)+")";}});
    }else if(sc.type==="split_compare"){
      const l=$("sc-"+i+"-sp-l"),r=$("sc-"+i+"-sp-r");
      if(l){const kl=eo(p/0.14);l.style.opacity=String(kl);l.style.transform="translateX("+((1-kl)*-34)+"px)";}
      if(r){const kr=eo((p-0.22)/0.14);r.style.opacity=String(kr);r.style.transform="translateX("+((1-kr)*34)+"px)";}
    }else if(sc.type==="story_beat"){
      const sb=$("sc-"+i+"-sb");if(sb){const ks=eo(p/0.16);sb.style.opacity=String(ks);sb.style.transform="translateY("+((1-ks)*26)+"px) scale("+(0.97+0.03*ks)+")";}
    }else{
      const cc=$("sc-"+i+"-cc");if(cc){const kc=eo(p/0.18);cc.style.transform="translateY("+((1-kc)*28)+"px) scale("+(0.95+0.05*kc)+")";}
    }
  });
  const actIdx=Math.min(n-1,Math.max(0,Math.floor(t/span)));
  const actSc=SCENES[actIdx]||{};
  const actTheme=actSc.theme||"light";
  const disc=$("hud-disc");if(disc)disc.className="disc"+(actTheme==="light"?" on-light":"");
  const endOp=t>=SE?eo((t-SE)/0.35):0;
  const hudOp=String(1-endOp);
  ["hud-prog","hud-brand","hud-src","hud-disc"].forEach(id=>{const el=$(id);if(el)el.style.opacity=hudOp;});
  // Optional animated cartoon meme-sticker narrator + dynamic credential pill (Opsi A: explainer mode only!)
  const sw=$("sticker-wrap"),si=$("sticker-img"),sr=$("sticker-role-txt");
  if(sw&&si){
    if(SHOW_STICKER&&STICKERS&&t<SE){
      const fallbackPose=actIdx===0?"explain":actSc.type==="window_typewriter"?"skeptic":actSc.type==="node_diagram"?"shock":"smirk";
      const pose=actSc.stickerPose||fallbackPose;
      const src=STICKERS[pose]||STICKERS.explain||Object.values(STICKERS)[0];
      if(src&&si.getAttribute("src")!==src)si.setAttribute("src",src);
      if(sr&&actSc.stickerRole)sr.textContent=actSc.stickerRole;
      const localT=t-actIdx*span;
      const pop=eo(localT/0.22);
      const speaking=WORDS.some(w=>t>=w.start&&t<=w.end);
      const bobY=speaking?Math.sin(t*13)*6:Math.sin(t*3)*2.5;
      const tilt=speaking?Math.sin(t*6.5)*2.8:Math.sin(t*2)*1.0;
      const sx=0.88+0.12*pop+(speaking?Math.sin(t*13)*0.015:0);
      const sy=0.88+0.12*pop-(speaking?Math.sin(t*13)*0.015:0);
      sw.style.opacity=String(clamp(pop*(1-endOp),0,1));
      sw.style.transform="translateY("+bobY.toFixed(1)+"px) rotate("+tilt.toFixed(2)+"deg) scale("+sx.toFixed(3)+","+sy.toFixed(3)+")";
    }else{
      sw.style.opacity="0";
    }
  }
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
