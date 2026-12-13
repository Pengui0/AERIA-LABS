"""Data models. RULE: every length is an integer in millimetres. Never mix units.
Coordinates: x to the right, y up (plan view), origin = any room corner.
"""
from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field

Point = tuple[int, int]  # (x_mm, y_mm)


class Direction(str, Enum):
    N = "N"; NE = "NE"; E = "E"; SE = "SE"
    S = "S"; SW = "SW"; W = "W"; NW = "NW"


class Wall(BaseModel):
    start: Point
    end: Point
    thickness_mm: int = 115  # typical Indian brick partition wall


class Opening(BaseModel):
    kind: str  # "door" | "window"
    wall_index: int
    offset_mm: int  # distance from wall start to opening start
    width_mm: int
    swing_radius_mm: int = 0  # doors only; 0 = no swing (sliding / window)
    swing_inward: bool = True


class Furniture(BaseModel):
    sku: str
    name: str
    width_mm: int
    depth_mm: int
    height_mm: int = 0
    price_inr: int = 0
    x_mm: int = 0  # centre of footprint
    y_mm: int = 0
    rotation_deg: int = 0  # multiples of 90 only (keeps maths exact)
    tag: str = ""  # e.g. "bed", "stove", "sofa" - used by Vastu rules


class Room(BaseModel):
    name: str
    kind: str  # "bedroom" | "kitchen" | "living" ...
    corners: list[Point]  # clockwise or anticlockwise, closed implicitly
    walls: list[Wall] = Field(default_factory=list)
    openings: list[Opening] = Field(default_factory=list)
    furniture: list[Furniture] = Field(default_factory=list)
    north_deg: float = 0.0  # angle of true North measured from +y, clockwise
