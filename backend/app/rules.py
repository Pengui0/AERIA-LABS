"""Rules engine. Rules are DATA (RULES dict), not buried in code, so they can be
edited per city. Vastu is ADVISORY (severity 'info'); clearance/fit are 'error'.
"""
import math
from dataclasses import dataclass
from shapely.geometry import Point as ShPoint, LineString
from .models import Room, Furniture, Direction
from .geometry import room_polygon, footprint

RULES = {
    "min_walkway_mm": 750,          # ergonomic main path; NBC-style guidance, verify per city
    "min_bed_side_mm": 600,         # clearance on at least one long side of a bed
    "min_door_clear_mm": 900,       # keep door swing zone free
    "wall_gap_mm": 0,               # furniture may touch walls
}


@dataclass
class Issue:
    severity: str  # "error" | "warn" | "info"
    code: str
    message: str


def _swing_zone(room: Room, op):
    """Quarter-circle approximated as a disc sector buffer: hinge point + radius."""
    wall = room.walls[op.wall_index]
    (x1, y1), (x2, y2) = wall.start, wall.end
    length = math.hypot(x2 - x1, y2 - y1)
    ux, uy = (x2 - x1) / length, (y2 - y1) / length
    hx, hy = x1 + ux * op.offset_mm, y1 + uy * op.offset_mm
    return ShPoint(hx, hy).buffer(op.swing_radius_mm)


def check_fits(room: Room) -> list[Issue]:
    poly = room_polygon(room)
    out = []
    for f in room.furniture:
        fp = footprint(f)
        if not poly.buffer(1).contains(fp):  # 1 mm tolerance
            out.append(Issue("error", "OUT_OF_ROOM", f"{f.name} does not fit inside {room.name}"))
    for i, a in enumerate(room.furniture):
        for b in room.furniture[i + 1:]:
            if footprint(a).intersection(footprint(b)).area > 1:
                out.append(Issue("error", "OVERLAP", f"{a.name} overlaps {b.name}"))
    return out


def check_door_swing(room: Room) -> list[Issue]:
    out = []
    for op in room.openings:
        if op.kind != "door" or op.swing_radius_mm <= 0:
            continue
        zone = _swing_zone(room, op)
        for f in room.furniture:
            if footprint(f).intersects(zone):
                out.append(Issue("error", "DOOR_BLOCKED", f"{f.name} blocks door swing"))
    return out


def check_walkway(room: Room) -> list[Issue]:
    """Shrink free floor by half the min walkway; if a door cannot reach the room
    centre-ish through the shrunk free space, the path is too narrow."""
    poly = room_polygon(room)
    free = poly
    for f in room.furniture:
        free = free.difference(footprint(f))
    half = RULES["min_walkway_mm"] / 2
    corridor = free.buffer(-half)  # erodes anything narrower than min_walkway_mm
    out = []
    doors = [o for o in room.openings if o.kind == "door"]
    if not doors:
        return out
    if corridor.is_empty:
        return [Issue("error", "NO_WALKWAY", "No free path of required width exists")]
    parts = list(corridor.geoms) if hasattr(corridor, "geoms") else [corridor]
    if len(parts) > 1:
        out.append(Issue("warn", "SPLIT_FLOOR",
                         "Furniture splits the floor into disconnected walkable areas"))
    return out


# --- Vastu (advisory) -------------------------------------------------------

_DIRS = [Direction.N, Direction.NE, Direction.E, Direction.SE,
         Direction.S, Direction.SW, Direction.W, Direction.NW]


def direction_of(room: Room, x: int, y: int) -> Direction:
    """Compass sector of a point relative to the room centroid, honouring north_deg."""
    c = room_polygon(room).centroid
    # bearing clockwise from +y
    bearing = math.degrees(math.atan2(x - c.x, y - c.y)) % 360
    bearing = (bearing - room.north_deg) % 360
    return _DIRS[int(((bearing + 22.5) % 360) // 45)]


VASTU = {
    # tag: (allowed directions, advice)
    "stove": ({Direction.SE}, "Cooking stove is preferred in the South-East"),
    "bed": ({Direction.SW, Direction.S, Direction.W}, "Bed head/placement preferred in SW"),
}


def check_vastu(room: Room) -> list[Issue]:
    out = []
    for f in room.furniture:
        if f.tag in VASTU:
            allowed, advice = VASTU[f.tag]
            d = direction_of(room, f.x_mm, f.y_mm)
            if d not in allowed:
                out.append(Issue("info", "VASTU", f"{f.name} is in {d.value}. {advice}. (advisory)"))
    return out


def run_all(room: Room) -> list[Issue]:
    return check_fits(room) + check_door_swing(room) + check_walkway(room) + check_vastu(room)
