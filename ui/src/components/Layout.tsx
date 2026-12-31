import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import {
  IconChart, IconChevronsLeft, IconGrid, IconInbox, IconLogout, IconMenu, IconPhone, IconSidebar, IconToday, IconWrench, Mark,
} from "./icons";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOBILE = "(max-width: 860px)";
const STORE = "sara.backoffice.sidebar";

const PAGE_NAMES: Record<string, string> = {
  "": "Overview", enquiries: "Enquiries", customers: "Customers", numbers: "Routing numbers", costs: "Costs", settings: "Settings",
};

const initials = (name: string) =>
  name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** One sidebar link. Collapsed: icon only, label kept for screen readers and shown as a tooltip on hover. */
function Item({ to, icon, label, count, countLabel, end }:
  { to: string; icon: ReactNode; label: string; count?: number; countLabel?: string; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className="nav-item" data-tip={label}>
      <span className="nav-icon">{icon}{!!count && <i className="nav-dot" aria-hidden="true" />}</span>
      <span className="label">{label}</span>
      {!!count && <span className="count" aria-label={countLabel}>{count}</span>}
    </NavLink>
  );
}

export function Layout({ me, setupOnly = false }: { me: string; setupOnly?: boolean }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const enquiries = useQuery({ queryKey: ["enquiries"], queryFn: api.enquiries, enabled: !setupOnly });
  const fresh = enquiries.data?.filter((e) => e.status === "new").length ?? 0;
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(STORE) === "collapsed"; } catch { return false; }
  });
  const [drawer, setDrawer] = useState(false);          // phones: the sidebar slides in over the page

  const toggleSidebar = () => {
    if (window.matchMedia(MOBILE).matches) { setDrawer((d) => !d); return; }
    setCollapsed((c) => {
      try { localStorage.setItem(STORE, c ? "open" : "collapsed"); } catch { /* private mode */ }
      return !c;
    });
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSidebar(); }
      if (e.key === "Escape") setDrawer(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => setDrawer(false), [location.pathname]);

  async function signOut() {
    await api.logout().catch(() => undefined);
    qc.clear();
    navigate("/signin", { replace: true });
  }

  const section = location.pathname.split("/")[1] ?? "";
  const detail = location.pathname.split("/").length > 2;
  const pageName = PAGE_NAMES[section] ?? "";

  return (
    <div className={`shell${collapsed ? " collapsed" : ""}${drawer ? " drawer-open" : ""}`}>
      <aside className="side" id="sidebar" aria-label="Main">
        <Link to="/" className="brand" data-tip="Iris back office">
          <Mark size={34} />
          <span className="label">Iris<small>by Larkspur · Back office</small></span>
        </Link>

        {!setupOnly && <nav className="side-nav" aria-label="Pages">
          <div className="group"><span className="label">Business</span></div>
          <Item to="/" end icon={<IconToday size={18} />} label="Overview" />
          <Item to="/enquiries" icon={<IconInbox size={18} />} label="Enquiries" count={fresh} countLabel={`${fresh} new`} />
          <Item to="/customers" icon={<IconGrid size={18} />} label="Customers" />
          <Item to="/numbers" icon={<IconPhone size={18} />} label="Routing numbers" />
          <div className="group"><span className="label">Admin</span></div>
          <Item to="/costs" icon={<IconChart size={18} />} label="Costs" />
          <Item to="/settings" icon={<IconWrench size={18} />} label="Settings" />
        </nav>}

        <div className="side-foot">
          <button type="button" className="nav-item" onClick={signOut} data-tip="Sign out">
            <span className="nav-icon"><IconLogout size={18} /></span><span className="label">Sign out</span>
          </button>
          <button type="button" className="nav-item collapse-btn" onClick={toggleSidebar} data-tip="Expand sidebar"
                  aria-controls="sidebar" aria-expanded={!collapsed} aria-keyshortcuts="Control+B Meta+B">
            <span className="nav-icon"><IconChevronsLeft size={18} /></span>
            <span className="label">{collapsed ? "Expand sidebar" : "Collapse sidebar"}</span>
          </button>
        </div>
      </aside>
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}

      <div className="workspace">
        <header className="topbar">
          <button type="button" className="icon-btn" onClick={toggleSidebar} data-collapse data-menu
                  aria-controls="sidebar" aria-expanded={!collapsed}
                  aria-label={collapsed ? "Expand the sidebar" : "Collapse the sidebar"}
                  title={`Show or hide the sidebar (${isMac ? "⌘" : "Ctrl"}+B)`}>
            <IconSidebar size={18} className="on-desk" /><IconMenu size={18} className="on-phone" />
          </button>
          <div className="crumbs">
            <span className="crumb-clinic">Back office</span>
            <span className="crumb-sep" aria-hidden="true">/</span>
            {detail ? <Link to={`/${section}`} className="crumb-clinic">{pageName}</Link>
                    : <span className="crumb-page">{pageName}</span>}
            {detail && <><span className="crumb-sep" aria-hidden="true">/</span><span className="crumb-page">Details</span></>}
          </div>
          <div className="top-actions">
            <span className="avatar" title={`Signed in as ${me}`}>{initials(me)}</span>
          </div>
        </header>
        <main>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
