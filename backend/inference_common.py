def symbol_name(class_name: str) -> str:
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


def symbol_category(class_name: str) -> str:
    if class_name.startswith("care_"):
        return "Laundry & Clothing Care"
    if class_name in {"fragile", "handle_with_care", "keep_dry", "this_side_up", "flammable"}:
        return "Packaging & Handling"
    if class_name in {"cruelty_free", "pao"}:
        return "Skincare & Cosmetics"
    if class_name in {"recycle", "green_dot"}:
        return "Recycling"
    return "Unknown"
