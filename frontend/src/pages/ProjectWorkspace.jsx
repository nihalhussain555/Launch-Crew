import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import ConfirmModal from "../components/ConfirmModal";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import Icon from "../components/Icon";
import { useRunPick } from "../components/RunPicker";
import ScoreRing from "../components/ScoreRing";
import StatusPill from "../components/StatusPill";
import ChatStudio from "./ChatStudio";
import CodeWorkspace from "./CodeWorkspace";
import { useToast } from "../toast";
import { compact, fmtDate, timeAgo } from "../utils";

// Monaco belongs only to the Code tab, so it is fetched the first time that tab opens.
const Ide = lazy(() => import("./Ide"));
const IDE_FALLBACK = <div className="center muted"><Icon name="refresh" size={18} className="spin" /> Loading the editor…</div>;

const TABS = [
  { id: "overview", label: "Overview", icon: "home" },
  { id: "design", label: "Design", icon: "palette" },
  { id: "code", label: "Code", icon: "code" },
  { id: "ai", label: "AI Assistant", icon: "chat" },
  { id: "assets", label: "Assets", icon: "layers" },
  { id: "settings", label: "Settings", icon: "gear" },
];

export default function ProjectWorkspace() {
  const { projectId } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { runId, setRunId } = useRunPick();
  const [p, setP] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("overview");

  useEffect(() => { setP(null); setErr(""); setTab("overview");
    api.getProject(projectId).then(setP).catch((e) => setErr(e.message)); }, [projectId]);

  const runs = p?.runs || [];
  // Point ?run= at a run that belongs to this project: design/code/ai/assets all read it from there.
  useEffect(() => {
    if (!p) return;
    if (!runId || !runs.some((r) => r.id === runId)) setRunId(runs[0]?.id || "");
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeRun = runs.find((r) => r.id === runId) || null;

  const newRun = async () => {
    try { nav(`/runs/${(await api.createRun(projectId)).id}`); } catch (e) { toast(e.message, "error"); }
  };

  if (err) return <ErrorState title="Project not available" message={err} back="/projects" backLabel="Back to projects" />;
  if (!p) return <div className="ws-skeleton"><div className="card skeleton" style={{ height: 84 }} /><div className="card skeleton" style={{ height: 320 }} /></div>;

  return (
    <>
      <header className="ws-head">
        <div className="ws-id">
          <nav className="ws-crumb" aria-label="Breadcrumb">
            <Link to="/projects">Projects</Link><Icon name="left" size={12} /><span aria-current="page">{p.name}</span>
          </nav>
          <h1>{p.name}</h1>
          <p className="muted clamp">{p.idea}</p>
        </div>
        <div className="ws-actions">
          {runs.length > 0 && (
            <label className="pick ws-run-pick"><span className="muted small">Run</span>
              <select value={runId} onChange={(e) => setRunId(e.target.value)} aria-label="Active run">
                {runs.map((r, i) => (
                  <option key={r.id} value={r.id}>
                    #{runs.length - i} · {r.status.replace(/_/g, " ")}{r.score != null ? ` · ${r.score}/100` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {activeRun && <StatusPill status={activeRun.status} />}
          <button className="btn primary small" onClick={newRun}><Icon name="rocket" size={15} /> New run</button>
        </div>
      </header>

      <div className="tabs ws-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? "on" : ""}`}
            onClick={() => setTab(t.id)}><Icon name={t.icon} size={15} /> {t.label}</button>
        ))}
      </div>

      <div className={`ws-pane pane-${tab}`}>
        {tab === "overview" && <Overview p={p} runs={runs} activeRun={activeRun} onNewRun={newRun} onTab={setTab} />}

        {tab === "design" && (runs.length
          ? <CodeWorkspace embedded />
          : <NoRun onNewRun={newRun} what="a run so the crew can publish the files you design on" />)}

        {tab === "code" && (runs.length
          ? <Suspense fallback={IDE_FALLBACK}><Ide runId={runId} embedded /></Suspense>
          : <NoRun onNewRun={newRun} what="a run before the editor has files to open" />)}

        {tab === "ai" && (runs.length
          ? <ChatStudio embedded />
          : <NoRun onNewRun={newRun} what="a run to talk to its crew about" />)}

        {tab === "assets" && (activeRun
          ? <Assets runId={runId} version={activeRun.version} onTab={setTab} />
          : <NoRun onNewRun={newRun} what="a run to publish files and screenshots" />)}

        {tab === "settings" && <SettingsPanel p={p} setP={setP} onDeleted={() => nav("/projects")} />}
      </div>
    </>
  );
}

function NoRun({ what, onNewRun }) {
  return <EmptyState icon="rocket" title="No run yet" text={`Start a run to open ${what}.`}
    action={<button className="btn primary" onClick={onNewRun}><Icon name="rocket" size={15} /> Start first run</button>} />;
}

function Overview({ p, runs, activeRun, onNewRun, onTab }) {
  const spec = p.spec || {};
  const chips = [spec.business_type, spec.style, ...(spec.pages || []), ...(spec.features || [])].filter(Boolean);
  const scored = [...runs].reverse().filter((r) => r.score != null);
  const deployed = runs.find((r) => r.status === "deployed");

  return (
    <div className="ov-grid">
      <section className="card stack">
        <div className="row wrap between">
          <h2>Current run</h2>
          {activeRun && <StatusPill status={activeRun.status} />}
        </div>
        {!activeRun && <p className="muted">No runs yet for this project. Launch one to generate the site.</p>}
        {activeRun && (
          <>
            <div className="ov-stats">
              {activeRun.score != null && <ScoreRing value={activeRun.score} size={54} stroke={6} />}
              <div className="ov-stat"><span className="muted small">Page version</span><strong>v{activeRun.version || 0}</strong></div>
              <div className="ov-stat"><span className="muted small">Tokens</span><strong>{compact(activeRun.tokens_used)}</strong></div>
              <div className="ov-stat"><span className="muted small">Built</span><strong>{timeAgo(activeRun.created_at)}</strong></div>
            </div>
            <div className="row wrap">
              <Link className="btn ghost small" to={`/runs/${activeRun.id}`}><Icon name="eye" size={15} /> Open run page</Link>
              <button className="btn ghost small" onClick={() => onTab("design")}><Icon name="palette" size={15} /> Design</button>
              <button className="btn ghost small" onClick={() => onTab("code")}><Icon name="code" size={15} /> Edit code</button>
            </div>
          </>
        )}
      </section>

      <section className="card stack">
        <h2>The brief</h2>
        <div className="row wrap">{chips.length ? chips.map((c) => <span key={c} className="pill">{c}</span>)
          : <span className="muted small">No style or sections were set on this project.</span>}</div>
        <div className="ov-brief">
          <div className="ov-stat"><span className="muted small">Sections</span><strong>{(spec.sections || []).length}</strong></div>
          <div className="ov-stat"><span className="muted small">Pages</span><strong>{(spec.pages || []).length}</strong></div>
          <div className="ov-stat"><span className="muted small">Created</span><strong>{fmtDate(p.created_at)}</strong></div>
        </div>
        <p className="muted small">Editing the brief means starting a new run: the crew regenerates from the same idea,
          so nothing here is ever overwritten.</p>
      </section>

      <section className="card stack">
        <h2>Deployment</h2>
        {!deployed && <p className="muted">Nothing published from this project yet.</p>}
        {deployed && (
          <>
            <div className="row wrap">
              <StatusPill status="deployed" />
              <span className="muted small">{timeAgo(deployed.created_at)}</span>
            </div>
            <div className="row wrap">
              <Link className="btn ghost small" to={`/runs/${deployed.id}`}><Icon name="rocket" size={15} /> View deployment</Link>
              <Link className="btn ghost small" to="/deployments"><Icon name="deploy" size={15} /> All deployments</Link>
            </div>
          </>
        )}
      </section>

      <section className="card stack ov-runs">
        <div className="row wrap between"><h2>Run history</h2>
          <button className="btn ghost small" onClick={onNewRun}><Icon name="plus" size={14} /> New run</button></div>
        {scored.length > 1 && (
          <div className="bars" role="img" aria-label="Readiness per run, oldest to newest">
            {scored.map((r, i) => (
              <div key={r.id} className="bar-col" title={`${fmtDate(r.created_at)}: ${r.score}`}>
                <div className={`bar-fill ${r.score >= 85 ? "ok" : r.score >= 65 ? "warn" : "err"}`} style={{ height: `${r.score}%` }} />
                <span className="small muted">#{i + 1}</span>
              </div>
            ))}
          </div>
        )}
        {!runs.length && <p className="muted small">Runs will collect here as you generate and revise.</p>}
        <div className="list">
          {runs.slice(0, 8).map((r) => (
            <Link key={r.id} to={`/runs/${r.id}`} className="card run-row">
              <div className="run-main"><strong>{fmtDate(r.created_at)}</strong>
                <span className="muted small">{compact(r.tokens_used)} tokens{r.style_label ? ` · ${r.style_label}` : ""}</span></div>
              <div className="row"><StatusPill status={r.status} />{r.score != null && <ScoreRing value={r.score} size={38} stroke={5} />}</div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

const VIEWS = [["desktop", "Monitor"], ["tablet", "Tablet"], ["mobile", "Phone"]];
const VIEW_LABEL = Object.fromEntries(VIEWS);

function Assets({ runId, version, onTab }) {
  const [files, setFiles] = useState(null);
  const [err, setErr] = useState("");
  const [shots, setShots] = useState({});
  const [views, setViews] = useState([]);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    setFiles(null); setErr(""); setShots({}); setViews([]);
    if (!runId) return undefined;
    let live = true;
    api.wsOverview(runId).then((d) => live && setFiles(d.files || [])).catch((e) => live && setErr(e.message));
    // Only offer the viewports this run actually captured: requesting a missing one would log a 404.
    api.getRun(runId).then((r) => {
      if (!live) return;
      const captured = VIEWS.map(([vp]) => vp).filter((vp) => (r.state?.screenshot_keys || {})[vp]);
      setViews(captured);
      captured.forEach((vp) => api.screenshotUrl(runId, vp)
        .then((url) => live && setShots((s) => ({ ...s, [vp]: url }))).catch(() => {}));
    }).catch(() => {});
    return () => { live = false; };
  }, [runId, version]);

  const download = async () => {
    setBusy("zip");
    try {
      const url = await api.filesZip(runId);
      const a = document.createElement("a");
      a.href = url; a.download = "launch-crew-site.zip"; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };

  if (err && !files) return <ErrorState title="Couldn’t read the assets" message={err} retry={() => onTab("overview")} />;

  return (
    <div className="asset-grid">
      <section className="card stack">
        <div className="row wrap between"><h2>Screenshots</h2>
          <Link className="btn ghost small" to={`/runs/${runId}`}><Icon name="eye" size={15} /> Live preview</Link></div>
        {!files && <div className="card skeleton" style={{ height: 220 }} />}
        {files && views.length === 0 && <p className="muted small">No screenshots captured for this run yet.</p>}
        {views.length > 0 && (
          <div className="shots">
            {views.map((vp) => (
              <figure key={vp}>
                <figcaption className="muted small">{VIEW_LABEL[vp]}</figcaption>
                {shots[vp] ? <img src={shots[vp]} alt={`${vp} view of the page`} loading="lazy" />
                  : <div className="shot-empty muted small">Loading…</div>}
              </figure>
            ))}
          </div>
        )}
      </section>

      <section className="card stack">
        <div className="row wrap between"><h2>Published files</h2>
          <button className="btn ghost small" onClick={download} disabled={busy === "zip" || !files?.length}>
            <Icon name="layers" size={15} /> {busy === "zip" ? "Preparing…" : "Download .zip"}</button></div>
        {!files && <div className="card skeleton" style={{ height: 120 }} />}
        {files && !files.length && <p className="muted small">Nothing published yet.</p>}
        {files && files.length > 0 && (
          <ul className="file-list">
            {files.map((f) => (
              <li key={f.name} className="file-item">
                <div className="row wrap between">
                  <span className="file-name"><Icon name="book" size={15} /> {f.name}</span>
                  <div className="row wrap"><span className="pill">{f.language || "text"}</span>
                    <span className="muted small">{Math.max(1, Math.round(f.bytes / 1024))} KB</span></div>
                </div>
                <div className="muted small file-note">{f.note}</div>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">Files come straight from this run’s workspace. Edit them in the
          <button className="link-btn" onClick={() => onTab("code")}> Code</button> tab.</p>
      </section>
    </div>
  );
}

function SettingsPanel({ p, setP, onDeleted }) {
  const toast = useToast();
  const [name, setName] = useState(p.name);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);

  const saveName = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) { toast("Name cannot be empty", "error"); return; }
    if (trimmed === p.name) return;
    setBusy(true);
    try { const updated = await api.renameProject(p.id, trimmed); setP((prev) => ({ ...prev, ...updated })); toast("Project renamed", "success"); }
    catch (ex) { toast(ex.message, "error"); setName(p.name); } finally { setBusy(false); }
  };
  const remove = async () => {
    try { await api.deleteProject(p.id); toast("Project deleted", "success"); onDeleted(); }
    catch (ex) { toast(ex.message, "error"); setDel(false); }
  };

  return (
    <div className="set-grid">
      <form className="card set-card" onSubmit={saveName}>
        <h2>General</h2>
        <label>Project name
          <input className="search-input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="set-note">Only the display name changes — the brief, runs and deployments stay untouched.</p>
        <div className="row"><button className="btn primary small" disabled={busy || !name.trim() || name.trim() === p.name}>
          {busy ? "Saving…" : "Save name"}</button></div>
      </form>

      <section className="card set-card">
        <h2>Identity</h2>
        <div className="set-rows">
          <div className="set-row"><span className="set-key">Project ID</span><strong className="set-val mono small">{p.id}</strong></div>
          <div className="set-row"><span className="set-key">Created</span><strong className="set-val">{fmtDate(p.created_at)}</strong></div>
          <div className="set-row"><span className="set-key">Runs</span><strong className="set-val">{(p.runs || []).length}</strong></div>
        </div>
        <p className="set-note">Account settings — theme, usage and the service environment — live in
          <Link to="/settings"> Settings</Link>.</p>
      </section>

      <section className="card set-card">
        <h2>Danger zone</h2>
        <p className="set-note">Deleting removes this project and every run, screenshot and file it produced.
          Deployed pages are taken down too. This cannot be undone.</p>
        <div className="row"><button className="btn danger small" onClick={() => setDel(true)}>
          <Icon name="close" size={15} /> Delete project</button></div>
      </section>

      <ConfirmModal open={del} onClose={() => setDel(false)} onConfirm={remove} danger confirmLabel="Delete project"
        title="Delete this project?" message={`“${p.name}” and all of its runs will be permanently deleted.`} />
    </div>
  );
}
