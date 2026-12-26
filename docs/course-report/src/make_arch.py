"""Draw the architecture figure (图 2) for the report."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
from matplotlib import font_manager

font_manager.fontManager.addfont(r"C:\Windows\Fonts\msyh.ttc")
plt.rcParams["font.family"] = "Microsoft YaHei"

BLUE = "#3F5CEB"
INK = "#1F2433"
MUTED = "#5B6275"
FILL = {"user": "#EEF1FD", "srv": "#FFFFFF", "ai": "#E6EBFF", "store": "#F4F5F8", "ext": "#FFF6E5"}
EDGE = {"user": BLUE, "srv": "#8A90A2", "ai": BLUE, "store": "#8A90A2", "ext": "#C98A16"}

fig, ax = plt.subplots(figsize=(12, 6.2), dpi=200)
ax.set_xlim(0, 120)
ax.set_ylim(0, 62)
ax.axis("off")


def box(x, y, w, h, title, sub, kind):
    p = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.4,rounding_size=1.6",
                       fc=FILL[kind], ec=EDGE[kind], lw=1.4)
    ax.add_patch(p)
    ax.text(x + w / 2, y + h - 2.6, title, ha="center", va="top", fontsize=11.5,
            color=INK, weight="bold")
    if sub:
        ax.text(x + w / 2, y + h - 6.4, sub, ha="center", va="top", fontsize=8.6,
                color=MUTED, linespacing=1.45)
    return (x, y, w, h)


def arrow(a, b, label="", rad=0.0, lx=0, ly=0):
    ar = FancyArrowPatch(a, b, arrowstyle="-|>", mutation_scale=13, lw=1.3,
                         color="#4A5068", connectionstyle=f"arc3,rad={rad}")
    ax.add_patch(ar)
    if label:
        mx, my = (a[0] + b[0]) / 2 + lx, (a[1] + b[1]) / 2 + ly
        ax.text(mx, my, label, ha="center", va="center", fontsize=8.4, color=INK,
                bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="none"))


# server frame
frame = FancyBboxPatch((24, 3), 66, 56, boxstyle="round,pad=0.4,rounding_size=2",
                       fc="#FBFBFD", ec="#C9CDD8", lw=1, ls="--")
ax.add_patch(frame)
ax.text(26, 57.2, "服务端（Node.js · TypeScript）", fontsize=9.5, color=MUTED, va="top")

box(2, 38, 18, 15, "发送方", "浏览器\n文字 / 按住说话", "user")
box(2, 9, 18, 15, "每位读者", "各自语言的译文\n批注 · 私下提示", "user")

box(28, 38, 18, 13, "WebSocket 网关", "接收消息\n先存原文、立即广播", "srv")
box(28, 19, 18, 13, "存储", "原文不可变\ndb.json · events.jsonl", "store")
box(28, 5.5, 18, 10, "推送中心", "按读者过滤可见性", "srv")

box(52, 30, 34, 23, "言外协调者（隐形会话管家）",
    "个性化渲染（两段式）\n发送前检查 · 语音整理\n误会检测 · 私下问言外\n滚动摘要 · 词典收录", "ai")
box(52, 6, 34, 19, "会话记忆", "个人层：母语与水平、个人档案（跨会话）\n会话层：关系 · 群词典\n滚动摘要 · 最近 20 条原文", "store")

box(96, 36, 22, 17, "大模型", "DeepSeek（OpenAI 兼容）\n快模型：首译、检查、整理\n主模型：渲染、误会、问答", "ext")
box(96, 9, 22, 17, "语音服务", "Python · FastAPI\nSenseVoice + Whisper\nEdge TTS", "ext")

arrow((20, 46), (28, 46), "发送")
arrow((37, 38), (37, 32), "原文")
arrow((46, 44), (52, 44), "")
ax.text(49, 47.6, "交给\n言外", ha="center", va="center", fontsize=8.4, color=INK)
arrow((69, 25), (69, 30), "上下文", lx=4.5)
arrow((86, 45), (96, 45), "请求", ly=1.6)
arrow((96, 40), (86, 40), "结构化结果", ly=-1.7)
arrow((86, 32), (96, 20), "识别 / 合成", lx=1.5, ly=2.2)
arrow((52, 32), (46.5, 12), "", rad=0.25)
ax.text(47.2, 24.5, "按人\n结果", ha="center", va="center", fontsize=8.4, color=INK, bbox=dict(boxstyle="round,pad=0.2", fc="#FBFBFD", ec="none"))
arrow((28, 10), (20, 15), "推送")

out = r"C:\Users\likan\.dsh\projects\proj_iuooEAdOSk0KwBh1Wcoh2g\workspace\report\figures\architecture.png"
fig.savefig(out, bbox_inches="tight", facecolor="white")
print(out)
