import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { useTheme } from "../theme";
import CommandPalette from "./CommandPalette";
import ConfirmModal from "./ConfirmModal";
import Icon from "./Icon";
import LaunchCrewLogo from "./LaunchCrewLogo";
import ProfileDropdown from "./ProfileDropdown";
import ProductTour from "./ProductTour";

/** The four top-level destinations. Everything else lives inside a project's workspace tabs. */
const NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", icon: "home" },
  { to: "/projects", label: "Projects", icon: "folder" },
  { to: "/deployments", label: "Deployments", icon: "rocket" },
  { to: "/templates", label: "Templates", icon: "sparkle" },
];
const THEME_ICON = { light: "sun", dark: "moon" };
const RAIL_KEY = "lc_rail";
const SECTION = {
  "/dashboard": "Overview", "/projects": "Projects", "/deployments": "Deployments", "/templates": "Templates",
  "/new": "New Project", "/settings": "Settings", "/profile": "Profile",
  "/chat": "AI Assistant", "/workspace": "Website Builder", "/ide": "Code Editor", "/design": "Design System",
  "/versions": "Version History", "/quality": "Security & Quality", "/workflows": "Agent Workflows",
  "/analytics": "Analytics", "/integrations": "Integrations", "/runs": "Run",
};
const titleFor = (path) => {
  if (path.startsWith("/projects/")) return "Project Workspace";
  const hit = Object.keys(SECTION).find((k) => path === k || path.startsWith(k + "/") || (k !== "/dashboard" && path.startsWith(k)));
  return hit ? SECTION[hit] : null;
};

export default function Layout() {
  const { logout } = useAuth();
  const { theme, cycle } = useTheme();
  const [navOpen, setNavOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [out, setOut] = useState(false);
  const [rail, setRail] = useState(() => localStorage.getItem(RAIL_KEY) === "1");
  const loc = useLocation();

  useEffect(() => setNavOpen(false), [loc.pathname]);
  useEffect(() => localStorage.setItem(RAIL_KEY, rail ? "1" : "0"), [rail]);
  useEffect(() => {
    const onKey = (e) => {
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "k") { e.preventDefault(); setPalette((p) => !p); }
      else if ((e.metaKey || e.ctrlKey) && k === "b") { e.preventDefault(); setRail((r) => !r); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isIde = loc.pathname.startsWith("/ide/");
  const title = useMemo(() => titleFor(loc.pathname) || "Workspace", [loc.pathname]);

  return (
    <div className={`app ${rail ? "rail" : ""}`}>
      <a className="skip" href="#main">Skip to content</a>
      <aside className={`sidebar ${navOpen ? "open" : ""}`}>
        <div className="side-brand">
          <Link to="/dashboard" className="side-logo"><LaunchCrewLogo size={26} /></Link>
          <button className="collapse-btn" onClick={() => setRail((r) => !r)} aria-label={rail ? "Expand sidebar" : "Collapse sidebar"} data-tip={rail ? "Expand sidebar" : null} title={rail ? "Expand sidebar" : "Collapse sidebar (Ctrl B)"}>
            <Icon name={rail ? "arrowRight" : "left"} size={17} />
          </button>
        </div>

        <div className="side-scroll" data-tour="nav">
          <nav className="side-nav" aria-label="Main">
            {NAV_ITEMS.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `side-link ${isActive ? "active" : ""}`} data-tip={n.label}>
                <Icon name={n.icon} className="side-ico" /> <span className="lbl">{n.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="side-foot">
          <NavLink to="/settings" className={({ isActive }) => `side-link ${isActive ? "active" : ""}`} data-tip="Settings"><Icon name="gear" className="side-ico" /> <span className="lbl">Settings</span></NavLink>
          <NavLink to="/profile" className={({ isActive }) => `side-link ${isActive ? "active" : ""}`} data-tip="Profile"><Icon name="user" className="side-ico" /> <span className="lbl">Profile</span></NavLink>
          <a className="side-logout" href="mailto:hello@launchcrew.app?subject=Support%20request" data-tip="Help &amp; support">
            <Icon name="help" size={16} /> <span className="lbl">Help &amp; support</span>
          </a>
          <button className="side-logout" onClick={() => setOut(true)} data-tip="Log out"><Icon name="logout" size={16} /> <span className="lbl">Log out</span></button>
        </div>
      </aside>
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}

      <div className="main-col">
        <header className="topbar">
          <button className="icon-btn hamburger" onClick={() => setNavOpen(true)} aria-label="Open menu" data-tour="navToggle"><Icon name="menu" /></button>
          {!isIde && (
            <div className="top-title">
              <nav className="crumbs" aria-label="Breadcrumb">
                <Link to="/dashboard">Launch Crew</Link><span className="sep">/</span><strong>{title}</strong>
              </nav>
            </div>
          )}
          <div className="top-actions">
            <button className="search-btn" onClick={() => setPalette(true)} data-tour="search" aria-label="Search or jump to…">
              <Icon name="search" size={16} /> <span>Search or jump to…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button className="icon-btn top-theme" onClick={cycle} title={`Theme: ${theme} (click to change)`} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
              <Icon name={THEME_ICON[theme] || "sun"} />
            </button>
            <ProfileDropdown onSignOut={() => setOut(true)} />
          </div>
        </header>
        <main className="page" id="main" tabIndex={-1}><Outlet /></main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <ProductTour />
      <ConfirmModal open={out} onClose={() => setOut(false)} onConfirm={logout} danger confirmLabel="Log out"
        title="Log out?" message="You will need to sign in again to see your projects and runs." />
    </div>
  );
}
