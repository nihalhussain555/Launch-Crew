import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import ConfirmModal from "../components/ConfirmModal";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import Icon from "../components/Icon";
import Modal from "../components/Modal";
import { useToast } from "../toast";
import { timeAgo } from "../utils";

const VIEW_KEY = "lc_proj_view";
// spec carries the wizard's own answers, so the card can show what the project really is.
const brief = (p) => [p.spec?.business_type, p.spec?.style].filter(Boolean);

export default function Projects() {
  const nav = useNavigate();
  const toast = useToast();
  const [projects, setProjects] = useState(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("recent");
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) || "grid");
  const [target, setTarget] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => { setErr(""); api.listProjects().then(setProjects).catch((e) => setErr(e.message)); }, [tick]);
  useEffect(() => localStorage.setItem(VIEW_KEY, view), [view]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = (projects || []).filter((p) => `${p.name} ${p.idea}`.toLowerCase().includes(t));
    return list.sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : new Date(b.created_at) - new Date(a.created_at));
  }, [projects, q, sort]);

  const newRun = async (p) => {
    try { nav(`/runs/${(await api.createRun(p.id)).id}`); } catch (e) { toast(e.message, "error"); }
  };
  const remove = async () => {
    try { await api.deleteProject(target.id); setProjects((l) => l.filter((x) => x.id !== target.id)); toast("Project deleted", "success"); }
    catch (e) { toast(e.message, "error"); }
    setTarget(null);
  };
  const openRename = (p) => { setRenaming(p); setDraft(p.name); };
  const saveRename = async () => {
    const name = draft.trim();
    if (!name || name === renaming.name) { setRenaming(null); return; }
    setBusy(true);
    try {
      const updated = await api.renameProject(renaming.id, name);
      setProjects((l) => l.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)));
      toast("Project renamed", "success");
      setRenaming(null);
    } catch (e) { toast(e.message, "error"); } finally { setBusy(false); }
  };
  const duplicate = async (p) => {
    try {
      const copy = await api.duplicateProject(p.id);
      setProjects((l) => [copy, ...l]);
      toast("Project duplicated", "success");
    } catch (e) { toast(e.message, "error"); }
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Projects</h1><p className="muted">Every idea you have launched or are working on.</p></div>
        <Link to="/new" className="btn primary"><Icon name="plus" size={15} /> New project</Link>
      </div>

      <div className="toolbar">
        <input className="search-input" placeholder="Search projects…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
        <label className="sort-pick"><span className="muted small">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort projects">
            <option value="recent">Most recent</option>
            <option value="name">Name A–Z</option>
          </select>
        </label>
        <div className="seg" role="group" aria-label="Layout">
          <button className={view === "grid" ? "on" : ""} onClick={() => setView("grid")} aria-label="Grid view"><Icon name="columns" size={15} /></button>
          <button className={view === "list" ? "on" : ""} onClick={() => setView("list")} aria-label="List view"><Icon name="menu" size={15} /></button>
        </div>
      </div>

      {err && <ErrorState title="Couldn’t load your projects" message={err} retry={() => setTick((t) => t + 1)} />}
      {!projects && !err && <div className="grid-cards">{[0, 1, 2].map((i) => <div key={i} className="card skeleton" style={{ height: 150 }} />)}</div>}
      {projects && projects.length === 0 && (
        <EmptyState icon="folder" title="No projects yet" text="Start with an idea and your first project appears here."
          action={<Link to="/new" className="btn primary">Create your first project</Link>} />
      )}
      {projects && projects.length > 0 && shown.length === 0 && <EmptyState icon="search" title="No matches" text={`Nothing matches “${q}”.`} />}

      <div className={view === "grid" ? "grid-cards" : "list"}>
        {shown.map((p) => (
          <article key={p.id} className={`card proj-card ${view === "list" ? "proj-row" : ""}`}>
            <div className="proj-main">
              <Link to={`/projects/${p.id}`} className="proj-title">{p.name}</Link>
              <p className="muted clamp">{p.idea}</p>
              <div className="row wrap proj-meta">
                {brief(p).map((b) => <span key={b} className="pill">{b}</span>)}
                <span className="muted small">{timeAgo(p.created_at)}</span>
              </div>
            </div>
            <div className="row wrap proj-actions">
              <Link to={`/projects/${p.id}`} className="btn ghost small">Open</Link>
              <button className="btn ghost small" onClick={() => newRun(p)}><Icon name="rocket" size={14} /> New run</button>
              <button className="btn ghost small" onClick={() => openRename(p)} aria-label={`Rename ${p.name}`}><Icon name="edit" size={14} /> Rename</button>
              <button className="btn ghost small" onClick={() => duplicate(p)} aria-label={`Duplicate ${p.name}`}><Icon name="copy" size={14} /> Duplicate</button>
              <button className="btn ghost small danger-text" onClick={() => setTarget(p)} aria-label={`Delete ${p.name}`}>Delete</button>
            </div>
          </article>
        ))}
      </div>

      <ConfirmModal open={!!target} onClose={() => setTarget(null)} onConfirm={remove} danger confirmLabel="Delete project"
        title="Delete this project?" message={target ? `“${target.name}” and all of its runs, screenshots and feedback will be permanently deleted.` : ""} />

      <Modal open={!!renaming} onClose={busy ? () => {} : () => setRenaming(null)} title="Rename project" size="sm"
        footer={<>
          <button className="btn ghost" onClick={() => setRenaming(null)} disabled={busy}>Cancel</button>
          <button className="btn primary" onClick={saveRename} disabled={busy || !draft.trim()}>{busy ? "Saving…" : "Save name"}</button>
        </>}>
        <label>Project name
          <input className="search-input" value={draft} maxLength={120} data-autofocus disabled={busy}
            onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") saveRename(); }} />
        </label>
        <p className="set-note">The brief and every run stay exactly as they are — only this display name changes.</p>
      </Modal>
    </>
  );
}
