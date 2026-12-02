import math
from typing import Optional

from app.models.user import User


VEHICLE_RATES = {
    "auto": {"per_km": 12.0, "min_fare": 150.0, "max_kg": 300.0},
    "tata_ace": {"per_km": 22.0, "min_fare": 350.0, "max_kg": 1500.0},
    "mini_truck": {"per_km": 35.0, "min_fare": 600.0, "max_kg": 10000.0},
}


def haversine_km(
    lat1: Optional[float],
    lon1: Optional[float],
    lat2: Optional[float],
    lon2: Optional[float],
) -> Optional[float]:
    """Calculate great-circle distance in kilometers between two GPS points."""
    if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
        return None

    radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(radius_km * c, 1)


def compute_user_distance_km(origin: User, destination: User) -> float:
    """Calculate GPS distance between two users with district/state fallback."""
    direct = haversine_km(origin.latitude, origin.longitude, destination.latitude, destination.longitude)
    if direct is not None:
        return max(direct, 1.0)
    if origin.district.strip().lower() == destination.district.strip().lower():
        return 10.0
    if origin.state.strip().lower() == destination.state.strip().lower():
        return 45.0
    return 120.0


def estimate_transport_cost(distance_km: float, vehicle_type: str) -> float:
    """Compute transparent logistics fare based on distance and vehicle tier."""
    rate = VEHICLE_RATES.get(vehicle_type)
    if not rate:
        raise ValueError(f"Unsupported vehicle_type: {vehicle_type}")
    fare = round(distance_km * rate["per_km"], 2)
    return max(rate["min_fare"], fare)
