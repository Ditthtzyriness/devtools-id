# Run: pip install httpx && BASE_URL=http://localhost:3000 python examples/python.py
import os
import httpx

BASE_URL = os.environ.get("BASE_URL", "http://localhost:3000")

with httpx.Client(base_url=BASE_URL, timeout=10) as client:
    holidays = client.get("/v1/id/holidays", params={"year": 2026, "type": "national"}).json()
    print(f"2026 national holidays: {holidays['count']}")

    terbilang = client.get("/v1/id/terbilang", params={"value": 125000, "currency": "idr"}).json()
    print(terbilang["words"])
