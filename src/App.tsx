import { createContext, useContext, useState } from "react";
import { BadgeCheck, Boxes, Building2, CalendarRange, FlaskConical, Inbox, LayoutDashboard, ListChecks, Mails, Package, ScrollText, Send, Ship, TreePine, Users } from "lucide-react";
import { useDesk } from "./store";
import { config } from "./config";
import { dayLong } from "./engine/format";
import { Overview } from "./views/Overview";
import { Intake } from "./views/Intake";
import { Shipments } from "./views/Shipments";
import { ShipmentFile } from "./views/ShipmentFile";
import { Chases } from "./views/Chases";
import { Rules } from "./views/Rules";
import { Suppliers } from "./views/Suppliers";
import { useSales } from "./sales/store";
import { SalesOverview } from "./sales/views/SalesOverview";
import { Inbox as SalesInbox } from "./sales/views/Inbox";
import { MessageView } from "./sales/views/MessageView";
import { Customers } from "./sales/views/Customers";
import { usePlanner } from "./planner/store";
import { PlanHome } from "./planner/views/PlanHome";
import { Products } from "./planner/views/Products";
import { ProductView } from "./planner/views/ProductView";
import { StockHealth } from "./planner/views/StockHealth";
import { Season } from "./planner/views/Season";
import { Scenarios } from "./planner/views/Scenarios";

export type View = {
  name: "overview" | "intake" | "shipments" | "file" | "chases" | "rules" | "suppliers" | "sales" | "inbox" | "message" | "customers"
    | "plan" | "products" | "product" | "health" | "season" | "scenarios";
  id?: string;
};
const SALES_VIEWS: View["name"][] = ["sales", "inbox", "message", "customers"];
const PLAN_VIEWS: View["name"][] = ["plan", "products", "product", "health", "season", "scenarios"];
const Nav = createContext<(v: View) => void>(() => {});
export const useNav = () => useContext(Nav);

const ITEMS: { name: View["name"]; label: string; icon: typeof Inbox }[] = [
  { name: "overview", label: "Overview", icon: LayoutDashboard },
  { name: "intake", label: "Live intake", icon: Inbox },
  { name: "shipments", label: "Shipments", icon: Ship },
  { name: "chases", label: "Supplier chases", icon: Send },
];
const ITEMS_2: typeof ITEMS = [
  { name: "rules", label: "Rules", icon: ScrollText },
  { name: "suppliers", label: "Supplier scorecard", icon: Building2 },
];
const SALES_ITEMS: typeof ITEMS = [
  { name: "sales", label: "Sales overview", icon: LayoutDashboard },
  { name: "inbox", label: "Inbox", icon: Inbox },
  { name: "customers", label: "Customers", icon: Users },
];
const PLAN_ITEMS: typeof ITEMS = [
  { name: "plan", label: "This week", icon: ListChecks },
  { name: "products", label: "Products", icon: Package },
  { name: "health", label: "Stock health", icon: Boxes },
  { name: "season", label: "Season tracker", icon: TreePine },
  { name: "scenarios", label: "Scenarios", icon: FlaskConical },
];

export default function App() {
  const [view, setView] = useState<View>({ name: "overview" });
  const { status, chases, toast } = useDesk();
  const attention = [...status.values()].filter((s) => s === "needs-attention" || s === "docs-missing").length;
  const waiting = chases.filter((c) => c.status !== "uploaded").length;
  const sales = useSales();
  const needsPerson = sales.items.filter((i) => i.status === "needs-attention").length;
  const planner = usePlanner();
  const go = (v: View) => { setView(v); window.scrollTo({ top: 0 }); };
  const active = view.name === "file" ? "shipments" : view.name === "message" ? "inbox" : view.name === "product" ? "products" : view.name;
  const tool = SALES_VIEWS.includes(view.name) ? "sales" : PLAN_VIEWS.includes(view.name) ? "plan" : "inbound";

  const navBtn = (it: (typeof ITEMS)[number]) => (
    <button key={it.name} aria-current={active === it.name ? "page" : undefined} onClick={() => go({ name: it.name })}>
      <it.icon size={17} aria-hidden /> {it.label}
      {it.name === "shipments" && attention > 0 && <span className="count">{attention}</span>}
      {it.name === "chases" && waiting > 0 && <span className="count" style={{ background: "#3b5b73" }}>{waiting}</span>}
      {it.name === "inbox" && needsPerson > 0 && <span className="count">{needsPerson}</span>}
      {it.name === "plan" && planner.actions.length > 0 && <span className="count" style={{ background: "#3b5b73" }}>{planner.actions.length}</span>}
    </button>
  );

  return (
    <Nav.Provider value={go}>
      <div className="app">
        <nav className="rail" aria-label="Main">
          <div className="brand">
            <div className="brand-mark">Z</div>
            <div><b>{config.productName}</b><span>{tool === "sales" ? "Sales Inbox Agent" : tool === "plan" ? "Stock & Season Planner" : "Inbound Document Desk"}</span></div>
          </div>
          <div className="tool-switch" role="group" aria-label="Tool">
            <button aria-pressed={tool === "inbound"} onClick={() => go({ name: "overview" })}><Ship size={13} aria-hidden /> Inbound</button>
            <button aria-pressed={tool === "sales"} onClick={() => go({ name: "sales" })}><Mails size={13} aria-hidden /> Sales</button>
            <button aria-pressed={tool === "plan"} onClick={() => go({ name: "plan" })}><CalendarRange size={13} aria-hidden /> Planning</button>
          </div>
          {tool === "inbound" ? (
            <>
              <div className="nav">{ITEMS.map(navBtn)}</div>
              <div className="nav-sep" />
              <div className="nav">{ITEMS_2.map(navBtn)}</div>
            </>
          ) : <div className="nav">{(tool === "sales" ? SALES_ITEMS : PLAN_ITEMS).map(navBtn)}</div>}
          <div className="rail-foot">
            <b>{config.clientName}</b>
            {tool === "sales" ? "Inside sales · 5 country desks" : tool === "plan" ? "Buying · 4 buyers" : "Purchasing administration"}
            <div><span className="demo-pill">Demo · synthetic data</span></div>
          </div>
        </nav>
        <div className="main">
          {view.name === "overview" && <Overview />}
          {view.name === "intake" && <Intake />}
          {view.name === "shipments" && <Shipments />}
          {view.name === "file" && view.id && <ShipmentFile id={view.id} />}
          {view.name === "chases" && <Chases />}
          {view.name === "rules" && <Rules />}
          {view.name === "suppliers" && <Suppliers />}
          {view.name === "sales" && <SalesOverview />}
          {view.name === "inbox" && <SalesInbox />}
          {view.name === "message" && view.id && <MessageView key={view.id} id={view.id} />}
          {view.name === "customers" && <Customers key={view.id ?? "all"} id={view.id} />}
          {view.name === "plan" && <PlanHome />}
          {view.name === "products" && <Products />}
          {view.name === "product" && view.id && <ProductView key={view.id} id={view.id} />}
          {view.name === "health" && <StockHealth />}
          {view.name === "season" && <Season />}
          {view.name === "scenarios" && <Scenarios />}
        </div>
      </div>
      {toast && <div className="toast" role="status"><BadgeCheck size={17} aria-hidden /> {toast}</div>}
    </Nav.Provider>
  );
}

export function Topbar({ title, sub, right }: { title: string; sub?: string; right?: string }) {
  return (
    <header className="topbar">
      <div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      <div className="right"><span className="live-dot" aria-hidden /> {right ?? "Mailbox connected"} · {dayLong(config.today)}</div>
    </header>
  );
}
