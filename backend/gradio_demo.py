import json
from pathlib import Path

import gradio as gr
from ultralytics import YOLO

BACKEND_DIR = Path(__file__).resolve().parent
det = YOLO(str(BACKEND_DIR / "models" / "best_det.pt"))
cls = YOLO(str(BACKEND_DIR / "models" / "best_cls.pt"))
MEANING = json.loads((BACKEND_DIR / "data" / "meaning.json").read_text(encoding="utf-8"))
PLASTIC = MEANING.get("_plastic", {})


def classify(bgr, k=3):
    """Klasifikasi jenis plastik pada gambar/crop; kembalikan top-k (nama, confidence)."""
    p = cls.predict(bgr, imgsz=224, verbose=False)[0]
    ids = p.probs.top5[:k]
    confs = p.probs.top5conf.tolist()[:k]
    return [(p.names[i], c) for i, c in zip(ids, confs)]


def fmt_plastic(res, pre=""):
    return "\n".join("%s- %s (%.0f%%)" % (pre, PLASTIC.get(n, n), c * 100) for n, c in res)


def predict(img, conf, force_plastic):
    if img is None:
        return None, ""
    bgr = img[:, :, ::-1]                       # Gradio = RGB, Ultralytics (numpy) = BGR
    if force_plastic:                           # mode close-up: hanya klasifikasi plastik, tanpa kotak deteksi
        return img, "**Klasifikasi jenis plastik (seluruh gambar):**\n\n" + fmt_plastic(classify(bgr))
    r = det.predict(bgr, imgsz=960, conf=conf, verbose=False)[0]
    out = r.plot()[:, :, ::-1]
    lines = []
    for b in r.boxes:
        name = r.names[int(b.cls)]
        line = "- **%s** (%.0f%%): %s" % (name, float(b.conf) * 100, MEANING.get(name, "-"))
        if name == "recycle":                   # tahap 2: kode resin plastik pada crop ikon
            x1, y1, x2, y2 = [int(v) for v in b.xyxy[0].tolist()]
            crop = bgr[max(y1, 0):y2, max(x1, 0):x2]
            if crop.size:
                line += "\n" + fmt_plastic(classify(crop, k=1), pre="   ")
        lines.append(line)

    if not lines:                               # detektor tidak menemukan apa pun -> coba klasifikasi seluruh gambar
        lines.append("Detektor tidak menemukan simbol.\n\n**Tebakan klasifikasi plastik (seluruh gambar):**\n\n"
                     + fmt_plastic(classify(bgr)))
    return out, "\n".join(lines)


with gr.Blocks(title="artiLabel") as demo:
    gr.Markdown("# artiLabel — scan simbol pada label & kemasan")
    conf = gr.Slider(0.1, 0.9, value=0.25, step=0.05, label="Confidence minimum")
    force = gr.Checkbox(value=False, label="Gambar ini close-up kode plastik (klasifikasikan seluruh gambar)")
    with gr.Row():
        cam = gr.Image(sources=["webcam", "upload"], streaming=False, type="numpy", label="Kamera / unggah")
        out_img = gr.Image(label="Hasil deteksi")
    out_txt = gr.Markdown()
    btn = gr.Button("Deteksi")
    btn.click(predict, [cam, conf, force], [out_img, out_txt])

demo.launch()
