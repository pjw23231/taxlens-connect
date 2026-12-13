"""Small in-memory, write-once rendezvous for two encrypted session descriptions."""
import re
from threading import RLock
from time import monotonic


class Rendezvous:
    def __init__(self, *, clock=monotonic, capacity=128):
        self.clock = clock
        self.capacity = capacity
        self.rooms = {}
        self.lock = RLock()

    def exchange(self, item):
        if not isinstance(item, dict) or set(item) != {"room", "side", "sealed"}:
            return {"error": "invalid"}
        room, side, box = item["room"], item["side"], item["sealed"]
        if not isinstance(room, str) or not re.fullmatch("[a-f0-9]{64}", room):
            return {"error": "invalid"}
        if side not in ("desk", "phone") or not isinstance(box, str):
            return {"error": "invalid"}
        if box and (len(box) > 16384 or not re.fullmatch("[a-zA-Z0-9_-]{80,16384}", box)):
            return {"error": "invalid"}
        with self.lock:
            now = self.clock()
            for key in [k for k, v in self.rooms.items() if v["end"] <= now]:
                del self.rooms[key]
            row = self.rooms.get(room)
            if row is None:
                if side != "desk" or not box:
                    return {"room": room, "pending": True}
                if len(self.rooms) >= self.capacity:
                    return {"error": "busy"}
                row = self.rooms[room] = {"end": now + 900, "desk": box, "phone": ""}
            if box and row[side] and row[side] != box:
                return {"error": "paired"}
            if box and not row[side]:
                row[side] = box
                row["end"] = min(row["end"], now + 90)
            return {"room": room, "saved": bool(row[side]),
                    "peer": row["phone" if side == "desk" else "desk"]}
