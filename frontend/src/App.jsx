import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import Icon from "./components/Icon";
import Layout from "./components/Layout";
import PublicLayout from "./components/PublicLayout";
import About from "./pages/About";
import Analytics from "./pages/Analytics";
import ChatStudio from "./pages/ChatStudio";
import CodeWorkspace from "./pages/CodeWorkspace";
import Dashboard from "./pages/Dashboard";
import Deployments from "./pages/Deployments";
import DesignSystem from "./pages/DesignSystem";
import ForgotPassword from "./pages/ForgotPassword";
import Home from "./pages/Home";
import IdeHome from "./pages/IdeHome";
import Integrations from "./pages/Integrations";
import Legal from "./pages/Legal";
import Login from "./pages/Login";
import NewProject from "./pages/NewProject";
import Profile from "./pages/Profile";
import ProjectWorkspace from "./pages/ProjectWorkspace";
import Projects from "./pages/Projects";
import PublicPreview from "./pages/PublicPreview";
import Quality from "./pages/Quality";
import Register from "./pages/Register";
import ResetPassword from "./pages/ResetPassword";
import RunDetail from "./pages/RunDetail";
import Settings from "./pages/Settings";
import Templates from "./pages/Templates";
import TemplateDetail from "./pages/TemplateDetail";
import VersionHistory from "./pages/VersionHistory";
import Workflows from "./pages/Workflows";

function Protected({ children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="center muted"><Icon name="refresh" size={18} className="spin" /> Loading your workspace…</div>;
  if (user) return children;
  const next = encodeURIComponent(`${loc.pathname}${loc.search}`);
  return <Navigate to={`/login?next=${next}`} replace />;
}

// Monaco is loaded only by someone who opens a file, so the editor never weighs on the rest of the app.
const Ide = lazy(() => import("./pages/Ide"));
const IDE_FALLBACK = <div className="center muted"><Icon name="refresh" size={18} className="spin" /> Loading the editor…</div>;

export default function App() {
  return (
    <Routes>
      {/* public shareable preview — no app chrome, no login */}
      <Route path="/p/:token" element={<PublicPreview />} />

      {/* marketing + auth */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/legal/:slug" element={<Legal />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
      </Route>

      {/* authenticated product */}
      <Route element={<Protected><Layout /></Protected>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/new" element={<NewProject />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/:projectId" element={<ProjectWorkspace />} />
        <Route path="/workflows" element={<Workflows />} />
        <Route path="/chat" element={<ChatStudio />} />
        <Route path="/workspace" element={<CodeWorkspace />} />
        <Route path="/ide" element={<IdeHome />} />
        <Route path="/ide/:runId" element={<Suspense fallback={IDE_FALLBACK}><Ide /></Suspense>} />
        <Route path="/versions" element={<VersionHistory />} />
        <Route path="/quality" element={<Quality />} />
        <Route path="/deployments" element={<Deployments />} />
        <Route path="/integrations" element={<Integrations />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/templates" element={<Templates />} />
        <Route path="/templates/:slug" element={<TemplateDetail />} />
        <Route path="/design" element={<DesignSystem />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/runs/:runId" element={<RunDetail />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
