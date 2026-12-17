import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import Icon from "./Icon";
import { timeAgo } from "../utils";

/**
 * The bell is only as loud as the run records allow: it lists the runs that genuinely wait on the user -
 * one sitting at the approval gate, or one holding a feature proposal not yet decided. No count, no dot and
 * no row appears unless the backend derived it from an actual run, so an empty bell really means nothing needs you.
 */
export default function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const ref = useRef(null);
  const nav = useNavigate();

  const load = useCallback(() => { api.stats().then(setData).catch(() => {}); }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 45000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [load]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const items = data?.notifications || [];
  const count = data?.needs_attention || 0;
  const go = (id) => { setOpen(false); nav(`/runs/${id}`); };

  return (
    <div className="dropdown bell" ref={ref}>
      <button className="icon-btn bell-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu"
        aria-expanded={open} title="What needs you" aria-label={`Notifications${count ? `, ${count} needing attention` : ""}`}>
        <Icon name="bell" size={18} />
        {count > 0 && <span className="bell-badge" aria-hidden="true">{count > 9 ? "9+" : count}</span>}
      </button>
      {open && (
        <div className="dd-menu bell-menu" role="menu">
          <div className="dd-head"><strong>Needs your attention</strong></div>
          <div className="dd-sep" />
          {!data && <p className="dd-empty muted small">Checking your runs…</p>}
          {data && !items.length && <p className="dd-empty muted small">Nothing is waiting on you right now.</p>}
          {items.map((n) => (
            <button key={n.id} className="bell-item" role="menuitem" onClick={() => go(n.id)}>
              <span className={`bell-dot ${n.status === "awaiting_approval" ? "approve" : "decision"}`} aria-hidden="true" />
              <span className="bell-txt">
                <strong>{n.idea}</strong>
                <span className="muted small">{n.reason} · {timeAgo(n.created_at)}</span>
              </span>
              <Icon name="arrowRight" size={15} className="muted" />
            </button>
          ))}
          {!!items.length && <div className="dd-sep" />}
          <button className="dd-item" role="menuitem" onClick={() => { setOpen(false); nav("/projects"); }}>
            <Icon name="folder" size={16} /> All projects
          </button>
        </div>
      )}
    </div>
  );
}
