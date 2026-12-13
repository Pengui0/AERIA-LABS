"""FastAPI entrypoint wrapping scanplan-core rules, BOQ, and DXF export."""
from dataclasses import asdict
import os
from pathlib import Path
import re
import tempfile
from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from app.boq import build_boq
from app.dxf_export import export_dxf
from app.models import Room
from app.rules import run_all


class IssueOut(BaseModel):
    severity: str
    code: str
    message: str


class BoqLineOut(BaseModel):
    sku: str
    name: str
    qty: int
    unit_inr: int
    total_inr: int


class BoqOut(BaseModel):
    lines: list[BoqLineOut]
    grand_total_inr: int


class CheckResponse(BaseModel):
    issues: list[IssueOut]
    boq: BoqOut


app = FastAPI(title="ScanPlan Core API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


def _validate_room_geometry(room: Room) -> None:
    if len(room.corners) < 3:
        raise HTTPException(
            status_code=422,
            detail="Room requires at least 3 corner points.",
        )
    for idx, op in enumerate(room.openings):
        if op.wall_index < 0 or op.wall_index >= len(room.walls):
            raise HTTPException(
                status_code=422,
                detail=f"Opening {idx} references invalid wall_index {op.wall_index}.",
            )
        wall = room.walls[op.wall_index]
        if wall.start == wall.end:
            raise HTTPException(
                status_code=422,
                detail=f"Wall {op.wall_index} has zero length.",
            )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/check", response_model=CheckResponse)
def check_room(room: Room) -> CheckResponse:
    _validate_room_geometry(room)
    issues = [IssueOut(**asdict(issue)) for issue in run_all(room)]
    boq_data = build_boq(room)
    return CheckResponse(issues=issues, boq=BoqOut(**boq_data))


@app.post("/export/dxf")
def export_room_dxf(room: Room) -> Response:
    _validate_room_geometry(room)
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "_", room.name).strip("_") or "plan"

    fd, tmp_path = tempfile.mkstemp(suffix=".dxf")
    os.close(fd)
    try:
        export_dxf(room, tmp_path)
        dxf_bytes = Path(tmp_path).read_bytes()
    finally:
        Path(tmp_path).unlink(missing_ok=True)

    return Response(
        content=dxf_bytes,
        media_type="application/dxf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.dxf"',
        },
    )
