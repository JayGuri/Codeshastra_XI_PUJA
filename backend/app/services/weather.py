"""Daily weather from Open-Meteo: forecast when the trip is within 15 days, otherwise the same
dates one year earlier from the historical archive (labelled "historical")."""

import logging
from datetime import date, timedelta

import httpx

from ..config import Settings
from ..schemas import Weather

log = logging.getLogger("puja.weather")

WMO = {
    0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 61: "Light rain", 63: "Rain",
    65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow",
    75: "Heavy snow", 77: "Snow grains", 80: "Showers", 81: "Showers", 82: "Heavy showers",
    85: "Snow showers", 86: "Snow showers", 95: "Thunderstorms", 96: "Thunderstorms with hail",
    99: "Thunderstorms with hail",
}


async def daily_weather(
    http: httpx.AsyncClient, s: Settings, lat: float, lng: float, start: date, end: date,
    today: date | None = None,
) -> dict[date, Weather]:
    today = today or date.today()
    forecast = end <= today + timedelta(days=15) and start >= today
    shift = timedelta(0) if forecast else timedelta(days=364)  # 52 weeks keeps the weekday
    while not forecast and end - shift > today - timedelta(days=6):
        shift += timedelta(days=364)
    url = f"{s.open_meteo_url}/v1/forecast" if forecast else f"{s.open_meteo_archive_url}/v1/archive"
    params = {
        "latitude": lat, "longitude": lng, "timezone": "auto",
        "start_date": (start - shift).isoformat(), "end_date": (end - shift).isoformat(),
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
    }
    try:
        r = await http.get(url, params=params)
        r.raise_for_status()
        d = r.json()["daily"]
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        log.warning("open-meteo failed: %s", type(exc).__name__)
        return {}
    out = {}
    for i, day in enumerate(d["time"]):
        code = d["weather_code"][i]
        out[date.fromisoformat(day) + shift] = Weather(
            summary=WMO.get(code, "Mixed") if code is not None else "Unknown",
            temp_min_c=d["temperature_2m_min"][i],
            temp_max_c=d["temperature_2m_max"][i],
            precip_mm=d["precipitation_sum"][i],
            source="forecast" if forecast else "historical",
        )
    return out
