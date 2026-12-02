/* 大模型与语音接口层
 * 大模型：兼容 OpenAI Chat Completions（DeepSeek、通义千问、Kimi、智谱、SiliconFlow 等）。
 * 语音转写：浏览器 Web Speech API，或兼容 OpenAI /audio/transcriptions 的接口（如 SiliconFlow SenseVoice、Groq Whisper）。
 * 三种运行方式：
 *   demo   —— 离线演示：返回 demo-data.js 中的预置结果，不需要任何密钥；
 *   proxy  —— 经本地 server.py 转发（推荐：解决跨域，密钥可放在环境变量里）；
 *   direct —— 浏览器直连服务商（需服务商允许跨域）。
 */
window.DB = window.DB || {};

DB.Settings = {
  KEY: "db_settings",
  defaults: {
    mode: "demo", baseUrl: "https://api.deepseek.com", model: "deepseek-chat", apiKey: "", temperature: 0.4, jsonMode: true, doubleCheck: true,
    asr: "browser", asrBase: "https://api.siliconflow.cn/v1", asrModel: "FunAudioLLM/SenseVoiceSmall", asrKey: "",
    ttsVoice: "", accessCode: ""
  },
  get() {
    try { return Object.assign({}, this.defaults, JSON.parse(localStorage.getItem(this.KEY) || "{}")); }
    catch (e) { return Object.assign({}, this.defaults); }
  },
  set(v) { try { localStorage.setItem(this.KEY, JSON.stringify(v)); } catch (e) {} }
};

DB.parseJSON = function (text) {
  if (typeof text !== "string") return text;
  let t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
  throw new Error("模型输出不是合法 JSON：" + t.slice(0, 120));
};

DB.callLLM = async function (task, prompt, demoKey) {
  const st = DB.Settings.get();
  const t0 = performance.now();
  if (st.mode === "demo") {
    await new Promise(r => setTimeout(r, 500 + Math.random() * 600));
    const data = DB.Demo.lookup(task, demoKey || {});
    return { data, latencyMs: Math.round(performance.now() - t0), source: "demo", raw: JSON.stringify(data) };
  }
  const body = {
    model: st.model, temperature: Number(st.temperature),
    messages: [{ role: "system", content: prompt.system }, { role: "user", content: prompt.user }]
  };
  if (st.jsonMode) body.response_format = { type: "json_object" };
  let url, headers = { "Content-Type": "application/json" };
  if (st.mode === "proxy") {
    url = "/api/chat"; headers["X-Target-Base"] = st.baseUrl;
    if (st.accessCode) headers["X-Access-Code"] = st.accessCode;
    if (st.apiKey) headers["X-Api-Key"] = st.apiKey;
  } else {
    url = st.baseUrl.replace(/\/$/, "") + "/chat/completions";
    headers.Authorization = "Bearer " + st.apiKey;
  }
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`接口返回 ${res.status}：${(await res.text()).slice(0, 200)}`);
      const j = await res.json();
      const raw = j.choices?.[0]?.message?.content || "";
      return { data: DB.parseJSON(raw), latencyMs: Math.round(performance.now() - t0), source: st.model, raw, usage: j.usage };
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
};

/* 录音文件转写（MediaRecorder 录下的音频或用户上传的语音消息） */
DB.transcribe = async function (blob, lang) {
  const st = DB.Settings.get();
  if (st.mode === "demo") throw new Error("演示模式不支持上传音频转写，请使用预置语音消息或切换到接口模式");
  const fd = new FormData();
  fd.append("file", blob, blob.name || "audio.webm");
  fd.append("model", st.asrModel);
  if (lang) fd.append("language", lang);
  let url, headers = {};
  if (st.mode === "proxy") { url = "/api/transcribe"; headers["X-Target-Base"] = st.asrBase; if (st.accessCode) headers["X-Access-Code"] = st.accessCode; if (st.asrKey || st.apiKey) headers["X-Api-Key"] = st.asrKey || st.apiKey; }
  else { url = st.asrBase.replace(/\/$/, "") + "/audio/transcriptions"; headers.Authorization = "Bearer " + (st.asrKey || st.apiKey); }
  const res = await fetch(url, { method: "POST", headers, body: fd });
  if (!res.ok) throw new Error(`转写接口返回 ${res.status}：${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  return (j.text || "").trim();
};

/* 浏览器实时语音识别（Chrome / Edge）。返回一个可 stop() 的控制器 */
DB.liveASR = function (lang, onText, onEnd) {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return null;
  const rec = new R();
  rec.lang = lang; rec.continuous = true; rec.interimResults = true;
  let finalText = "";
  rec.onresult = e => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
      else interim += e.results[i][0].transcript;
    }
    onText(finalText, interim);
  };
  rec.onerror = e => onEnd && onEnd(finalText, e.error);
  rec.onend = () => onEnd && onEnd(finalText);
  rec.start();
  return rec;
};

/* 录音（用于接口转写） */
DB.recorder = async function () {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mr = new MediaRecorder(stream);
  const chunks = [];
  mr.ondataavailable = e => chunks.push(e.data);
  mr.start();
  return {
    stop: () => new Promise(res => { mr.onstop = () => { stream.getTracks().forEach(t => t.stop()); res(new Blob(chunks, { type: mr.mimeType || "audio/webm" })); }; mr.stop(); })
  };
};

/* 朗读英文（浏览器 TTS），让卖家也可以“发语音” */
DB.speak = function (text, lang) {
  if (!("speechSynthesis" in window)) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang || "en-US"; u.rate = 0.98;
  const want = DB.Settings.get().ttsVoice;
  const v = speechSynthesis.getVoices().find(x => want ? x.name === want : x.lang.startsWith(u.lang.slice(0, 2)));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
  return true;
};

/* 如果页面由 server.py 提供且服务器已配置密钥，首次打开时自动切换到“本地代理”模式 */
DB.autoDetect = async function () {
  try {
    if (localStorage.getItem(DB.Settings.KEY)) return null;
    const r = await fetch("/api/health", { cache: "no-store" });
    if (!r.ok) return null;
    const h = await r.json();
    if (h.serverKey) { DB.Settings.set(Object.assign(DB.Settings.get(), { mode: "proxy", model: h.model || "deepseek-chat", asr: h.asrKey ? "api" : "browser" })); }
    return h;
  } catch (e) { return null; }
};
