import asyncio
import os

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool


MAX_UPLOAD_BYTES = 10 * 1024 * 1024


def _create_engine():
    engine_name = os.getenv("INFERENCE_ENGINE", "local").strip().lower()
    if engine_name == "onnx":
        from inference_onnx import LabelensInference
    elif engine_name == "local":
        from inference import LabelensInference
    else:
        raise RuntimeError("INFERENCE_ENGINE harus bernilai 'local' atau 'onnx'.")
    return engine_name, LabelensInference()


INFERENCE_ENGINE, engine = _create_engine()
inference_semaphore = asyncio.Semaphore(1)

app = FastAPI(title="Labelens API", version="1.0.0")
allowed_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if allowed_origins == ["*"] else allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "name": "Labelens",
        "description": "Pengenalan simbol label dan kemasan melalui YOLO",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    onnx_selected = INFERENCE_ENGINE == "onnx"
    return {
        "status": "ok",
        "models_loaded": True,
        "detection_model": "best_det.onnx" if onnx_selected else "best_det.pt",
        "classification_model": "best_cls.onnx" if onnx_selected else "best_cls.pt",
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
        async with inference_semaphore:
            image_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
            if len(image_bytes) > MAX_UPLOAD_BYTES:
                raise HTTPException(status_code=413, detail="Ukuran gambar maksimal adalah 10 MB.")
            return await run_in_threadpool(
                engine.predict,
                image_bytes,
                conf=conf,
                force_plastic=force_plastic,
            )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Inference gagal: {error}") from error
    finally:
        await file.close()
