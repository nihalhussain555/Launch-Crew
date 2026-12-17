"""Project rename and duplicate — the two card actions the Projects page and workspace Settings tab use.

Both must be local to the owner and must leave the generated work untouched: renaming is only a display
name, duplicating copies the brief into a fresh project with no run history of its own.
"""
import pytest
from fastapi.testclient import TestClient

from app.api import routes_auth
from app.main import app
from app.tools import browser_checks
from tests.conftest import GOOD_CHECKS


@pytest.fixture
def client(monkeypatch):
    async def fake(html):
        return GOOD_CHECKS, {"desktop": b"d", "mobile": b"m"}
    monkeypatch.setattr(browser_checks, "run_checks", fake)
    routes_auth._auth_limiter._hits.clear()
    with TestClient(app) as c:
        yield c
    routes_auth._auth_limiter._hits.clear()


@pytest.fixture
def auth(client):
    r = client.post("/api/auth/register", json={"email": "manage@example.com",
                                                "password": "supersecret1", "name": "Manager"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def make_project(client, headers):
    r = client.post("/api/projects", headers=headers,
                    json={"idea": "A booking tool for dog groomers",
                          "spec": {"business_type": "other", "style": "saas"}})
    assert r.status_code == 201, r.text
    return r.json()


def test_rename_changes_the_name_and_nothing_else(client, auth):
    p = make_project(client, auth)
    rid = client.post(f"/api/projects/{p['id']}/runs", headers=auth).json()["id"]

    r = client.patch(f"/api/projects/{p['id']}", headers=auth, json={"name": "Groomly"})
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "Groomly"
    assert r.json()["idea"] == p["idea"]
    assert r.json()["spec"] == p["spec"]

    # it persists on a fresh read and in the list
    assert client.get(f"/api/projects/{p['id']}", headers=auth).json()["name"] == "Groomly"
    assert [x["name"] for x in client.get("/api/projects", headers=auth).json()] == ["Groomly"]
    # the run it already had is untouched by the rename
    assert [x["id"] for x in client.get(f"/api/projects/{p['id']}", headers=auth).json()["runs"]] == [rid]


@pytest.mark.parametrize("bad_name", ["", "   "])
def test_a_blank_name_is_refused(client, auth, bad_name):
    p = make_project(client, auth)
    assert client.patch(f"/api/projects/{p['id']}", headers=auth, json={"name": bad_name}).status_code == 422
    assert client.get(f"/api/projects/{p['id']}", headers=auth).json()["name"] == p["name"]


def test_duplicate_copies_the_brief_without_the_runs(client, auth):
    p = make_project(client, auth)
    client.post(f"/api/projects/{p['id']}/runs", headers=auth)  # original gets one run

    r = client.post(f"/api/projects/{p['id']}/duplicate", headers=auth)
    assert r.status_code == 201, r.text
    copy = r.json()
    assert copy["id"] != p["id"]
    assert copy["name"] == f"{p['name']} (copy)"
    assert copy["idea"] == p["idea"]
    assert copy["spec"] == p["spec"]
    assert copy["runs"] == []                      # a duplicate starts its own history


def test_a_duplicate_generates_from_the_same_brief(client, auth):
    p = make_project(client, auth)
    cid = client.post(f"/api/projects/{p['id']}/duplicate", headers=auth).json()["id"]
    rid = client.post(f"/api/projects/{cid}/runs", headers=auth).json()["id"]
    run = client.get(f"/api/runs/{rid}", headers=auth).json()
    assert run["project_id"] == cid
    assert run["spec"]["style"] == "saas"


def test_another_users_project_is_not_renameable_or_duplicateable(client, auth):
    p = make_project(client, auth)
    other = client.post("/api/auth/register", json={"email": "intruder@example.com",
                                                   "password": "supersecret1"}).json()
    h = {"Authorization": f"Bearer {other['access_token']}"}
    assert client.patch(f"/api/projects/{p['id']}", headers=h, json={"name": "Hijacked"}).status_code == 404
    assert client.post(f"/api/projects/{p['id']}/duplicate", headers=h).status_code == 404
