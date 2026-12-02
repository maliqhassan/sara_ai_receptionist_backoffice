import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { api } from "../api";
import { IconGrid, IconInbox, IconPhone, IconToday, IconWrench } from "./icons";

export function Layout({ me }: { me: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const enquiries = useQuery({ queryKey: ["enquiries"], queryFn: api.enquiries });
  const fresh = enquiries.data?.filter((e) => e.status === "new").length ?? 0;

  async function signOut() {
    await api.logout().catch(() => undefined);
    qc.clear();
    navigate("/signin", { replace: true });
  }

  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand">Sara<span className="tag">Back office</span><small>{me}</small></div>
        <NavLink to="/" end><span className="ni"><IconToday />Overview</span></NavLink>
        <NavLink to="/enquiries">
          <span className="ni"><IconInbox />Enquiries</span>
          {fresh > 0 && <span className="count" aria-label={`${fresh} new`}>{fresh}</span>}
        </NavLink>
        <NavLink to="/customers"><span className="ni"><IconGrid />Customers</span></NavLink>
        <NavLink to="/numbers"><span className="ni"><IconPhone />Routing numbers</span></NavLink>
        <NavLink to="/settings"><span className="ni"><IconWrench />Settings</span></NavLink>
        <div className="grow" />
        <button className="signout" onClick={signOut}>Sign out</button>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
