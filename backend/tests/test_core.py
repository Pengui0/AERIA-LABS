import ezdxf
from app.models import Room, Wall, Opening, Furniture
from app.geometry import mm_per_px, px_to_mm, room_area_sqm
from app.rules import run_all, direction_of
from app.boq import build_boq
from app.dxf_export import export_dxf

# 3000 x 4000 mm bedroom, door on the bottom wall near the left corner
CORNERS = [(0, 0), (3000, 0), (3000, 4000), (0, 4000)]
WALLS = [Wall(start=CORNERS[i], end=CORNERS[(i + 1) % 4]) for i in range(4)]
DOOR = Opening(kind="door", wall_index=0, offset_mm=200, width_mm=900, swing_radius_mm=900)


def room(furn):
    return Room(name="Bed1", kind="bedroom", corners=CORNERS, walls=WALLS,
                openings=[DOOR], furniture=furn)


def bed(x, y, **kw):
    return Furniture(sku="BED-Q", name="Queen bed", width_mm=1600, depth_mm=2000,
                     price_inr=25000, x_mm=x, y_mm=y, tag="bed", **kw)


def test_scale():
    s = mm_per_px(297, 180)          # A4 long edge = 180 px
    assert px_to_mm(900, s) == 1485


def test_area():
    assert room_area_sqm(room([])) == 12.0


def test_fits_ok():
    codes = {i.code for i in run_all(room([bed(2000, 3000)]))}
    assert "OUT_OF_ROOM" not in codes and "DOOR_BLOCKED" not in codes


def test_out_of_room():
    codes = {i.code for i in run_all(room([bed(2900, 3000)]))}
    assert "OUT_OF_ROOM" in codes


def test_door_blocked():
    codes = {i.code for i in run_all(room([bed(800, 1000)]))}
    assert "DOOR_BLOCKED" in codes


def test_overlap():
    codes = {i.code for i in run_all(room([bed(1800, 2500), bed(1900, 2600)]))}
    assert "OVERLAP" in codes


def test_vastu_direction():
    r = room([])
    assert direction_of(r, 2800, 3800).value == "NE"
    assert direction_of(r, 200, 200).value == "SW"


def test_boq():
    b = build_boq(room([bed(2000, 3000), bed(2000, 1000)]))
    assert b["grand_total_inr"] == 50000 and b["lines"][0]["qty"] == 2


def test_dxf(tmp_path):
    p = tmp_path / "plan.dxf"
    export_dxf(room([bed(2000, 3000)]), str(p))
    doc = ezdxf.readfile(p)
    assert len(doc.modelspace().query("LWPOLYLINE")) == 2
