"""Bill of quantities: group furniture by SKU, total in INR."""
from collections import Counter
from .models import Room


def build_boq(room: Room) -> dict:
    counts = Counter(f.sku for f in room.furniture)
    by_sku = {f.sku: f for f in room.furniture}
    lines = [{"sku": s, "name": by_sku[s].name, "qty": q,
              "unit_inr": by_sku[s].price_inr, "total_inr": q * by_sku[s].price_inr}
             for s, q in counts.items()]
    return {"lines": lines, "grand_total_inr": sum(l["total_inr"] for l in lines)}
