import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import EmptyState from "../components/EmptyState";
import IdeaForm from "../components/IdeaForm";
import Icon from "../components/Icon";
import ScoreRing from "../components/ScoreRing";
import StatusPill from "../components/StatusPill";
import { useStartRun } from "../hooks/useStartRun";
import { compact, timeAgo } from "../utils";

// Status -> a colour and a plain label, so the donut reads as the user's own run states, not invented buckets.
const STATUS_META = {
  deployed: { label: "Deployed", color: "var(--ok)" },
  awaiting_approval: { label: "Awaiting you", color: "var(--primary)" },
  deploying: { label: "Deploying", color: "var(--warn)" },
  running: { label: "Building", color: "var(--warn)" },
  queued: { label: "Queued", color: "var(--warn)" },
  failed: { label: "Failed", color: "var(--err)" },
  cancelled: { label: "Cancelled", color: "var(--muted)" },
};
const STATUS_ORDER = ["deployed", "awaiting_approval", "deploying", "running", "queued", "failed", "cancelled"];

function Stat({ icon, label, value, ctx }) {
  return (
    <div className="card stat">
      <span className="stat-icon" aria-hidden="true">{icon}</span>
      <div className="stat-body">
        <div className="stat-num">{value}</div>
        <div className="muted small">{label}</div>
        {ctx && <div className="stat-ctx muted small">{ctx}</div>}
      </div>
    </div>
  );
}

/** A ring of the run-status tally. Segments come straight from status_counts; nothing is padded to look full. */
function Donut({ counts, total }) {
  const size = 150, thickness = 18, r = (size - thickness) / 2, c = 2 * Math.PI * r;
  const segs = STATUS_ORDER.filter((k) => counts[k]).map((k) => ({ key: k, value: counts[k], ...STATUS_META[k] }));
  let acc = 0;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="donut" role="img"
      aria-label={`${total} run(s) by status`}>
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={thickness} />
        {segs.map((s) => {
          const dash = (s.value / (total || 1)) * c;
          const el = <circle key={s.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color}
            strokeWidth={thickness} strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-acc} />;
          acc += dash;
          return el;
        })}
      </g>
      <text x="50%" y="47%" textAnchor="middle" className="donut-num">{total}</text>
      <text x="50%" y="60%" textAnchor="middle" className="donut-lbl">runs</text>
    </svg>
  );
}

/** Runs created per day over the last week - a real count of the user's own run timestamps. */
function Bars({ data }) {
  const max = Math.max(1, ...data.map((d) => d.runs));
  return (
    <div className="bars-v">
      {data.map((d) => (
        <div key={d.day} className="bar-v" title={`${d.label}: ${d.runs} run(s)`}>
          <div className="bar-v-track">
            <div className="bar-v-fill" style={{ height: `${(d.runs / max) * 100}%` }} data-zero={d.runs === 0 || undefined} />
          </div>
          <span className="bar-v-lbl">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

function Meter({ label, value, total, color }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="meter">
      <div className="row between"><span className="small">{label}</span><span className="muted small">{value}</span></div>
      <div className="meter-track"><div className="meter-fill" style={{ width: `${pct}%`, background: color }} /></div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  const { start, busy } = useStartRun();
  const [stats, setStats] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.stats().then(setStats).catch((e) => setErr(e.message)); }, []);
  const first = (user?.name || user?.email || "").split(/[ @]/)[0];
  // Feature work is counted out of each run's own record, so a run only appears here if it carries a
  // request, an undecided proposal or an applied build - and none of those words means "live".
  const featureRuns = (stats?.recent_runs || []).filter((r) => r.feature_asked || r.feature_open || r.feature_built);
  const scored = stats ? (stats.readiness_buckets.high + stats.readiness_buckets.mid + stats.readiness_buckets.low) : 0;
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <div className="page-head">
        <div><h1>Welcome back{first ? `, ${first}` : ""}</h1><p className="muted">Turn an idea into a tested, launch-ready page.</p></div>
        <div className="row wrap">
          <span className="muted small dash-date">{today}</span>
          <Link to="/new" className="btn primary"><Icon name="plus" size={15} /> New project brief</Link>
        </div>
      </div>

      <section className="card hero-card" data-tour="idea">
        <h2>What are we launching?</h2>
        <IdeaForm onSubmit={start} busy={busy} />
        <p className="muted small">
          This quick start leaves the site type, style and sections to the crew. To choose them yourself:{" "}
          <Link to="/new">write a full brief</Link> or{" "}
          <Link to="/templates">browse idea templates <Icon name="arrowRight" size={14} /></Link>
        </p>
      </section>

      {err && <div className="error" role="alert">{err}</div>}

      {!!stats?.needs_attention && (
        <button className="card attention-banner" onClick={() => nav("/projects")}>
          <span className="att-ico"><Icon name="bell" size={18} /></span>
          <span className="att-txt"><strong>{stats.needs_attention} run(s) need your attention</strong>
            <span className="muted small">
              {stats.awaiting ? `${stats.awaiting} awaiting approval` : ""}
              {stats.awaiting && stats.decisions ? " · " : ""}
              {stats.decisions ? `${stats.decisions} proposal(s) to decide` : ""}
            </span>
          </span>
          <Icon name="arrowRight" size={16} className="muted" />
        </button>
      )}

      <div className="grid-stats" data-tour="stats">
        {!stats ? [0, 1, 2, 3, 4].map((i) => <div key={i} className="card skeleton" style={{ height: 92 }} />) : (
          <>
            <Stat icon={<Icon name="folder" size={22} />} label="Projects" value={stats.projects} />
            <Stat icon={<Icon name="rocket" size={22} />} label="Runs" value={stats.runs}
              ctx={stats.deployed ? `${stats.deployed} deployed` : undefined} />
            <Stat icon={<Icon name="check" size={22} />} label="Awaiting approval" value={stats.awaiting} />
            <Stat icon={<Icon name="target" size={22} />} label="Avg readiness"
              value={stats.avg_readiness == null ? "-" : <ScoreRing value={stats.avg_readiness} size={44} stroke={5} />} />
            <Stat icon={<Icon name="hash" size={22} />} label="Tokens used" value={compact(stats.tokens)} />
          </>
        )}
      </div>

      {stats && stats.runs > 0 && (
        <div className="dash-charts">
          <section className="card chart-card">
            <div className="row between"><h2>Runs by status</h2></div>
            <div className="donut-wrap">
              <Donut counts={stats.status_counts} total={stats.runs} />
              <ul className="legend">
                {STATUS_ORDER.filter((k) => stats.status_counts[k]).map((k) => (
                  <li key={k}><span className="lg-dot" style={{ background: STATUS_META[k].color }} />
                    {STATUS_META[k].label} <span className="muted">{stats.status_counts[k]}</span></li>
                ))}
              </ul>
            </div>
          </section>

          <section className="card chart-card">
            <div className="row between"><h2>This week</h2><span className="muted small">runs started per day</span></div>
            <Bars data={stats.activity} />
          </section>

          <section className="card chart-card">
            <div className="row between"><h2>Readiness</h2><span className="muted small">{scored} scored run(s)</span></div>
            <div className="meters">
              <Meter label="Strong (80+)" value={stats.readiness_buckets.high} total={scored} color="var(--ok)" />
              <Meter label="Fair (50–79)" value={stats.readiness_buckets.mid} total={scored} color="var(--warn)" />
              <Meter label="Needs work (&lt;50)" value={stats.readiness_buckets.low} total={scored} color="var(--err)" />
            </div>
          </section>
        </div>
      )}

      <section className="card" aria-label="Quick actions">
        <h2>Quick actions</h2>
        <div className="quick-grid">
          {[
            { to: "/new", icon: "sliders", label: "Write a full brief", note: "Pick site type, style and sections" },
            { to: "/templates", icon: "sparkle", label: "Start from a template", note: "Proven, ready to build" },
            { to: "/projects", icon: "folder", label: "Open your projects", note: "Runs, files and history" },
            { to: "/ide", icon: "ide", label: "Edit code directly", note: "Files, preview and AI assistant" },
          ].map((a) => (
            <Link key={a.to} to={a.to} className="quick-item">
              <span className="quick-ico"><Icon name={a.icon} size={18} /></span>
              <span className="quick-txt"><strong>{a.label}</strong><span className="muted small">{a.note}</span></span>
              <Icon name="arrowRight" size={16} className="muted" />
            </Link>
          ))}
        </div>
      </section>

      {stats && stats.projects === 0 && (
        <section className="card" aria-label="Getting started">
          <h2>Getting started</h2>
          <ol className="steps-list">
            <li><strong>Describe an idea</strong><span className="muted small">Type it in the box above, or write a full brief.</span></li>
            <li><strong>Watch the crew build</strong><span className="muted small">Research, copy, design, code and a real browser check.</span></li>
            <li><strong>Review, refine, approve</strong><span className="muted small">Ask for changes, then deploy only when you approve.</span></li>
          </ol>
        </section>
      )}

      {!!featureRuns.length && (
        <section className="card stack" aria-label="Feature work across your runs">
          <div className="row between wrap">
            <h2>Feature work</h2>
            <span className="muted small">Counted from each run’s own record, never assumed</span>
          </div>
          <div className="list">
            {featureRuns.map((r) => (
              <div key={r.id} className="plan-item">
                <div className="row wrap between">
                  <strong>{r.idea}</strong>
                  <StatusPill status={r.status} />
                </div>
                <div className="row wrap">
                  {!!r.feature_asked && <span className="pill">{r.feature_asked} asked in the brief</span>}
                  {!!r.feature_open && <span className="pill warn">{r.feature_open} awaiting your decision</span>}
                  {!!r.feature_built && <span className="pill ok">{r.feature_built} applied build(s)</span>}
                  <Link className="btn ghost small" to={`/workspace?run=${r.id}`}>
                    <Icon name="code" size={14} /> Feature studio
                  </Link>
                </div>
              </div>
            ))}
          </div>
          <p className="muted small">A count is not a claim that anything works. “Asked” means the brief recorded a
            request and no build has been reviewed yet; “applied” means a measured patch went through the workspace
            pipeline, and a later crew revision can still have redrawn the page without those panels. The studio
            reads the page itself and says which of its features are live, which need your server started, and
            which need a key you have not set.</p>
        </section>
      )}

      <section className="card" aria-label="Recent runs">
        <div className="row between"><h2>Recent runs</h2><Link to="/projects" className="muted small">All projects <Icon name="arrowRight" size={14} /></Link></div>
        {stats && stats.recent_runs.length === 0 && (
          <EmptyState icon="rocket" title="No runs yet" text="Type an idea above and watch the crew work." />
        )}
        <div className="list">
          {stats?.recent_runs.map((r) => (
            <button key={r.id} className="run-row" onClick={() => nav(`/runs/${r.id}`)}>
              <span className={`run-ava st-${r.status}`} aria-hidden="true"><Icon name="rocket" size={16} /></span>
              <div className="run-main"><strong>{r.idea}</strong><span className="muted small">{timeAgo(r.created_at)}</span></div>
              <div className="row"><StatusPill status={r.status} />{r.score != null && <ScoreRing value={r.score} size={40} stroke={5} />}</div>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
