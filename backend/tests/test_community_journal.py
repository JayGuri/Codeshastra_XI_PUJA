from io import BytesIO

from PIL import Image

from tests.conftest import other_client, register


def _publish(client, trip_id, capacity=2):
    r = client.post("/api/community", json={"trip_id": trip_id, "title": "Jaipur with friends",
                                            "description": "Forts, food and good company.",
                                            "capacity": capacity, "price_per_person": 12000})
    assert r.status_code == 201, r.text
    return r.json()


def test_publish_browse_join_full_leave_clone(app, client, ready_trip):
    listing = _publish(client, ready_trip["id"], capacity=2)
    assert listing["seats_taken"] == 1 and listing["is_organizer"] and listing["status"] == "open"
    assert client.post("/api/community", json={"trip_id": ready_trip["id"], "title": "again",
                                               "description": "duplicate listing", "capacity": 3,
                                               "price_per_person": 1}).status_code == 409
    with other_client(app) as b, other_client(app) as c:
        register(b, email="b@example.com", name="Bina")
        register(c, email="c@example.com", name="Chetan")
        page = b.get("/api/community", params={"q": "jaipur", "group_type": "couple"}).json()
        assert page["total"] == 1 and not page["items"][0]["joined"]
        assert b.get("/api/community", params={"group_type": "family"}).json()["total"] == 0
        joined = b.post(f"/api/community/{listing['id']}/join").json()
        assert joined["joined"] and joined["status"] == "full" and joined["members"] is None
        assert c.post(f"/api/community/{listing['id']}/join").status_code == 409
        assert [m["name"] for m in client.get(f"/api/community/{listing['id']}").json()["members"]] == ["Bina"]
        assert b.delete(f"/api/community/{listing['id']}/join").json()["seats_taken"] == 1
        assert c.post(f"/api/community/{listing['id']}/join").status_code == 200
        assert b.delete(f"/api/community/{listing['id']}").status_code == 403
        clone = b.post(f"/api/community/{listing['id']}/clone").json()
        assert clone["status"] == "ready" and clone["itinerary"]["days"] == ready_trip["itinerary"]["days"]
        assert len(b.get("/api/trips").json()) == 1
    assert client.delete(f"/api/community/{listing['id']}").status_code == 204


def _png(size=(40, 30)):
    buf = BytesIO()
    Image.new("RGB", size, "orange").save(buf, "PNG")
    return buf.getvalue()


def test_journal_entries_and_photos(app, client, ready_trip, settings):
    tid = ready_trip["id"]
    entry = client.post(f"/api/trips/{tid}/journal", json={"place_name": "Amber Fort", "note": "Sunrise!",
                                                           "visited_on": ready_trip["start_date"]}).json()
    assert entry["location"] is not None
    up = client.post(f"/api/journal/{entry['id']}/photos", files={"file": ("a.png", _png(), "image/png")})
    assert up.status_code == 201, up.text
    photo = up.json()
    assert (photo["width"], photo["height"]) == (40, 30)
    img = client.get(photo["url"])
    assert img.status_code == 200 and img.headers["content-type"] == "image/webp"
    files = list(settings.upload_dir.iterdir())
    assert len(files) == 1

    bad = client.post(f"/api/journal/{entry['id']}/photos", files={"file": ("x.png", b"<svg/>", "image/png")})
    assert bad.status_code == 415
    settings.max_photo_bytes = 10
    assert client.post(f"/api/journal/{entry['id']}/photos",
                       files={"file": ("a.png", _png(), "image/png")}).status_code == 413

    with other_client(app) as b:
        register(b, email="b@example.com")
        assert b.get(photo["url"]).status_code == 404
        assert b.get(f"/api/trips/{tid}/journal").status_code == 404
        assert b.patch(f"/api/journal/{entry['id']}", json={"note": "x"}).status_code == 404

    assert client.patch(f"/api/journal/{entry['id']}", json={"note": "Golden light"}).json()["note"] == "Golden light"
    assert client.delete(f"/api/trips/{tid}").status_code == 204
    assert list(settings.upload_dir.iterdir()) == []  # files removed with the trip
