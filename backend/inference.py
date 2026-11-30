import base64
import json
import threading
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from ultralytics import YOLO


BACKEND_DIR = Path(__file__).resolve().parent
MODELS_DIR = BACKEND_DIR / "models"
MEANING_PATH = BACKEND_DIR / "data" / "meaning.json"
DETECTION_MODEL_PATH = MODELS_DIR / "best_det.pt"
CLASSIFICATION_MODEL_PATH = MODELS_DIR / "best_cls.pt"


class LabelensInference:
    def __init__(self) -> None:
        with MEANING_PATH.open("r", encoding="utf-8") as meaning_file:
            self.meaning = json.load(meaning_file)

        self.detector = YOLO(str(DETECTION_MODEL_PATH))
        self.classifier = YOLO(str(CLASSIFICATION_MODEL_PATH))
        self._lock = threading.Lock()

    @property
    def detection_classes(self) -> dict[int, str]:
        return {int(index): str(name) for index, name in self.detector.names.items()}

    @property
    def classification_classes(self) -> dict[int, str]:
        return {int(index): str(name) for index, name in self.classifier.names.items()}

    def decode_image(self, image_bytes: bytes) -> np.ndarray:
        if not image_bytes:
            raise ValueError("Gambar kosong.")
        if len(image_bytes) > 10 * 1024 * 1024:
            raise ValueError("Ukuran gambar maksimal adalah 10 MB.")

        pixels = np.frombuffer(image_bytes, dtype=np.uint8)
        image = cv2.imdecode(pixels, cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("Format gambar tidak valid.")
        if max(image.shape[:2]) > 10000:
            raise ValueError("Dimensi gambar terlalu besar.")
        return image

    def classify(self, bgr: np.ndarray, k: int) -> list[dict[str, Any]]:
        result = self.classifier.predict(bgr, imgsz=224, verbose=False)[0]
        count = min(k, len(result.probs.top5))
        ids = result.probs.top5[:count]
        confidences = result.probs.top5conf.tolist()[:count]
        plastic_meanings = self.meaning.get("_plastic", {})

        predictions = []
        for class_id, confidence in zip(ids, confidences):
            class_name = str(result.names[int(class_id)])
            predictions.append({
                "class": class_name,
                "confidence": float(confidence),
                "meaning": plastic_meanings.get(class_name, class_name),
            })
        return predictions

    def predict(self, image_bytes: bytes, conf: float = 0.25, force_plastic: bool = False) -> dict[str, Any]:
        bgr = self.decode_image(image_bytes)

        with self._lock:
            if force_plastic:
                whole_image_predictions = self.classify(bgr, k=3)
                annotated = bgr
                mode = "plastic"
                detections = []
            else:
                result = self.detector.predict(bgr, imgsz=960, conf=conf, verbose=False)[0]
                detections = []
                annotated = result.plot()

                for box in result.boxes:
                    name = str(result.names[int(box.cls)])
                    x1, y1, x2, y2 = [int(value) for value in box.xyxy[0].tolist()]
                    detection = {
                        "class": name,
                        "name": self._symbol_name(name),
                        "category": self._symbol_category(name),
                        "confidence": float(box.conf),
                        "meaning": self.meaning.get(name, name),
                        "bbox": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                        "plastic": None,
                    }

                    if name == "recycle":
                        crop = bgr[max(y1, 0):y2, max(x1, 0):x2]
                        if crop.size:
                            plastic = self.classify(crop, k=1)
                            detection["plastic"] = plastic[0] if plastic else None

                    detections.append(detection)

                mode = "detection"
                whole_image_predictions = (
                    self.classify(bgr, k=3) if not detections else []
                )

        encoded = cv2.imencode(".jpg", annotated)[1]
        base64_image = base64.b64encode(encoded.tobytes()).decode("ascii")

        return {
            "success": True,
            "mode": mode,
            "total_detections": len(detections),
            "detections": detections,
            "plastic_predictions": whole_image_predictions,
            "annotated_image": f"data:image/jpeg;base64,{base64_image}",
        }

    def _symbol_name(self, class_name: str) -> str:
        names = {
            "care_wash_30C": "Cuci Mesin Maksimal 30°C",
            "care_wash_40C": "Cuci Mesin Maksimal 40°C",
            "care_wash_hot": "Cuci Mesin Suhu Tinggi",
            "care_wash_machine": "Cuci Mesin",
            "care_hand_wash": "Cuci Tangan",
            "care_do_not_wash": "Jangan Dicuci",
            "care_bleach_ok": "Pemutih Diperbolehkan",
            "care_do_not_bleach": "Jangan Diputihkan",
            "care_tumble_dry": "Boleh Dikeringkan dengan Mesin",
            "care_do_not_tumble_dry": "Jangan Pakai Pengering Mesin",
            "care_natural_dry": "Pengeringan Alami",
            "care_iron": "Boleh Disetrika",
            "care_do_not_iron": "Jangan Disetrika",
            "care_dry_clean": "Boleh Dry Clean",
            "care_do_not_dry_clean": "Jangan Dry Clean",
            "fragile": "Barang Pecah Belah",
            "handle_with_care": "Tangani dengan Hati-hati",
            "keep_dry": "Jaga Tetap Kering",
            "this_side_up": "Sisi Ini ke Atas",
            "flammable": "Mudah Terbakar",
            "cruelty_free": "Cruelty Free",
            "pao": "Period After Opening",
            "recycle": "Recycling Symbol",
            "green_dot": "Green Dot",
        }
        return names.get(class_name, class_name)

    def _symbol_category(self, class_name: str) -> str:
        if class_name.startswith("care_"):
            return "Laundry & Clothing Care"
        if class_name in {"fragile", "handle_with_care", "keep_dry", "this_side_up", "flammable"}:
            return "Packaging & Handling"
        if class_name in {"cruelty_free", "pao"}:
            return "Skincare & Cosmetics"
        if class_name in {"recycle", "green_dot"}:
            return "Recycling"
        return "Unknown"
