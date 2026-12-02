/* 商桥 DealBridge 主程序
 * 人机分工（对应报告第三部分）：
 *   AI：转写、理解辅助（意译/潜台词/俚语卡/语气/追问建议）、口述整理与改写、回译、复盘草稿；
 *   规则：数字一致性核对（不依赖模型）、承诺清单门槛；
 *   卖家：决定回复什么、修改英文、逐条确认承诺，只有卖家点击“确认发送”才算发出；词库与画像的更新也需卖家确认。
 */
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => Math.random().toString(36).slice(2, 9);
  const now = () => new Date().toISOString();
  const KEY = "db_session", ARCH = "db_archive";

  function fresh(demo) {
    return {
      id: "D" + Date.now().toString(36), createdAt: now(), participant: "",
      profile: demo ? Object.assign({}, DB.DEMO_PROFILE) : { name: "", business: "", style: "", notes: "" },
      me: demo ? Object.assign({}, DB.DEMO_ME) : { level: "", product: "", pref: "" },
      biz: demo ? Object.assign({}, DB.DEMO_BIZ) : { products: "", pricing: "", floor: "", minLead: "", moq: "", terms: "", policies: "" },
      glossary: [], messages: [], draft: null, review: null, audit: [], focus: null
    };
  }
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { s = null; }
  if (!s) s = fresh(true);
  if (!s.biz) s.biz = Object.assign({}, DB.DEMO_BIZ);
  let atab = "understand", busy = {}, showLiteral = false;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
  const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2400); };
  const msg = id => s.messages.find(m => m.id === id);
  const isBase = () => s.condition === "baseline";
  /* 研究方案（research/study/protocol.md）中的平衡题组 */
  const SETS = { 1: { buyer: ["BM-001", "BM-003", "BM-025", "BM-040", "BM-047", "BM-052"], seller: ["SU-001", "SU-005", "SU-011", "SU-017"] },
                 2: { buyer: ["BM-002", "BM-015", "BM-030", "BM-042", "BM-049", "BM-055"], seller: ["SU-008", "SU-010", "SU-013", "SU-018"] } };
  const lastThem = () => [...s.messages].reverse().find(m => m.from === "them");

  /* ---------------- 日志 ---------------- */
  function logAI(task, r, extra) {
    const a = Object.assign({ id: uid(), t: now(), task, source: r?.source, latencyMs: r?.latencyMs, original: r ? JSON.stringify(r.data) : null, action: null }, extra || {});
    s.audit.push(a); return a;
  }
  function editRatio(a, b) {
    a = String(a || ""); b = String(b || "");
    if (a === b) return 0; if (!a.length || !b.length) return 1;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
    return +(prev[b.length] / Math.max(a.length, b.length)).toFixed(3);
  }

  /* ---------------- 左栏：画像 / 词库 / 示例 ---------------- */
  function renderSide() {
    const p = s.profile, me = s.me;
    $("#side").innerHTML = `
      <div class="card"><h4>👤 对方</h4>
        <label>称呼</label><input data-p="name" value="${esc(p.name)}">
        <label>业务</label><input data-p="business" value="${esc(p.business)}">
        <label>沟通风格 <span class="muted">（复盘后可自动更新）</span></label><textarea data-p="style" rows="2">${esc(p.style)}</textarea>
        <label>备注</label><input data-p="notes" value="${esc(p.notes)}">
      </div>
      <div class="card"><h4>🧑‍💼 我</h4>
        <label>英语水平</label><input data-m="level" value="${esc(me.level)}">
        <label>主营品类</label><input data-m="product" value="${esc(me.product)}">
        <label>沟通偏好</label><input data-m="pref" value="${esc(me.pref)}">
      </div>
      <div class="card"><h4>📦 我的业务资料 <span class="muted">AI 的事实依据</span></h4>
        <label>产品与规格</label><textarea data-b="products" rows="2">${esc(s.biz.products)}</textarea>
        <label>报价 / 阶梯价</label><textarea data-b="pricing" rows="2">${esc(s.biz.pricing)}</textarea>
        <div class="grid2"><div><label>价格底线（美元/件）</label><input data-b="floor" type="number" step="0.01" value="${esc(s.biz.floor)}"></div><div><label>最短交期（天）</label><input data-b="minLead" type="number" value="${esc(s.biz.minLead)}"></div></div>
        <label>MOQ</label><input data-b="moq" value="${esc(s.biz.moq)}">
        <label>付款与贸易条款</label><input data-b="terms" value="${esc(s.biz.terms)}">
        <label>售后与其他政策</label><textarea data-b="policies" rows="2">${esc(s.biz.policies)}</textarea>
      </div>
      <div class="card"><h4>📒 我的俚语词库 <span class="pill">${s.glossary.length}</span></h4>
        <div class="gloss">${s.glossary.length ? s.glossary.slice().reverse().map((g, i) => `<div class="g"><b>${esc(g.term)}</b> ${esc(g.meaning)}<button class="x" data-act="delGloss" data-term="${esc(g.term)}">✕</button></div>`).join("") : `<div class="muted">在俚语卡片上点“＋词库”，AI 以后会参考你学过的说法。</div>`}</div>
      </div>
      <div class="card"><h4>🧪 研究模式</h4>
        <label>参与者编号（匿名）</label><input data-s="participant" value="${esc(s.participant)}" placeholder="如 P01">
        <label>实验条件</label><select data-cond="1"><option value="dealbridge" ${!isBase() ? "selected" : ""}>B：DealBridge 完整功能</option><option value="baseline" ${isBase() ? "selected" : ""}>A：基线（只有直译）</option></select>
        ${window.DEALBRIDGE_EVAL ? `<label>载入题组（research/eval）</label><div class="row"><button class="small" data-act="loadSet" data-set="1">题组 1</button><button class="small" data-act="loadSet" data-set="2">题组 2</button></div>` : ""}
        <div class="muted">日志只记录编号，不记录真实姓名与公司。</div>
      </div>`;
  }
  document.addEventListener("input", e => {
    const d = e.target.dataset;
    if (d.p) { s.profile[d.p] = e.target.value; save(); }
    if (d.m) { s.me[d.m] = e.target.value; save(); }
    if (d.s) { s[d.s] = e.target.value; save(); }
    if (d.b) { s.biz[d.b] = e.target.value; save(); }
    if (d.cond) { s.condition = e.target.value; s.audit.push({ id: uid(), t: now(), task: "condition", value: s.condition }); save(); render(); toast(isBase() ? "已切换到基线条件：只提供直译" : "已切换到 DealBridge 完整功能"); }
    if (e.target.id === "draftEn" && s.draft) { s.draft.final = e.target.value; s.draft.numcheck = DB.Num.compare(s.draft.spoken, s.draft.final); save(); renderNumcheck(); renderSendState();
      const bt = $("#backtr"); if (bt && s.draft.final !== s.draft.backFor) { document.querySelectorAll(".checks, .issues").forEach(x => x.remove()); bt.innerHTML = '<span class="muted">你修改了英文，上面的回译已过期。点“重新回译并审校”核对新版本。</span>'; } }
  });

  /* ---------------- 中间：对话 ---------------- */
  function renderThread() {
    $("#chatHead").innerHTML = `<div class="avatar">${esc((s.profile.name || "?")[0])}</div><div><b>${esc(s.profile.name || "对方")}</b><div class="muted">${esc(s.profile.business || "")}</div></div>`;
    const th = $("#thread");
    if (!s.messages.length) {
      th.innerHTML = `<div class="empty"><div class="big">🌉</div><p>还没有消息。</p><p class="muted">在下方“收到对方消息”里点一条示例语音，或粘贴外商的真实消息开始。</p></div>`;
      return;
    }
    th.innerHTML = s.messages.map(m => m.from === "them" ? `
      <div class="msg them ${s.focus === m.id ? "focus" : ""}" data-act="focus" data-id="${m.id}">
        ${m.voice ? `<div class="voice">▶ <span class="wave">${"▮".repeat(Math.min(18, Math.max(6, Math.round((m.dur || 10) / 1.3))))}</span> ${m.dur ? `0:${String(m.dur).padStart(2, "0")}` : ""}</div>` : ""}
        <div class="txt">${esc(m.text)}</div>
        ${isBase() ? (m.literal ? `<div class="gist">🌐 ${esc(m.literal)}</div>` : `<button class="small" data-act="understand" data-id="${m.id}">🌐 翻译</button>`) : m.analysis ? `<div class="gist">💡 ${esc(m.analysis.meaning)}</div>` : `<button class="small" data-act="understand" data-id="${m.id}" ${busy["u" + m.id] ? "disabled" : ""}>${busy["u" + m.id] ? '<span class="spin"></span> 分析中' : "🔍 听懂这条"}</button>`}
        <div class="time">${m.t.slice(11, 16)}</div>
      </div>` : `
      <div class="msg me">
        <div class="txt">${esc(m.en)}</div>
        <div class="back">🔁 ${esc(m.back || "")}</div>
        <div class="time">${m.t.slice(11, 16)} ✓✓ ${m.edited ? `· 已人工修改 ${Math.round(m.edited * 100)}%` : ""}</div>
      </div>`).join("");
    th.scrollTop = th.scrollHeight;
  }

  /* ---------------- 右栏 ---------------- */
  function renderAssist() {
    document.querySelectorAll(".atab").forEach(b => b.classList.toggle("active", b.dataset.atab === atab));
    const box = $("#assistBody");
    if (atab === "understand") box.innerHTML = understandView();
    if (atab === "draft") { box.innerHTML = draftView(); renderNumcheck(); renderSendState(); }
    if (atab === "review") box.innerHTML = reviewView();
  }

  function understandView() {
    const m = msg(s.focus) || lastThem();
    if (!m) return `<div class="muted pad">收到对方消息后，这里会告诉你：他真正的意思、潜台词、语气，以及每个俚语的真实含义。</div>`;
    if (isBase()) return `<div class="pad"><h4>机器翻译</h4>${m.literal ? `<p class="big-meaning" style="font-weight:400">${esc(m.literal)}</p>` : `<button class="primary" data-act="understand" data-id="${m.id}">翻译这条</button>`}<div class="row"><button class="primary" data-act="replyTo" data-id="${m.id}">🗣 回复这条</button></div></div>`;
    if (!m.analysis) return `<div class="pad"><p class="muted">这条消息还没分析。</p><button class="primary" data-act="understand" data-id="${m.id}" ${busy["u" + m.id] ? "disabled" : ""}>${busy["u" + m.id] ? '<span class="spin"></span> 分析中…' : "🔍 听懂这条"}</button></div>`;
    const a = m.analysis, t = a.tone || {};
    const inGloss = term => s.glossary.some(g => g.term.toLowerCase() === term.toLowerCase());
    return `<div class="pad">
      <div class="quote">“${esc(a.clean || m.text)}”</div>
      <div class="sec"><h4>他真正的意思 <span class="pill ${a.confidence === "低" ? "warn" : ""}">把握：${esc(a.confidence)}</span></h4><p class="big-meaning">${esc(a.meaning)}</p></div>
      <div class="sec"><h4>🕵️ 潜台词</h4><p>${esc(a.subtext)}</p></div>
      <div class="sec tone"><h4>🌡 语气</h4>
        <div class="row"><span class="chip">${esc(t.formality)}</span><span class="chip">${esc(t.mood)}</span><span class="chip">急迫度 ${"🔥".repeat(t.urgency || 0)}${"·".repeat(5 - (t.urgency || 0))}</span></div>
        <div class="muted">${esc(t.note)}</div></div>
      ${(a.slang || []).length ? `<div class="sec"><h4>🗝 俚语与口语 <span class="muted">（左：常见翻译软件的字面意思 → 右：真实含义）</span></h4>
        ${a.slang.map(x => `<div class="slang"><div class="term">${esc(x.term)} <span class="reg">${esc(x.register)}</span></div>
          <div class="cmp"><span class="lit">✗ ${esc(x.literal)}</span><span class="arrow">→</span><span class="real">✓ ${esc(x.meaning)}</span></div>
          ${x.tip ? `<div class="muted">💬 ${esc(x.tip)}</div>` : ""}
          <button class="small ${inGloss(x.term) ? "" : "ghost"}" data-act="addGloss" data-term="${esc(x.term)}" data-meaning="${esc(x.meaning)}" ${inGloss(x.term) ? "disabled" : ""}>${inGloss(x.term) ? "已在词库" : "＋词库"}</button></div>`).join("")}</div>` : ""}
      ${(a.trade_terms || []).length ? `<div class="sec"><h4>📦 外贸术语</h4>${a.trade_terms.map(x => `<div><b>${esc(x.term)}</b>：${esc(x.meaning)}</div>`).join("")}</div>` : ""}
      ${(a.numbers || []).length ? `<div class="sec"><h4>🔢 消息里的数字</h4>${a.numbers.map(x => `<div><code>${esc(x.text)}</code> ${esc(x.meaning)}</div>`).join("")}</div>` : ""}
      ${(a.asks || []).length ? `<div class="sec"><h4>✅ 他要你做的事</h4><ul>${a.asks.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${(a.clarify || []).length ? `<div class="sec"><h4>❓ 建议追问</h4>${a.clarify.map((c, i) => `<div class="clar"><div>${esc(c.en)}</div><div class="muted">${esc(c.zh)} · ${esc(c.why)}</div><button class="small" data-act="useClarify" data-id="${m.id}" data-i="${i}">用这句追问</button></div>`).join("")}</div>` : ""}
      <div class="sec"><button class="small ghost" data-act="toggleLiteral" data-id="${m.id}">${showLiteral ? "隐藏" : "对比"}普通直译</button>
        ${showLiteral ? `<div class="literal">${m.literal ? esc(m.literal) : '<span class="spin"></span>'}</div>` : ""}</div>
      <div class="row"><button class="primary" data-act="replyTo" data-id="${m.id}">🗣 回复这条</button></div>
    </div>`;
  }

  function draftView() {
    const d = s.draft;
    if (!d) return `<div class="muted pad">在下方“我要回复”里用中文说或写你想表达的意思，点“整理并翻译”，草稿会出现在这里。<br><br>发送前你需要：核对回译、确认数字、勾选承诺。AI 不会替你发出任何消息。</div>`;
    if (d.loading) return `<div class="pad"><span class="spin"></span> 正在处理…</div>`;
    if (d.baseline) return `<div class="pad"><h4>机器翻译结果（可修改）</h4><textarea id="draftEn" rows="6">${esc(d.final)}</textarea>
      <div class="row send"><button id="btnSend" class="primary" data-act="send">发送</button><button class="ghost" data-act="copy">📋 复制</button><button class="ghost" data-act="discard">放弃</button></div><div id="sendHint" class="muted"></div></div>`;
    const r = d.result;
    return `<div class="pad">
      <div class="sec"><h4>① 你的意思（整理后）</h4><div class="muted">原话：${esc(d.spoken)}</div><p>${esc(r.polished_zh)}</p></div>
      <div class="sec"><h4>② 英文回复 <span class="muted">（可直接修改）</span></h4>
        <textarea id="draftEn" rows="5">${esc(d.final)}</textarea>
        <div class="row">${r.alt_short ? `<button class="small ghost" data-act="useAlt" data-k="alt_short">换成简短版</button>` : ""}${r.alt_formal ? `<button class="small ghost" data-act="useAlt" data-k="alt_formal">换成正式版</button>` : ""}<button class="small ghost" data-act="useAlt" data-k="reply">恢复原稿</button><button class="small ghost" data-act="speak">🔊 朗读</button></div>
        <div class="muted">${esc(r.tone_note)}</div></div>
      <div class="sec"><h4>③ 回译核对</h4><p class="backtr" id="backtr">${esc(d.backFor === d.final ? r.back : (d.back2 || "（你修改了英文，点下面按钮重新回译）"))}</p>
        <button class="small ghost" data-act="reback" ${busy.reback ? "disabled" : ""}>${busy.reback ? '<span class="spin"></span>' : "🔁 重新回译并审校"}</button>
        ${(r.added_or_dropped || []).length ? `<div class="warnbox">⚠ 与原意的差异：<ul>${r.added_or_dropped.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
        ${d.check && d.checkFor === d.final ? `<div class="checks"><span class="chk ${d.check.faithful ? "" : "bad"}">${d.check.faithful ? "✓" : "⚠"} 忠实原意</span><span class="chk ${d.check.numbers_ok ? "" : "bad"}">${d.check.numbers_ok ? "✓" : "⚠"} 数字一致</span><span class="chk ${d.check.polite ? "" : "bad"}">${d.check.polite ? "✓" : "⚠"} 措辞得体</span></div>${(d.check.issues || []).length ? `<ul class="issues">${d.check.issues.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${d.check.fix ? `<div class="muted">建议：${esc(d.check.fix)}</div>` : ""}` : ""}
      </div>
      <div class="sec"><h4>④ 数字核对 <span class="muted">（规则比对，不靠 AI）</span></h4><div id="numcheck"></div><div id="guard" style="margin-top:6px"></div></div>
      <div class="sec"><h4>⑤ 我确认这些承诺</h4>
        ${(r.commitments || []).length ? r.commitments.map((c, i) => `<label class="commit"><input type="checkbox" data-commit="${i}" ${d.ack[i] ? "checked" : ""}> ${esc(c)}</label>`).join("") : `<div class="muted">没有识别到价格、交期等承诺。</div>`}
      </div>
      <div class="row send"><button id="btnSend" class="primary" data-act="send">✅ 确认发送</button><button class="ghost" data-act="copy">📋 复制英文</button><button class="ghost" data-act="discard">放弃草稿</button></div>
      <div id="sendHint" class="muted"></div>
    </div>`;
  }
  const guard = en => DB.Num.guard(en, s.biz).map(x => x.text);
  function renderNumcheck() {
    const box = $("#numcheck"); if (!box || !s.draft?.numcheck || s.draft.baseline) return;
    const n = s.draft.numcheck;
    const g = guard(s.draft.final); s.draft.guard = g;
    const gb = $("#guard"); if (gb) gb.innerHTML = g.length ? g.map(x => `<span class="chk bad">⛔ ${esc(x)}</span>`).join(" ") + `<label class="commit"><input type="checkbox" id="guardAck" ${s.draft.guardAck ? "checked" : ""}> 我知道，这次确实要突破底线</label>` : `<span class="chk">✓ 未发现低于底线的价格或过短的交期</span>`;
    if (!n.zh.length && !n.en.length) { box.innerHTML = `<div class="muted">两边都没有数字。</div>`; return; }
    box.innerHTML = `${n.matched.filter(([a]) => !a.weak).map(([a, b]) => `<span class="chk">✓ ${esc(a.raw)} = ${esc(b.raw)}</span>`).join(" ")}
      ${n.missing.map(a => `<span class="chk bad">✗ 你说了「${esc(a.raw)}」，英文里没有对应数字</span>`).join(" ")}
      ${n.extra.map(b => `<span class="chk bad">✗ 英文里多出「${esc(b.raw)}」</span>`).join(" ")}
      ${n.curMismatch.map(([a, b]) => `<span class="chk bad">✗ 币种不一致：${esc(a.raw)}(${a.cur}) vs ${esc(b.raw)}(${b.cur})</span>`).join(" ")}
      ${n.ok ? "" : `<label class="commit"><input type="checkbox" id="numAck" ${s.draft.numAck ? "checked" : ""}> 我已核对，表述不同但意思一致（如“两周”=“14 days”）</label>`}`;
  }
  function renderSendState() {
    const d = s.draft, b = $("#btnSend"); if (!b || !d?.result) return;
    if (d.baseline) { b.disabled = !d.final.trim(); return; }
    const commits = d.result.commitments || [];
    const needAck = commits.filter((_, i) => !d.ack[i]).length;
    const numBad = d.numcheck && !d.numcheck.ok && !d.numAck;
    const guardBad = (d.guard || []).length && !d.guardAck;
    b.disabled = needAck > 0 || numBad || guardBad || !d.final.trim();
    $("#sendHint").textContent = b.disabled ? [needAck ? `还有 ${needAck} 条承诺没确认` : "", numBad ? "数字核对有差异，请确认" : "", guardBad ? "触碰了业务底线，请确认" : ""].filter(Boolean).join("；") : "确认无误，可以发送";
  }

  function reviewView() {
    const r = s.review;
    let h = `<div class="pad"><p class="muted">复盘会整理已谈妥的条款、没解决的问题和风险，并建议把新学到的说法加进词库。每一条都附对话原句，方便你核对。</p>
      <button class="primary" data-act="review" ${busy.review || !s.messages.length ? "disabled" : ""}>${busy.review ? '<span class="spin"></span> 复盘中…' : (r ? "↻ 重新复盘" : "📑 生成复盘")}</button>`;
    if (r) {
      const st = { "已确认": "ok", "待确认": "warn", "有分歧": "bad" };
      h += `<div class="sec"><h4>进展</h4><p>${esc(r.summary)}</p></div>
      <div class="sec"><h4>条款清单</h4><table class="terms"><tr><th>条款</th><th>内容</th><th>状态</th></tr>${(r.terms || []).map(t => `<tr title="${esc(t.evidence)}"><td>${esc(t.item)}</td><td>${esc(t.value)}<div class="muted">“${esc(t.evidence)}”</div></td><td><span class="st ${st[t.status] || ""}">${esc(t.status)}</span></td></tr>`).join("")}</table></div>
      ${(r.open || []).length ? `<div class="sec"><h4>❓ 待解决</h4><ul>${r.open.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${(r.risks || []).length ? `<div class="sec warnbox"><h4>⚠ 风险</h4><ul>${r.risks.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${(r.next || []).length ? `<div class="sec"><h4>👉 下一步</h4><ol>${r.next.map(x => `<li>${esc(x)}</li>`).join("")}</ol></div>` : ""}
      ${(r.glossary || []).length ? `<div class="sec"><h4>📒 建议加入词库</h4>${r.glossary.map(g => { const had = s.glossary.some(x => x.term.toLowerCase() === g.term.toLowerCase()); return `<div class="row"><b>${esc(g.term)}</b> ${esc(g.meaning)} <button class="small" data-act="addGloss" data-term="${esc(g.term)}" data-meaning="${esc(g.meaning)}" ${had ? "disabled" : ""}>${had ? "已在词库" : "＋"}</button></div>`; }).join("")}</div>` : ""}
      ${r.profile_update?.style ? `<div class="sec"><h4>👤 对方画像更新建议</h4><p>${esc(r.profile_update.style)} <span class="muted">依据：“${esc(r.profile_update.evidence)}”</span></p><button class="small" data-act="acceptProfile">采用</button></div>` : ""}
      <div class="row"><button class="ghost" data-act="exportReview">📄 导出复盘（Markdown）</button></div>`;
    }
    return h + `</div>`;
  }

  function render() { $("#modePill").textContent = DB.Settings.get().mode === "demo" ? "离线演示模式" : "模型：" + DB.Settings.get().model; $("#modePill").className = "pill " + (DB.Settings.get().mode === "demo" ? "warn" : ""); renderSide(); renderThread(); renderAssist(); renderSamples(); }
  function renderSamples() {
    const used = new Set(s.messages.map(m => m.demoId));
    $("#sampleIn").innerHTML = DB.DEMO_INBOUND.filter(m => !used.has(m.id)).slice(0, 4).map(m => `<button class="small ghost" data-act="sampleIn" data-id="${m.id}" title="${esc(m.text)}">${m.voice ? "🎤" : "💬"} 示例 ${m.id.slice(1)}</button>`).join("");
    if (s.studySet && window.DEALBRIDGE_EVAL) {
      $("#sampleOut").innerHTML = SETS[s.studySet].seller.map(id => { const it = window.DEALBRIDGE_EVAL.seller_utterances.find(x => x.id === id); return it ? `<button class="small ghost" data-act="taskOut" data-id="${id}" title="${esc(it.text_zh)}">回复任务 ${id.slice(3)}</button>` : ""; }).join("");
      return;
    }
    $("#sampleOut").innerHTML = DB.DEMO_OUTBOUND.map(m => `<button class="small ghost" data-act="sampleOut" data-id="${m.id}" title="${esc(m.text)}">示例口述 ${m.id.slice(1)}</button>`).join("");
  }

  /* ---------------- 核心动作 ---------------- */
  async function understand(id) {
    const m = msg(id); if (!m || busy["u" + id]) return;
    busy["u" + id] = true; s.focus = id; atab = "understand"; render();
    if (isBase()) { await literal(m); m.baseline = true; busy["u" + id] = false; save(); render(); return; }
    try {
      const r = await DB.callLLM("understand", DB.PROMPTS.understand(s, m.text), { id: m.demoId, text: m.text });
      m.analysis = r.data; m.analyzedAt = now();
      logAI("understand", r, { msg: id, slangCount: (r.data.slang || []).length, confidence: r.data.confidence });
      if (showLiteral) literal(m);
    } catch (e) { toast("分析失败：" + e.message); s.audit.push({ id: uid(), t: now(), task: "understand", error: e.message }); }
    busy["u" + id] = false; save(); render();
  }
  async function literal(m) {
    if (m.literal) return;
    try { const r = await DB.callLLM("literal", DB.PROMPTS.literal(s, m.text), { id: m.demoId, text: m.text }); m.literal = r.data.translation; logAI("literal", r, { msg: m.id }); }
    catch (e) { m.literal = "（直译失败：" + e.message + "）"; }
    save(); if (atab === "understand") renderAssist();
  }
  function addIncoming(text, extra) {
    const m = Object.assign({ id: uid(), from: "them", text: text.trim(), t: now() }, extra || {});
    s.messages.push(m); s.focus = m.id; save(); render();
    understand(m.id);
  }
  async function compose() {
    const spoken = $("#spoken").value.trim();
    if (!spoken) return toast("先说或写下你想回复的意思");
    const opts = { register: $("#optReg").value, length: $("#optLen").value, extra: s.replyTo ? `这是对对方这条消息的回复：“${msg(s.replyTo)?.text || ""}”` : "" };
    const sample = DB.DEMO_OUTBOUND.find(x => x.text === spoken);
    s.draft = { id: uid(), spoken, loading: true, startedAt: now(), replyTo: s.replyTo || lastThem()?.id || null }; atab = "draft"; render();
    if (isBase()) {
      try {
        const r = await DB.callLLM("literal_out", DB.PROMPTS.literal_out(s, spoken), { id: sample?.id, text: spoken });
        const d = s.draft; const en = r.data.translation || "";
        d.result = { polished_zh: spoken, reply: en, back: "", commitments: [], added_or_dropped: [], tone_note: "" };
        d.final = en; d.backFor = en; d.loading = false; d.ack = {}; d.baseline = true;
        d.numcheck = DB.Num.compare(spoken, en);  // 只记录，不展示，用于分析基线下的数字错误
        d.audit = logAI("compose_baseline", r, { spoken, numcheckOk: d.numcheck.ok, numIssues: d.numcheck.missing.length + d.numcheck.extra.length }).id;
      } catch (e) { toast("翻译失败：" + e.message); s.draft = null; }
      save(); render(); return;
    }
    try {
      const r = await DB.callLLM("compose", DB.PROMPTS.compose(s, spoken, opts), { id: sample?.id, text: spoken });
      const d = s.draft;
      d.result = r.data; d.final = r.data.reply || ""; d.backFor = d.final; d.loading = false; d.ack = {};
      d.numcheck = DB.Num.compare(spoken, d.final);
      d.audit = logAI("compose", r, { spoken, numcheckOk: d.numcheck.ok, numIssues: d.numcheck.missing.length + d.numcheck.extra.length, commitments: (r.data.commitments || []).length }).id;
      if (DB.Settings.get().doubleCheck) runCheck();
    } catch (e) { toast("生成失败：" + e.message); s.draft = null; s.audit.push({ id: uid(), t: now(), task: "compose", error: e.message }); }
    save(); render();
  }
  async function runCheck() {
    const d = s.draft; if (!d) return;
    const checking = d.final;
    try { const r = await DB.callLLM("check", DB.PROMPTS.check(s, d.spoken, checking), {}); d.check = r.data; d.checkFor = checking; logAI("check", r, { draft: d.id }); }
    catch (e) { d.check = { faithful: true, numbers_ok: true, polite: true, issues: ["二次审校失败：" + e.message], fix: "" }; d.checkFor = checking; }
    save(); if (atab === "draft") renderAssist();
  }
  function send() {
    const d = s.draft; if (!d?.result) return;
    const a = s.audit.find(x => x.id === d.audit);
    const er = editRatio(d.result.reply, d.final);
    if (a && d.baseline) a.numcheckFinal = DB.Num.compare(d.spoken, d.final).ok;
    if (a) Object.assign(a, { action: er === 0 ? "send_as_is" : "send_edited", editRatio: er, sentAt: now(), guardHits: (d.guard || []).length, guardAck: !!d.guardAck, composeToSendSec: Math.round((Date.now() - new Date(d.startedAt)) / 1000), numAck: !!d.numAck });
    const replyTo = msg(d.replyTo);
    s.messages.push({ id: uid(), from: "me", text: d.spoken, en: d.final, back: d.backFor === d.final ? d.result.back : (d.back2 || ""), t: now(), edited: er, replyTo: d.replyTo,
      responseSec: replyTo ? Math.round((Date.now() - new Date(replyTo.t)) / 1000) : null });
    s.draft = null; s.replyTo = null; $("#spoken").value = ""; atab = "understand"; save(); render(); toast("已发送（演示环境：请把英文复制到 WhatsApp/阿里旺旺等工具）");
  }

  /* ---------------- 事件 ---------------- */
  document.addEventListener("change", e => {
    if (e.target.dataset.commit !== undefined && s.draft) { s.draft.ack[e.target.dataset.commit] = e.target.checked; save(); renderSendState(); }
    if (e.target.id === "numAck" && s.draft) { s.draft.numAck = e.target.checked; save(); renderSendState(); }
    if (e.target.id === "guardAck" && s.draft) { s.draft.guardAck = e.target.checked; save(); renderSendState(); }
    if (e.target.id === "audioFile" && e.target.files[0]) transcribeFile(e.target.files[0], "en");
  });
  document.addEventListener("click", async e => {
    const ct = e.target.closest("[data-ctab]");
    if (ct) { document.querySelectorAll(".ctab").forEach(b => b.classList.toggle("active", b === ct)); $("#compMe").classList.toggle("hidden", ct.dataset.ctab !== "me"); $("#compThem").classList.toggle("hidden", ct.dataset.ctab !== "them"); return; }
    const at = e.target.closest("[data-atab]");
    if (at) { atab = at.dataset.atab; renderAssist(); return; }
    const el = e.target.closest("[data-act]"); if (!el || el.disabled) return;
    const d = el.dataset;
    switch (d.act) {
      case "focus": if (e.target.closest("button")) return; s.focus = d.id; atab = "understand"; save(); render(); break;
      case "understand": understand(d.id); break;
      case "sampleIn": { const m = DB.DEMO_INBOUND.find(x => x.id === d.id); addIncoming(m.text, { voice: m.voice, dur: m.dur, demoId: m.id }); break; }
      case "taskOut": { $("#spoken").value = window.DEALBRIDGE_EVAL.seller_utterances.find(x => x.id === d.id).text_zh; s.taskId = d.id; break; }
      case "sampleOut": { $("#spoken").value = DB.DEMO_OUTBOUND.find(x => x.id === d.id).text; break; }
      case "toggleLiteral": showLiteral = !showLiteral; renderAssist(); if (showLiteral) literal(msg(d.id)); break;
      case "addGloss": if (!s.glossary.some(g => g.term.toLowerCase() === d.term.toLowerCase())) { s.glossary.push({ term: d.term, meaning: d.meaning, t: now() }); s.audit.push({ id: uid(), t: now(), task: "glossary_add", term: d.term }); save(); render(); toast(`「${d.term}」已加入词库`); } break;
      case "delGloss": s.glossary = s.glossary.filter(g => g.term !== d.term); save(); render(); break;
      case "useClarify": { const c = msg(d.id).analysis.clarify[+d.i]; startDraftDirect(c.en, c.zh); break; }
      case "replyTo": s.replyTo = d.id; document.querySelector('[data-ctab="me"]').click(); $("#spoken").focus(); toast("用中文说出你的回复"); break;
      case "useAlt": s.draft.final = s.draft.result[d.k]; s.draft.numcheck = DB.Num.compare(s.draft.spoken, s.draft.final); if (d.k === "reply") s.draft.backFor = s.draft.final; save(); renderAssist(); break;
      case "reback": await reback(); break;
      case "speak": if (!DB.speak($("#draftEn").value)) toast("浏览器不支持朗读"); break;
      case "copy": navigator.clipboard?.writeText(s.draft.final).then(() => toast("已复制")); break;
      case "discard": { const a = s.audit.find(x => x.id === s.draft?.audit); if (a) a.action = "discard"; s.draft = null; save(); render(); break; }
      case "send": send(); break;
      case "review": await doReview(); break;
      case "acceptProfile": s.profile.style = s.review.profile_update.style; s.audit.push({ id: uid(), t: now(), task: "profile_update" }); save(); render(); toast("已更新对方画像"); break;
      case "exportReview": exportReview(); break;
      case "loadSet": {
        const E = window.DEALBRIDGE_EVAL, set = SETS[d.set];
        s.studySet = +d.set;
        set.buyer.forEach(id => { const it = E.buyer_messages.find(x => x.id === id); if (it) s.messages.push({ id: uid(), from: "them", text: it.text, t: now(), evalId: id, voice: it.channel === "voice_transcript" }); });
        s.audit.push({ id: uid(), t: now(), task: "load_set", value: d.set, condition: s.condition });
        const p = (E.profiles || []).find(x => x.product_key === "led_desk_lamp_DL-200");
        save(); render(); toast(`已载入题组 ${d.set}：${set.buyer.length} 条买家消息、${set.seller.length} 个回复任务`); break;
      }
    }
  });
  function startDraftDirect(en, zh) {
    s.draft = { id: uid(), spoken: zh, startedAt: now(), replyTo: s.focus, ack: {}, result: { polished_zh: zh, reply: en, back: zh, commitments: [], added_or_dropped: [], tone_note: "这是 AI 建议的追问，你可以修改后发送。" }, final: en, backFor: en };
    s.draft.numcheck = DB.Num.compare(zh, en);
    s.draft.audit = logAI("clarify_use", null, { spoken: zh, original: JSON.stringify({ reply: en }) }).id;
    atab = "draft"; save(); render();
  }
  async function reback() {
    const d = s.draft; busy.reback = true; renderAssist();
    try {
      const r = await DB.callLLM("literal", { system: "你是翻译引擎。只输出 JSON。", user: `把下面英文准确译成中文，输出 {"translation": "..."}\n${d.final}` }, { text: d.final });
      if (DB.Settings.get().mode === "demo" && d.final !== d.result.reply) d.back2 = "（演示模式无法回译修改后的文本，请接入大模型）";
      else if (DB.Settings.get().mode === "demo") { d.backFor = d.final; }
      else { d.back2 = r.data.translation; d.backFor = null; }
      await runCheck();
    } catch (e) { toast(e.message); }
    busy.reback = false; save(); renderAssist();
  }
  async function doReview() {
    busy.review = true; renderAssist();
    try { const r = await DB.callLLM("review", DB.PROMPTS.review(s), {}); s.review = r.data; logAI("review", r); }
    catch (e) { toast("复盘失败：" + e.message); }
    busy.review = false; save(); renderAssist();
  }
  function exportReview() {
    const r = s.review; if (!r) return;
    const md = `# 沟通复盘：${s.profile.name || "对方"}（${new Date().toLocaleDateString()}）\n\n${r.summary}\n\n## 条款\n| 条款 | 内容 | 状态 | 依据 |\n|---|---|---|---|\n${(r.terms || []).map(t => `| ${t.item} | ${t.value} | ${t.status} | ${t.evidence} |`).join("\n")}\n\n## 待解决\n${(r.open || []).map(x => "- " + x).join("\n")}\n\n## 风险\n${(r.risks || []).map(x => "- " + x).join("\n")}\n\n## 下一步\n${(r.next || []).map((x, i) => `${i + 1}. ${x}`).join("\n")}\n`;
    download(`复盘_${s.id}.md`, md, "text/markdown");
  }
  function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type || "application/json" })); a.download = name; a.click(); }

  $("#btnCompose").onclick = compose;
  $("#btnReceive").onclick = () => { const v = $("#incoming").value.trim(); if (!v) return toast("先粘贴对方的消息"); addIncoming(v); $("#incoming").value = ""; };

  /* 语音输入：优先浏览器实时识别；设置为“接口转写”时录音后上传 */
  let live = null, rec = null;
  $("#mic").onclick = async () => {
    const st = DB.Settings.get(), btn = $("#mic"), ta = $("#spoken");
    if (live) { live.stop(); return; }
    if (rec) { const blob = await rec.stop(); rec = null; btn.classList.remove("on"); btn.textContent = "🎙"; toast("转写中…"); try { ta.value = (ta.value ? ta.value + " " : "") + await DB.transcribe(blob, "zh"); } catch (e) { toast(e.message); } return; }
    if (st.asr === "api" && st.mode !== "demo") {
      try { rec = await DB.recorder(); btn.classList.add("on"); btn.textContent = "⏹"; } catch (e) { toast("无法使用麦克风：" + e.message); }
      return;
    }
    const base = ta.value;
    live = DB.liveASR("zh-CN", (fin, interim) => { ta.value = (base ? base + " " : "") + fin + interim; }, (fin, err) => { live = null; btn.classList.remove("on"); btn.textContent = "🎙"; if (err) toast("语音识别出错：" + err + "（可在设置里改用接口转写，或直接打字）"); });
    if (!live) return toast("此浏览器不支持实时语音识别，请用 Chrome/Edge，或在设置中改用接口转写");
    btn.classList.add("on"); btn.textContent = "⏹";
  };
  let recT = null;
  $("#recThem").onclick = async () => {
    const b = $("#recThem");
    if (recT) { const blob = await recT.stop(); recT = null; b.textContent = "⏺ 录对方的语音"; transcribeFile(blob, "en"); return; }
    if (DB.Settings.get().mode === "demo") return toast("演示模式请点示例语音；接入接口后可录音转写");
    try { recT = await DB.recorder(); b.textContent = "⏹ 停止录音"; } catch (e) { toast(e.message); }
  };
  async function transcribeFile(blob, lang) {
    toast("正在转写语音…");
    try { const text = await DB.transcribe(blob, lang); addIncoming(text, { voice: true }); }
    catch (e) { toast(e.message); }
  }

  /* ---------------- 顶栏按钮 ---------------- */
  const modal = html => { $("#modalBody").innerHTML = html; $("#modal").classList.add("show"); };
  const closeModal = () => $("#modal").classList.remove("show");
  $("#modal").addEventListener("click", e => { if (e.target.id === "modal" || e.target.dataset.close !== undefined) closeModal(); });

  $("#btnNew").onclick = () => {
    modal(`<h3>开始新对话</h3><p class="muted">当前对话会存档在本机浏览器。建议先导出日志。</p><div class="row"><button class="primary" id="nNewDemo">新对话（带演示画像）</button><button id="nNewBlank">空白对话</button><button data-close>取消</button></div>`);
    const go = demo => { try { const arr = JSON.parse(localStorage.getItem(ARCH) || "[]"); arr.push(s); localStorage.setItem(ARCH, JSON.stringify(arr.slice(-30))); } catch (e) {} s = fresh(demo); save(); closeModal(); render(); };
    $("#nNewDemo").onclick = () => go(true); $("#nNewBlank").onclick = () => go(false);
  };
  $("#btnExport").onclick = () => {
    const csv = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    modal(`<h3>导出研究数据</h3><p class="muted">只包含参与者编号与对话内容，请在导出前删去任何真实公司名、联系方式。</p>
      <div class="row"><button id="exJson">完整会话 JSON</button><button id="exAudit">AI 日志 CSV</button><button id="exChat">对话记录 CSV</button><button data-close>关闭</button></div>`);
    $("#exJson").onclick = () => download(`dealbridge_${s.participant || "anon"}_${s.id}.json`, JSON.stringify(s, null, 2));
    $("#exAudit").onclick = () => {
      const rows = [["session", "participant", "time", "task", "source", "latency_ms", "action", "edit_ratio", "num_issues", "numcheck_ok", "commitments", "slang_count", "compose_to_send_sec", "error"]]
        .concat(s.audit.map(a => [s.id, s.participant, a.t, a.task, a.source, a.latencyMs, a.action, a.editRatio, a.numIssues, a.numcheckOk, a.commitments, a.slangCount, a.composeToSendSec, a.error]));
      download(`audit_${s.id}.csv`, "﻿" + rows.map(r => r.map(csv).join(",")).join("\n"), "text/csv");
    };
    $("#exChat").onclick = () => {
      const rows = [["session", "participant", "time", "from", "text", "english", "edit_ratio", "response_sec"]].concat(s.messages.map(m => [s.id, s.participant, m.t, m.from, m.text, m.en || "", m.edited ?? "", m.responseSec ?? ""]));
      download(`chat_${s.id}.csv`, "﻿" + rows.map(r => r.map(csv).join(",")).join("\n"), "text/csv");
    };
  };
  $("#btnLog").onclick = () => {
    const sent = s.audit.filter(a => a.task === "compose" && a.action?.startsWith("send"));
    const asIs = sent.filter(a => a.action === "send_as_is").length;
    const meanEdit = sent.length ? (sent.reduce((x, a) => x + (a.editRatio || 0), 0) / sent.length) : null;
    modal(`<h3>📋 AI 调用与人工决策日志</h3>
      <p class="muted">共 ${s.audit.length} 条；已发送草稿 ${sent.length} 条，其中原样发送 ${asIs} 条，平均人工修改比例 ${meanEdit == null ? "—" : Math.round(meanEdit * 100) + "%"}；数字核对预警 ${s.audit.filter(a => a.numcheckOk === false).length} 次。</p>
      <table class="log"><tr><th>时间</th><th>任务</th><th>来源</th><th>耗时</th><th>决策</th><th>修改比</th><th>备注</th></tr>
      ${s.audit.slice().reverse().map(a => `<tr><td>${a.t.slice(11, 19)}</td><td>${a.task}</td><td>${esc(a.source || "")}</td><td>${a.latencyMs || ""}</td><td>${a.action || ""}</td><td>${a.editRatio ?? ""}</td><td>${a.error ? "❌ " + esc(a.error) : (a.numcheckOk === false ? "数字预警" : "") + (a.term ? esc(a.term) : "")}</td></tr>`).join("")}</table>
      <div class="row"><button data-close>关闭</button></div>`);
  };
  $("#btnGuide").onclick = () => modal(`<h3>❔ 三步用好商桥</h3>
    <ol><li><b>听懂对方</b>：在“收到对方消息”里粘贴文字、上传语音，或点示例。右侧会给出真实意思、潜台词、语气、俚语卡和建议追问。点“对比普通直译”看看差别。</li>
    <li><b>说给对方</b>：在“我要回复”里点 🎙 用中文随口说，点“整理并翻译”。检查回译、数字核对，勾选承诺后才能发送。</li>
    <li><b>复盘</b>：对话结束后点“复盘”，得到条款清单、风险和词库建议。</li></ol>
    <p class="muted">演示模式不需要任何密钥；在“设置”中填入 DeepSeek / 通义千问等 API 后即可处理任意消息。所有内容只保存在你的浏览器里。</p>
    <div class="row"><button class="primary" data-close>开始</button></div>`);
  $("#btnSettings").onclick = () => {
    const st = DB.Settings.get();
    modal(`<h3>⚙️ 设置</h3>
      <label>运行方式</label><select id="stMode"><option value="demo" ${st.mode === "demo" ? "selected" : ""}>离线演示（无需密钥）</option><option value="proxy" ${st.mode === "proxy" ? "selected" : ""}>本地代理（运行 server.py，推荐）</option><option value="direct" ${st.mode === "direct" ? "selected" : ""}>浏览器直连</option></select>
      <div class="grid2"><div><label>大模型接口地址</label><input id="stBase" value="${esc(st.baseUrl)}"></div><div><label>模型</label><input id="stModel" value="${esc(st.model)}"></div></div>
      <label>API Key（只存在本机浏览器；服务器已配置密钥时留空）</label><input id="stKey" type="password" value="${esc(st.apiKey)}">
      <label>访问口令（服务器要求时填写）</label><input id="stCode" value="${esc(st.accessCode || "")}">
      <div class="grid2"><div><label>温度</label><input id="stTemp" type="number" step="0.1" value="${st.temperature}"></div><div><label>二次审校</label><select id="stDouble"><option value="1" ${st.doubleCheck ? "selected" : ""}>开</option><option value="0" ${!st.doubleCheck ? "selected" : ""}>关</option></select></div></div>
      <h4 style="margin-top:12px">语音转写</h4>
      <select id="stAsr"><option value="browser" ${st.asr === "browser" ? "selected" : ""}>浏览器实时识别（Chrome/Edge）</option><option value="api" ${st.asr === "api" ? "selected" : ""}>录音后调用转写接口</option></select>
      <div class="grid2"><div><label>转写接口地址</label><input id="stAsrBase" value="${esc(st.asrBase)}"></div><div><label>转写模型</label><input id="stAsrModel" value="${esc(st.asrModel)}"></div></div>
      <label>转写 Key（留空则用大模型 Key）</label><input id="stAsrKey" type="password" value="${esc(st.asrKey)}">
      <p class="muted">常用：DeepSeek <code>https://api.deepseek.com</code> + <code>deepseek-chat</code>；通义千问 <code>https://dashscope.aliyuncs.com/compatible-mode/v1</code> + <code>qwen-plus</code>；转写可用 SiliconFlow <code>FunAudioLLM/SenseVoiceSmall</code>。</p>
      <div class="row"><button class="primary" id="stSave">保存</button><button id="stTest">测试连接</button><button data-close>关闭</button><span id="stMsg" class="muted"></span></div>`);
    const read = () => ({ mode: $("#stMode").value, baseUrl: $("#stBase").value.trim(), model: $("#stModel").value.trim(), apiKey: $("#stKey").value.trim(), temperature: +$("#stTemp").value, doubleCheck: $("#stDouble").value === "1", jsonMode: true, asr: $("#stAsr").value, asrBase: $("#stAsrBase").value.trim(), asrModel: $("#stAsrModel").value.trim(), asrKey: $("#stAsrKey").value.trim(), accessCode: $("#stCode").value.trim() });
    $("#stSave").onclick = () => { DB.Settings.set(Object.assign(DB.Settings.get(), read())); closeModal(); render(); toast("已保存"); };
    $("#stTest").onclick = async () => { DB.Settings.set(Object.assign(DB.Settings.get(), read())); $("#stMsg").textContent = "测试中…"; try { const r = await DB.callLLM("check", { system: "只输出 JSON。", user: '输出 {"ok": true}' }, {}); $("#stMsg").textContent = `✓ 连接成功（${r.latencyMs} ms）`; } catch (e) { $("#stMsg").textContent = "✕ " + e.message; } };
  };

  DB.autoDetect().then(h => { if (h) { render(); if (h.needCode && !DB.Settings.get().accessCode) { const c = prompt("这个演示站点需要访问口令："); if (c) { DB.Settings.set(Object.assign(DB.Settings.get(), { accessCode: c })); } } } });
  render();
  if (!localStorage.getItem("db_seen_guide")) { try { localStorage.setItem("db_seen_guide", "1"); } catch (e) {} $("#btnGuide").click(); }
})();
