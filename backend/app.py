import json
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from inference import LabelensInference


BACKEND_DIR = Path(__file__).resolve().parent
MEANING_PATH = BACKEND_DIR / "data" / "meaning.json"

app = FastAPI(title="Labelens API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

engine = LabelensInference()


@app.get("/")
def root():
    return {
        "name": "Labelens",
        "description": "Pengenalan simbol label dan kemasan melalui YOLO",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "models_loaded": True,
        "detection_model": "best_det.pt",
        "classification_model": "best_cls.pt",
        "detection_classes": len(engine.detection_classes),
        "classification_classes": len(engine.classification_classes),
    }


@app.get("/symbols")
def symbols():
    return {
        "symbols": {
            name: meaning
            for name, meaning in engine.meaning.items()
            if not name.startswith("_")
        },
        "plastic": engine.meaning.get("_plastic", {}),
    }


@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    conf: float = Form(0.25),
    force_plastic: bool = Form(False),
):
    if conf < 0.1 or conf > 0.9:
        raise HTTPException(status_code=422, detail="conf harus berada di antara 0.1 dan 0.9.")
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="File harus berupa gambar.")

    try:
        image_bytes = await file.read()
        return engine.predict(image_bytes, conf=conf, force_plastic=force_plastic)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Inference gagal: {error}") from error
