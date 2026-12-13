import ezdxf
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def _sample_room(bed_x: int = 2000, bed_y: int = 3000) -> dict:
    corners = [[0, 0], [3600, 0], [3600, 4200], [0, 4200]]
    walls = [
        {"start": corners[i], "end": corners[(i + 1) % 4], "thickness_mm": 115}
        for i in range(4)
    ]
    return {
        "name": "Bedroom 1",
        "kind": "bedroom",
        "corners": corners,
        "walls": walls,
        "openings": [
            {
                "kind": "door",
                "wall_index": 0,
                "offset_mm": 2500,
                "width_mm": 900,
                "swing_radius_mm": 900,
                "swing_inward": True,
            }
        ],
        "furniture": [
            {
                "sku": "BED-Q",
                "name": "Queen Bed",
                "width_mm": 1600,
                "depth_mm": 2000,
                "height_mm": 500,
                "price_inr": 28000,
                "x_mm": bed_x,
                "y_mm": bed_y,
                "rotation_deg": 0,
                "tag": "bed",
            }
        ],
        "north_deg": 0.0,
    }


def test_check_ok_and_boq():
    res = client.post(
        "/check",
        json=_sample_room(bed_x=1000, bed_y=1900),
        headers={"Origin": "http://localhost:3000"},
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"
    data = res.json()
    codes = {issue["code"] for issue in data["issues"]}
    assert "OUT_OF_ROOM" not in codes
    assert "DOOR_BLOCKED" not in codes
    assert data["boq"]["grand_total_inr"] == 28000


def test_check_flags_door_blocked_and_out_of_room():
    res = client.post("/check", json=_sample_room(bed_x=2900, bed_y=1000))
    assert res.status_code == 200
    codes = {issue["code"] for issue in res.json()["issues"]}
    assert "OUT_OF_ROOM" in codes
    assert "DOOR_BLOCKED" in codes


def test_check_rejects_invalid_geometry():
    bad = _sample_room()
    bad["corners"] = [[0, 0], [3600, 0]]
    res = client.post("/check", json=bad)
    assert res.status_code == 422


def test_export_dxf(tmp_path):
    res = client.post(
        "/export/dxf",
        json=_sample_room(bed_x=1000, bed_y=3000),
        headers={"Origin": "http://localhost:3000"},
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "application/dxf" in res.headers["content-type"]
    assert 'filename="Bedroom_1.dxf"' in res.headers["content-disposition"]

    dxf_path = tmp_path / "exported.dxf"
    dxf_path.write_bytes(res.content)
    doc = ezdxf.readfile(dxf_path)
    assert len(doc.modelspace().query("LWPOLYLINE")) == 2
    assert "WALLS" in doc.layers
    assert "FURNITURE" in doc.layers
