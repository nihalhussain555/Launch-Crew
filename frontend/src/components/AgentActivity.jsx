import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";
import Icon from "./Icon";

/*
 * A live view of what the crew is ACTUALLY doing, derived only from the run's own event stream
 * (useRunStream) and its status. Nothing here is simulated: a step is "done" only once that agent's
 * agent_message arrives, the headline reflects the agent that really started, and "completed" is
 * reached only on the pipeline's own awaiting_approval / deployed events.
 */

// One honest phrase per real agent name (see backend/app/agents/*.py). No agent gets a status it does not do.
const PHRASE = {
  researcher: "Researching your idea…",
  strategist: "Planning the changes…",
  copywriter: "Writing the copy…",
  designer: "Designing the layout…",
  engineer: "Writing code…",
  critic: "Running browser checks…",
  panel: "Testing with the audience…",
  launcher: "Deploying your site…",
  security: "Checking security…",
  seo: "Checking SEO…",
  accessibility: "Checking accessibility…",
  performance: "Checking performance…",
  dependency: "Checking dependencies…",
  tester: "Running the tests…",
  ide_assistant: "Planning the edit…",
  visual_editor: "Mapping this element…",
};
const STEP_LABEL = {
  researcher: "Research", strategist: "Strategy", copywriter: "Copy", designer: "Design", engineer: "Build",
  critic: "Review", panel: "Audience", launcher: "Deploy", security: "Security", seo: "SEO",
  accessibility: "Accessibility", performance: "Performance", dependency: "Dependencies", tester: "Tests",
  ide_assistant: "Plan edit", visual_editor: "Locate element",
};
const CREW = new Set(Object.keys(PHRASE));
// The fixed order a fresh build runs in (backend graph.py: run_until_approval). Legitimate to show ahead.
const BUILD_ORDER = ["researcher", "strategist", "copywriter", "designer", "engineer", "critic", "panel"];

/**
 * Read the stream and return { headline, tone, steps, running, done, tokens, version, terminal }.
 * `steps` is [{ key, label, state: done|current|pending }]. Exported so it can be tested in isolation.
 */
export function deriveActivity(events, status) {
  // A user edit starts a fresh operation with an agent="you" message; segment there so the checklist
  // describes the current request, not the whole run's history. A first build has no such trigger.
  let from = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === "agent_message" && e.data.agent === "you") { from = i; break; }
  }
  const seg = events.slice(from);

  const started = [], seen = new Set(), done = new Map();
  let running = null, last = null, lastTool = null, awaiting = null, deployed = null, failed = null, stopped = null;
  let tokens = 0;

  for (const e of seg) {
    const a = e.data.agent;
    if (e.type === "agent_started" && CREW.has(a)) {
      if (!seen.has(a)) { seen.add(a); started.push(a); }
      running = a;
    } else if (e.type === "agent_message") {
      if (typeof e.data.total_tokens === "number") tokens = e.data.total_tokens;
      if (CREW.has(a)) { running = null; done.set(a, e.data.message || ""); }
    } else if (e.type === "tool_call") { lastTool = a; }
    else if (e.type === "awaiting_approval") { awaiting = e.data; running = null; }
    else if (e.type === "deployed") { deployed = e.data; running = null; }
    else if (e.type === "failed") { failed = e.data; running = null; }
    else if (e.type === "stopped") { stopped = e.data; running = null; }
    last = e;
  }

  // Only trust the canonical build checklist when this really is a generation run (researcher first);
  // otherwise show just the agents that started, so an edit/audit never invents steps it will not run.
  const isBuild = started[0] === "researcher";
  const keys = isBuild ? BUILD_ORDER : started;
  const steps = keys.map((key) => ({
    key, label: STEP_LABEL[key] || key,
    state: done.has(key) ? "done" : running === key ? "current" : "pending",
  }));
  const terminal = awaiting || deployed || failed || stopped;
  steps.push({
    key: "__end",
    label: deployed ? "Live" : failed ? "Halted" : stopped ? "Stopped" : "Ready for review",
    state: deployed || awaiting ? "done" : "pending", endpoint: true,
  });

  let headline, tone = "run", complete = false;
  if (failed) { headline = "This build stopped with an error"; tone = "err"; }
  else if (stopped) { headline = "Stopped by you"; tone = "warn"; }
  else if (deployed) { headline = "Task completed — your site is live"; tone = "ok"; complete = true; }
  else if (awaiting) { headline = "Task completed — ready for your review"; tone = "ok"; complete = true; }
  else if (running === "engineer" && done.has("critic")) { headline = "Fixing the issues it found…"; }
  else if (running && PHRASE[running]) { headline = PHRASE[running]; }
  else if (running) { headline = `${running.charAt(0).toUpperCase()}${running.slice(1)} working…`; }
  else if (last?.type === "agent_message" && last.data.agent === "you") { headline = "Understanding your request…"; }
  else if (last?.type === "agent_message" && last.data.agent === "engineer") { headline = "Updating the live preview…"; }
  else if (last?.type === "agent_message" && last.data.agent === "critic") { headline = "Reviewing the checks…"; }
  else if (lastTool) { headline = "Exploring the project files…"; }
  else if (status === "queued" && !seg.length) { headline = "Queued — waiting for a free crew member"; }
  else if (["running", "deploying"].includes(status)) { headline = "Working…"; }
  else { headline = "Idle"; tone = ""; }

  return {
    headline, tone, steps, running, done: complete, tokens, last,
    version: awaiting?.html_version ?? deployed?.html_version ?? null,
    terminal: !!terminal,
  };
}

/** Reveal a short status line character by character; instant when reduced motion is requested. */
function useTypewriter(text, reduced) {
  const [out, setOut] = useState(text);
  const prev = useRef(text);
  useEffect(() => {
    if (reduced || text === prev.current) { prev.current = text; setOut(text); return undefined; }
    prev.current = text;
    let i = 0;
    setOut("");
    const id = setInterval(() => {
      i += 1;
      setOut(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, 22);
    return () => clearInterval(id);
  }, [text, reduced]);
  return out;
}

export default function AgentActivity({ events = [], status, connected, onPreview, onInspect, title = "Crew", compact }) {
  const reduced = useReducedMotion();
  const a = useMemo(() => deriveActivity(events, status), [events, status]);
  const typed = useTypewriter(a.headline, reduced);
  const working = ["queued", "running", "deploying"].includes(status) && !a.done;

  return (
    <div className={`agent-activity ${a.tone}${reduced ? " reduced" : ""}${a.done ? " complete" : ""}${compact ? " compact" : ""}`}
      role="status" aria-live="polite">
      <span className="aa-orb" aria-hidden="true">
        <Icon name={a.done ? "check" : "sparkle"} size={a.done ? 19 : 17} />
        {working && <span className="aa-ring" />}
        {working && !reduced && <span className="aa-particles"><i /><i /><i /></span>}
      </span>
      <div className="aa-body">
        <div className="aa-head">
          <span className="aa-title">{title}</span>
          {working && connected && <span className="aa-live"><i /> live</span>}
        </div>
        <div className="aa-status">
          {typed}
          {working && !reduced && <span className="aa-caret" aria-hidden="true" />}
        </div>
        <ol className="aa-steps">
          {a.steps.map((s) => (
            <li key={s.key} className={`aa-step ${s.state}`}>
              <span className="aa-dot" aria-hidden="true">
                {s.state === "done" ? <Icon name="check" size={11} /> : s.state === "current" ? <span className="aa-spin" /> : null}
              </span>
              <span className="aa-step-lbl">{s.label}</span>
            </li>
          ))}
        </ol>
        {a.tokens > 0 && <div className="aa-meta muted small">{a.tokens.toLocaleString()} tokens used{a.version ? ` · page v${a.version}` : ""}</div>}
        {a.done && (onPreview || onInspect) && (
          <div className="aa-actions">
            {onPreview && <button type="button" className="btn small" onClick={onPreview}><Icon name="eye" size={14} /> Preview</button>}
            {onInspect && <button type="button" className="btn ghost small" onClick={onInspect}><Icon name="code" size={14} /> Inspect</button>}
          </div>
        )}
      </div>
    </div>
  );
}
