"""The dashboard's aggregate fields: every number is a count of the user's own run records, nothing invented.

The stats route now also returns the pieces the premium dashboard and the notification bell draw from -
status tally, a 7-day activity series, readiness buckets and an actionable-notifications list. Each one has
to be derived from the run documents, scoped to the caller, and must not claim a decision that isn't there.
"""
from datetime import datetime, timedelta, timezone

import pytest
from bson import ObjectId

from app.api.routes_stats import stats
from app.db.mongo import create_client
from tests.conftest import make_settings


def _run(uid, status, *, created_at, readiness=None, feature_edits=None, tokens=0, idea="Idea"):
    state = {}
    if readiness is not None:
        state["readiness"] = {"total": readiness}
    if feature_edits is not None:
        state["feature_edits"] = feature_edits
    return {"project_id": "p1", "user_id": uid, "idea": idea, "spec": {}, "status": status,
            "state": state, "tokens_used": tokens, "steps": 1, "event_seq": 0, "error": None,
            "created_at": created_at, "updated_at": created_at}


@pytest.fixture
def db(tmp_path):
    s = make_settings(storage_dir=str(tmp_path))
    return create_client(s)[s.mongo_db]


async def test_stats_aggregate_only_the_callers_own_runs(db):
    oid = ObjectId()
    uid = str(oid)
    other = str(ObjectId())
    now = datetime.now(timezone.utc)
    await db.runs.insert_many([
        _run(uid, "awaiting_approval", created_at=now, readiness=85),
        _run(uid, "running", created_at=now - timedelta(days=1), readiness=60,
             feature_edits=[{"status": "proposed"}, {"status": "applied"}]),
        _run(uid, "deployed", created_at=now - timedelta(days=2), readiness=40, tokens=1234),
        _run(uid, "failed", created_at=now),
        _run(other, "deployed", created_at=now, readiness=99, tokens=9999),   # must never leak in
    ])
    await db.projects.insert_many([
        {"user_id": uid, "idea": "a", "name": "A", "spec": {}, "created_at": now},
        {"user_id": other, "idea": "b", "name": "B", "spec": {}, "created_at": now},
    ])

    out = await stats(db=db, user={"_id": oid})

    assert out["runs"] == 4 and out["projects"] == 1
    assert out["deployed"] == 1
    assert out["tokens"] == 1234
    assert out["avg_readiness"] == round((85 + 60 + 40) / 3)
    assert out["status_counts"] == {"awaiting_approval": 1, "running": 1, "deployed": 1, "failed": 1}
    # "applied" is a settled decision, not an open one - only the proposed edit counts as needing attention.
    assert out["awaiting"] == 1 and out["decisions"] == 1 and out["needs_attention"] == 2
    assert out["readiness_buckets"] == {"high": 1, "mid": 1, "low": 1}

    assert len(out["activity"]) == 7
    assert sum(d["runs"] for d in out["activity"]) == 4
    assert out["activity"][-1]["runs"] == 2          # today: the awaiting run and the failed one
    assert out["activity"][-1]["day"] == now.date().isoformat()

    reasons = [n["reason"] for n in out["notifications"]]
    assert "Ready for your approval" in reasons
    assert any("feature proposal" in r for r in reasons)
    assert len(out["notifications"]) == 2            # failed and deployed runs ask for nothing


async def test_stats_is_all_zero_for_a_brand_new_account(db):
    out = await stats(db=db, user={"_id": ObjectId()})
    assert out["runs"] == 0 and out["avg_readiness"] is None
    assert out["status_counts"] == {} and out["needs_attention"] == 0
    assert out["notifications"] == []
    assert [d["runs"] for d in out["activity"]] == [0] * 7
