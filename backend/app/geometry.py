"""Geometry helpers: scale calibration, footprints, room polygon."""
from shapely.geometry import Polygon, box
from shapely import affinity
from .models import Furniture, Room

A4_LONG_MM = 297


def mm_per_px(ref_len_mm: float, ref_len_px: float) -> float:
    """Scale from a reference object lying IN THE SAME PLANE as what you measure.
    Breaks if the thing measured is nearer/farther from the camera than the
    reference (perspective). Rectify the floor plane first, then use this.
    """
    if ref_len_px <= 0:
        raise ValueError("reference length in px must be > 0")
    return ref_len_mm / ref_len_px


def px_to_mm(length_px: float, scale: float) -> int:
    return round(length_px * scale)


def room_polygon(room: Room) -> Polygon:
    return Polygon(room.corners)


def room_area_sqm(room: Room) -> float:
    return room_polygon(room).area / 1_000_000


def footprint(f: Furniture) -> Polygon:
    """Rotated rectangle of the furniture on the floor."""
    rect = box(f.x_mm - f.width_mm / 2, f.y_mm - f.depth_mm / 2,
               f.x_mm + f.width_mm / 2, f.y_mm + f.depth_mm / 2)
    return affinity.rotate(rect, f.rotation_deg, origin=(f.x_mm, f.y_mm))
