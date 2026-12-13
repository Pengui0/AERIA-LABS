"""DXF export (units = millimetres). Layers keep contractors sane."""
import ezdxf
from ezdxf import units
from .models import Room
from .geometry import footprint


def export_dxf(room: Room, path: str) -> None:
    doc = ezdxf.new("R2010")
    doc.units = units.MM
    for name, color in [("WALLS", 7), ("OPENINGS", 3), ("FURNITURE", 5), ("TEXT", 2)]:
        doc.layers.add(name, color=color)
    msp = doc.modelspace()

    msp.add_lwpolyline(room.corners, close=True, dxfattribs={"layer": "WALLS"})
    for op in room.openings:
        w = room.walls[op.wall_index]
        (x1, y1), (x2, y2) = w.start, w.end
        n = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
        ux, uy = (x2 - x1) / n, (y2 - y1) / n
        a = (x1 + ux * op.offset_mm, y1 + uy * op.offset_mm)
        b = (a[0] + ux * op.width_mm, a[1] + uy * op.width_mm)
        msp.add_line(a, b, dxfattribs={"layer": "OPENINGS"})
    for f in room.furniture:
        pts = list(footprint(f).exterior.coords)[:-1]
        msp.add_lwpolyline(pts, close=True, dxfattribs={"layer": "FURNITURE"})
        msp.add_text(f.name, height=80,
                     dxfattribs={"layer": "TEXT", "insert": (f.x_mm, f.y_mm)})
    doc.saveas(path)
