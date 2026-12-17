from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends

from app.core.deps import get_current_user, get_db

router = APIRouter(prefix="/api", tags=["stats"])


def _open_decisions(state: dict) -> int:
    """Feature proposals on this run that are still waiting on the user, straight from the run's record."""
    return sum(1 for e in (state.get("feature_edits") or []) if e.get("status") in ("proposed", "applying"))


def _day(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).date()


@router.get("/stats")
async def stats(db=Depends(get_db), user=Depends(get_current_user)):
    uid = str(user["_id"])
    projects = await db.projects.count_documents({"user_id": uid})
    runs = [r async for r in db.runs.find({"user_id": uid}).sort("created_at", -1).limit(500)]
    scores = [r["state"]["readiness"]["total"] for r in runs if ((r.get("state") or {}).get("readiness"))]
    # Everything below is a count of the user's own run records - never an invented figure.
    status_counts = dict(Counter(r["status"] for r in runs))
    awaiting = status_counts.get("awaiting_approval", 0)
    decisions = sum(_open_decisions(r.get("state") or {}) for r in runs)
    today = datetime.now(timezone.utc).date()
    day_counts = Counter(_day(r.get("created_at")) for r in runs)
    activity = [{"day": d.isoformat(), "label": d.strftime("%a"), "runs": day_counts.get(d, 0)}
                for d in (today - timedelta(days=i) for i in range(6, -1, -1))]
    notices = []
    for r in runs:
        state = r.get("state") or {}
        reason = ("Ready for your approval" if r["status"] == "awaiting_approval"
                  else f"{_open_decisions(state)} feature proposal(s) awaiting your decision"
                  if _open_decisions(state) else "")
        if not reason:
            continue
        notices.append({"id": str(r["_id"]), "project_id": r.get("project_id", ""), "idea": r["idea"],
                        "status": r["status"], "reason": reason, "created_at": r["created_at"].isoformat()})
        if len(notices) >= 8:
            break
    return {
        "projects": projects,
        "runs": len(runs),
        "deployed": status_counts.get("deployed", 0),
        "tokens": sum(r.get("tokens_used", 0) for r in runs),
        "avg_readiness": round(sum(scores) / len(scores)) if scores else None,
        "status_counts": status_counts,
        "awaiting": awaiting,
        "decisions": decisions,
        "needs_attention": awaiting + decisions,
        "activity": activity,
        "readiness_buckets": {"high": sum(1 for s in scores if s >= 80),
                              "mid": sum(1 for s in scores if 50 <= s < 80),
                              "low": sum(1 for s in scores if s < 50)},
        "notifications": notices,
        # Feature work, counted out of the run's own record. Deliberately not a claim about liveness:
        # whether a page still carries its panels needs the stored page, so no field here implies it -
        # the workspace's Feature studio reads that from the page and says so.
        "recent_runs": [{
            "id": str(r["_id"]), "project_id": r["project_id"], "idea": r["idea"], "status": r["status"],
            "score": ((r.get("state") or {}).get("readiness") or {}).get("total"),
            "created_at": r["created_at"].isoformat(),
            "feature_asked": len((((r.get("state") or {}).get("spec") or {}).get("feature_keys")) or []),
            "feature_open": sum(1 for e in ((r.get("state") or {}).get("feature_edits") or [])
                                if e.get("status") in ("proposed", "applying")),
            "feature_built": sum(1 for e in ((r.get("state") or {}).get("feature_edits") or [])
                                 if e.get("status") == "applied"),
        } for r in runs[:8]],
    }