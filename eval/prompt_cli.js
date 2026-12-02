// 在 Node 中复用网页同一份提示词与数字核对代码，保证评测与原型完全一致。
// 用法：node eval/prompt_cli.js <task> <json-args>
//   task = understand | literal | compose | check  →  输出 {system, user}
//   task = numcheck                                 →  输出 DB.Num.compare(zh, en) 结果
global.window = global;
require("../js/prompts.js");
require("../js/numcheck.js");
global.window.DB.DEMO_BIZ = undefined;
const [task, raw] = process.argv.slice(2);
const a = JSON.parse(raw || "{}");
const st = a.state || {};
let out;
if (task === "numcheck") out = window.DB.Num.compare(a.zh, a.en);
else if (task === "extract_zh") out = window.DB.Num.extractZh(a.zh);
else if (task === "guard") out = window.DB.Num.guard(a.en, a.biz);
else if (task === "understand") out = window.DB.PROMPTS.understand(st, a.text);
else if (task === "literal_out") out = window.DB.PROMPTS.literal_out(st, a.text);
else if (task === "literal") out = window.DB.PROMPTS.literal(st, a.text);
else if (task === "compose") out = window.DB.PROMPTS.compose(st, a.text, a.opts || { register: "跟随对方的语气", length: "适中" });
else if (task === "check") out = window.DB.PROMPTS.check(st, a.spoken, a.reply);
else { console.error("unknown task"); process.exit(1); }
process.stdout.write(JSON.stringify(out));
