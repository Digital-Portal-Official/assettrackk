import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowDownToLine, ArrowLeftRight, ArrowUpRight, BadgeCheck, Box,
  CalendarDays, Camera, Check, ChevronDown, CircleAlert, ClipboardCheck,
  Clock3, Download, FileSpreadsheet, Filter, Laptop, LogOut, MapPin,
  MoreHorizontal, Pencil, Plus, QrCode, Search,
  Settings2, ShieldCheck, Tag, Trash2, Truck, Wrench, X
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const initialForm = {
  name: "", category: "laptops", serialNumber: "", purchaseDate: new Date().toISOString().slice(0, 10),
  purchaseCost: "", salvageValue: "0", usefulLife: "5", depreciationMethod: "straight_line",
  location: "", custodian: "", department: ""
};
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const fullCurrency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const dateText = (date) => date ? new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
const categoryName = (value = "") => value.charAt(0).toUpperCase() + value.slice(1);

async function request(path, { token, ...options } = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || "The request could not be completed.");
  }
  const type = response.headers.get("content-type") || "";
  return type.includes("application/json") ? response.json() : response.blob();
}

function IconButton({ title, onClick, children, className = "" }) {
  return <button aria-label={title} title={title} onClick={onClick} className={`icon-button ${className}`}>{children}</button>;
}

function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      onLogin(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-shell">
      <div className="login-card">
        <div className="brand-mark large"><Box size={24} /></div>
        <div className="eyebrow">LEDGER · FIXED ASSETS</div>
        <h1>Sign in to AssetTrack</h1>
        <p className="muted">Manage assets, custody, and depreciation in one place.</p>
        <form onSubmit={submit} className="login-form">
          <label>Email address<input required autoComplete="username" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@gmail.com" /></label>
          <label>Password<input required autoComplete="current-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" /></label>
          {error && <div className="inline-error"><CircleAlert size={16} />{error}</div>}
          <button className="button primary full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}<ArrowUpRight size={16} /></button>
        </form>
        <div className="login-foot"><ShieldCheck size={15} /> Secure administrator access</div>
      </div>
    </main>
  );
}

function App() {
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ledger-session") || "null"); } catch { return null; }
  });
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fatalError, setFatalError] = useState("");
  const [toast, setToast] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [page, setPage] = useState("overview");
  const [selected, setSelected] = useState(null);
  const [drawer, setDrawer] = useState("");
  const [modal, setModal] = useState("");
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lookup, setLookup] = useState("");
  const [scannerError, setScannerError] = useState("");
  const scannerRef = useRef(null);
  const toastTimer = useRef(null);

  const token = session?.token;
  const showToast = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3200);
  }, []);

  const loadAssets = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setFatalError("");
    try {
      const result = await request("/assets", { token });
      setAssets(result.assets);
    } catch (error) {
      setFatalError(error.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadAssets(); }, [loadAssets]);
  useEffect(() => {
    if (!session) return undefined;
    const tag = new URLSearchParams(window.location.search).get("tag");
    if (!tag) return undefined;
    request(`/assets/lookup/${encodeURIComponent(tag)}`, { token: session.token })
      .then(({ asset }) => { setSelected(asset); setDrawer("detail"); })
      .catch((error) => showToast(error.message));
    window.history.replaceState({}, "", window.location.pathname);
    return undefined;
  }, [session, showToast]);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const dueAssets = useMemo(() => assets.filter((asset) => asset.status !== "retired" &&
    (!asset.lastAuditedAt || Date.now() - new Date(asset.lastAuditedAt).getTime() > 365 * 86400000)), [assets]);
  const totals = useMemo(() => assets.reduce((sum, asset) => ({
    cost: sum.cost + asset.purchaseCost,
    book: sum.book + asset.currentBookValue,
    active: sum.active + (asset.status === "active" ? 1 : 0)
  }), { cost: 0, book: 0, active: 0 }), [assets]);
  const filtered = useMemo(() => assets.filter((asset) => {
    const term = query.toLowerCase().trim();
    const matchesSearch = !term || [asset.name, asset.tag, asset.serialNumber, asset.location, asset.custodian]
      .some((value) => value?.toLowerCase().includes(term));
    return matchesSearch && (statusFilter === "all" || asset.status === statusFilter) &&
      (categoryFilter === "all" || asset.category === categoryFilter);
  }), [assets, query, statusFilter, categoryFilter]);
  const locations = useMemo(() => [...new Set(assets.map((asset) => asset.location).filter(Boolean))], [assets]);

  function onLogin(result) {
    localStorage.setItem("ledger-session", JSON.stringify(result));
    setSession(result);
    setFatalError("");
  }
  function logout() {
    localStorage.removeItem("ledger-session");
    setSession(null);
    setAssets([]);
    setSelected(null);
    setDrawer("");
    setModal("");
    setPage("overview");
  }
  function openCreate() {
    setForm(initialForm);
    setEditing(false);
    setDrawer("form");
  }
  function openEdit(asset) {
    setSelected(asset);
    setForm({
      name: asset.name, category: asset.category, serialNumber: asset.serialNumber || "",
      purchaseDate: new Date(asset.purchaseDate).toISOString().slice(0, 10),
      purchaseCost: String(asset.purchaseCost), salvageValue: String(asset.salvageValue),
      usefulLife: String(asset.usefulLife), depreciationMethod: asset.depreciationMethod,
      location: asset.location, custodian: asset.custodian || "", department: asset.department || ""
    });
    setEditing(true);
    setDrawer("form");
  }
  async function submitAsset(event) {
    event.preventDefault();
    setSaving(true);
    const payload = { ...form, purchaseCost: Number(form.purchaseCost), salvageValue: Number(form.salvageValue), usefulLife: Number(form.usefulLife) };
    try {
      const result = await request(editing ? `/assets/${selected._id}` : "/assets", {
        token, method: editing ? "PATCH" : "POST", body: JSON.stringify(payload)
      });
      setSelected(result.asset);
      await loadAssets();
      setDrawer(editing ? "detail" : "");
      showToast(editing ? "Asset details updated." : "Asset registered.");
    } catch (error) {
      showToast(error.message);
    } finally {
      setSaving(false);
    }
  }
  async function updateAsset(path, payload, successMessage) {
    if (!selected) return;
    try {
      const result = await request(`/assets/${selected._id}/${path}`, { token, method: "POST", body: JSON.stringify(payload) });
      setSelected(result.asset);
      await loadAssets();
      showToast(successMessage);
      setModal("");
    } catch (error) { showToast(error.message); }
  }
  async function deleteAssetRecord(path, confirmation, successMessage) {
    if (!selected || !window.confirm(confirmation)) return;
    try {
      const result = await request(path, { token, method: "DELETE" });
      setSelected(result.asset);
      await loadAssets();
      showToast(successMessage);
    } catch (error) {
      showToast(error.message);
    }
  }
  function deleteTransfer(transferId) {
    return deleteAssetRecord(
      `/assets/${selected._id}/transfers/${transferId}`,
      "Delete this transfer history entry? If it is the latest transfer, the asset's custody will be restored from the previous entry when available.",
      "Transfer history entry deleted."
    );
  }
  function deleteMaintenanceLog(maintenanceId) {
    return deleteAssetRecord(
      `/assets/${selected._id}/maintenance/${maintenanceId}`,
      "Delete this maintenance log?",
      "Maintenance log deleted."
    );
  }
  function clearAudit() {
    return deleteAssetRecord(
      `/assets/${selected._id}/audit`,
      "Clear this audit verification and its notes?",
      "Audit verification cleared."
    );
  }
  async function changeStatus(status) {
    try {
      const result = await request(`/assets/${selected._id}/status`, { token, method: "PATCH", body: JSON.stringify({ status }) });
      setSelected(result.asset);
      await loadAssets();
      showToast("Asset status updated.");
    } catch (error) { showToast(error.message); }
  }
  async function lookupAsset(tag) {
    const cleanTag = tag.trim();
    if (!cleanTag) return;
    try {
      const result = await request(`/assets/lookup/${encodeURIComponent(cleanTag)}`, { token });
      setSelected(result.asset);
      setDrawer("detail");
      setModal("");
      setLookup("");
      setScannerError("");
    } catch (error) {
      setScannerError(error.message);
    }
  }
  async function exportFile(path, filename) {
    try {
      const blob = await request(path, { token });
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Export downloaded.");
    } catch (error) { showToast(error.message); }
  }
  function openQr(asset) {
    setSelected(asset);
    setModal("qr");
  }
  async function printQr(asset) {
    const printWindow = window.open("", "_blank", "width=480,height=600");
    if (!printWindow) return showToast("Allow pop-ups to print this QR tag.");
    try {
      const blob = await request(`/assets/${asset._id}/qr.png`, { token });
      const url = URL.createObjectURL(blob);
      printWindow.opener = null;
      const title = printWindow.document.createElement("title");
      title.textContent = `${asset.tag} · QR tag`;
      const main = printWindow.document.createElement("main");
      main.style.cssText = "font:14px Arial,sans-serif;text-align:center;padding:32px";
      const heading = printWindow.document.createElement("h1");
      heading.style.fontSize = "18px";
      heading.textContent = asset.name;
      const tag = printWindow.document.createElement("p");
      tag.textContent = asset.tag;
      const image = printWindow.document.createElement("img");
      image.style.width = "280px";
      image.src = url;
      image.onload = () => printWindow.print();
      const location = printWindow.document.createElement("p");
      location.textContent = asset.location;
      main.append(heading, tag, image, location);
      printWindow.document.head.append(title);
      printWindow.document.body.append(main);
      printWindow.addEventListener("afterprint", () => URL.revokeObjectURL(url), { once: true });
    } catch (error) {
      printWindow.close();
      showToast(error.message);
    }
  }
  async function downloadQr(asset) {
    try {
      const blob = await request(`/assets/${asset._id}/qr.png`, { token });
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = `${asset.tag}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { showToast(error.message); }
  }

  useEffect(() => {
    if (modal !== "scanner") return undefined;
    let scanner;
    let cancelled = false;
    setScannerError("");
    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        scanner = new Html5Qrcode("asset-qr-reader");
        scannerRef.current = scanner;
        await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 240, height: 240 } }, async (decoded) => {
          try {
            await scanner.stop();
            const parsed = new URL(decoded);
            const tag = parsed.searchParams.get("tag") || decoded;
            lookupAsset(tag);
          } catch {
            if (!decoded.startsWith("http")) lookupAsset(decoded);
            else setScannerError("That QR code does not contain an AssetTrack tag.");
          }
        }, () => {});
      } catch (error) {
        if (!cancelled) setScannerError(error.message || "Camera access is unavailable. Enter the tag manually.");
      }
    })();
    return () => {
      cancelled = true;
      if (scannerRef.current?.isScanning) scannerRef.current.stop().catch(() => {});
      scannerRef.current = null;
    };
  }, [modal]);

  if (!session) return <Login onLogin={onLogin} />;

  const title = page === "overview" ? "Overview" : page === "assets" ? "Asset register" : "Audit report";
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Box size={19} /></div><div><strong>Ledger</strong><span>ASSETTRACK</span></div></div>
        <div className="workspace-label">WORKSPACE <ChevronDown size={13} /></div>
        <div className="workspace-card"><div className="workspace-icon">N</div><div><strong>Northstar Group</strong><small>Fixed assets</small></div><MoreHorizontal size={17} /></div>
        <nav className="side-nav" aria-label="Main navigation">
          <span className="nav-caption">WORKSPACE</span>
          <button className={page === "overview" ? "nav-item selected" : "nav-item"} onClick={() => setPage("overview")}><Activity size={17} />Overview</button>
          <button className={page === "assets" ? "nav-item selected" : "nav-item"} onClick={() => setPage("assets")}><Box size={17} />Asset register<span className="nav-count">{assets.length}</span></button>
          <button className={page === "audit" ? "nav-item selected" : "nav-item"} onClick={() => setPage("audit")}><ClipboardCheck size={17} />Audit report{dueAssets.length > 0 && <span className="nav-dot" />}</button>
          <span className="nav-caption nav-caption-lower">TOOLS</span>
          <button className="nav-item" onClick={() => exportFile(`/assets/depreciation.csv${filterQuery()}`, "ledger-depreciation-summary.csv")}><FileSpreadsheet size={17} />Depreciation export</button>
          <button className="nav-item" onClick={() => setModal("scanner")}><QrCode size={17} />Scan QR tag</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="plan-badge"><ShieldCheck size={17} /><div><strong>Administrator</strong><small>All permissions enabled</small></div></div>
          <div className="side-user"><div className="avatar">{session.user.email.slice(0, 1).toUpperCase()}</div><div className="user-info"><strong>{session.user.email}</strong><small>Workspace admin</small></div></div>
          <button className="button secondary sidebar-signout" onClick={logout}><LogOut size={15} /><span>Sign out</span></button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar"><div className="mobile-brand"><div className="brand-mark"><Box size={18} /></div><strong>Ledger</strong></div><div className="breadcrumb">Workspace <span>/</span> <strong>{title}</strong></div><div className="top-actions"><span className="sync-state"><span /> All changes saved</span><button className="button secondary top-export" onClick={() => exportFile(`/assets/export.csv${filterQuery()}`, "ledger-assets.csv")}><Download size={15} />Export</button><button className="button primary top-add" onClick={openCreate}><Plus size={16} />Add asset</button><button className="button secondary mobile-signout" onClick={logout}><LogOut size={15} /><span>Sign out</span></button></div></header>
        <section className="content">
          {fatalError && <div className="error-banner"><CircleAlert size={17} /><span>{fatalError}</span><button onClick={loadAssets}>Retry</button></div>}
          {page === "overview" && <>
            <div className="page-heading"><div><div className="eyebrow">ASSET ACCOUNTING <span>·</span> FY {new Date().getFullYear()}</div><h1>Good morning<span className="heading-period">.</span></h1><p className="muted">Here’s your fixed asset position at a glance.</p></div><div className="heading-date"><CalendarDays size={15} />{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</div></div>
            <div className="kpi-grid">
              <Kpi label="Total purchase value" value={currency.format(totals.cost)} note={`${assets.length} registered assets`} icon={<Box size={17} />} color="blue" />
              <Kpi label="Net book value" value={currency.format(totals.book)} note="Current depreciated value" icon={<ArrowDownToLine size={17} />} color="violet" />
              <Kpi label="Active assets" value={String(totals.active)} note={`${assets.length - totals.active} require attention`} icon={<BadgeCheck size={17} />} color="green" />
              <Kpi label="Audits due" value={String(dueAssets.length)} note={dueAssets.length ? "Review verification status" : "Everything is up to date"} icon={<ClipboardCheck size={17} />} color="amber" />
            </div>
            <div className="overview-grid">
              <section className="panel recent-panel"><div className="panel-heading"><div><h2>Recent assets</h2><p>Latest additions to your register</p></div><button className="text-button" onClick={() => setPage("assets")}>View register <ArrowUpRight size={14} /></button></div>{loading ? <TableSkeleton /> : assets.length ? <AssetTable assets={assets.slice(0, 5)} onSelect={(asset) => { setSelected(asset); setDrawer("detail"); }} /> : <EmptyState onAdd={openCreate} />}</section>
              <section className="panel audit-panel"><div className="panel-heading"><div><h2>Audit attention</h2><p>Assets without a recent verification</p></div><span className="count-chip">{dueAssets.length} due</span></div>{dueAssets.length ? <div className="attention-list">{dueAssets.slice(0, 5).map((asset) => <button className="attention-row" key={asset._id} onClick={() => { setSelected(asset); setDrawer("detail"); }}><div className="attention-icon"><Tag size={16} /></div><div className="attention-copy"><strong>{asset.name}</strong><small>{asset.tag} · {asset.location}</small></div><span className="due-label"><Clock3 size={12} />Due</span></button>)}</div> : <div className="good-state"><div><Check size={19} /></div><strong>All caught up</strong><span>No assets need an audit right now.</span></div>}<button className="button secondary full audit-button" onClick={() => setPage("audit")}>Open audit report <ArrowUpRight size={14} /></button></section>
            </div>
            <div className="footer-note"><ShieldCheck size={14} /> Book values are calculated using each asset’s configured depreciation method.</div>
          </>}
          {page === "assets" && <div className="register-view"><div className="page-heading compact"><div><div className="eyebrow">RECORDS <span>·</span> {filtered.length} RESULTS</div><h1>Asset register</h1><p className="muted">A complete view of your organization’s fixed assets.</p></div><button className="button primary" onClick={openCreate}><Plus size={16} />Register asset</button></div><div className="panel register-panel"><div className="filter-bar"><div className="search-field"><Search size={17} /><input aria-label="Search assets" placeholder="Search by name, tag, serial or location…" value={query} onChange={(e) => setQuery(e.target.value)} /><kbd>⌘ K</kbd></div><div className="filter-controls"><Filter size={15} /><select aria-label="Filter by category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}><option value="all">All categories</option>{["laptops", "machinery", "furniture", "vehicles", "other"].map((c) => <option key={c} value={c}>{categoryName(c)}</option>)}</select><select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">All statuses</option>{["active", "in_maintenance", "audit_pending", "retired"].map((s) => <option key={s} value={s}>{statusName(s)}</option>)}</select><IconButton title="Scan tag" onClick={() => setModal("scanner")}><Camera size={16} /></IconButton></div></div>{loading ? <TableSkeleton /> : filtered.length ? <AssetTable assets={filtered} onSelect={(asset) => { setSelected(asset); setDrawer("detail"); }} /> : <EmptyState onAdd={openCreate} isSearch={Boolean(query || statusFilter !== "all" || categoryFilter !== "all")} />}</div><div className="table-foot"><span>Showing <strong>{filtered.length}</strong> of <strong>{assets.length}</strong> assets</span><span><span className="dot-green" />Values shown in USD</span></div></div>}
          {page === "audit" && <div className="register-view"><div className="page-heading compact"><div><div className="eyebrow">CONTROLS <span>·</span> VERIFICATION</div><h1>Audit report</h1><p className="muted">Assets not physically verified in the last 12 months.</p></div><button className="button secondary" onClick={() => exportFile("/assets/audit-report.csv", "ledger-audit-report.csv")}><Download size={15} />Export report</button></div><div className="audit-summary"><div className="audit-summary-icon"><ClipboardCheck size={19} /></div><div><strong>{dueAssets.length} assets need verification</strong><span>{assets.length - dueAssets.length} assets verified within the last 12 months</span></div><div className="audit-progress"><div><span style={{ width: `${assets.length ? ((assets.length - dueAssets.length) / assets.length) * 100 : 0}%` }} /></div><small>{assets.length ? Math.round(((assets.length - dueAssets.length) / assets.length) * 100) : 0}% verified</small></div></div><div className="panel register-panel">{dueAssets.length ? <AssetTable assets={dueAssets} onSelect={(asset) => { setSelected(asset); setDrawer("detail"); }} showAudit /> : <div className="good-state audit-empty"><div><Check size={19} /></div><strong>Audit coverage is current</strong><span>All active assets have been verified in the last 12 months.</span></div>}</div></div>}
        </section>
      </main>

      {drawer && <div className="drawer-backdrop" onClick={() => setDrawer("")}><aside className="drawer" onClick={(e) => e.stopPropagation()}>{drawer === "detail" && selected ? <DetailDrawer asset={selected} onClose={() => setDrawer("")} onEdit={() => openEdit(selected)} onQr={() => openQr(selected)} onTransfer={() => setModal("transfer")} onMaintenance={() => setModal("maintenance")} onAudit={() => setModal("audit")} onStatus={changeStatus} onDeleteTransfer={deleteTransfer} onDeleteMaintenance={deleteMaintenanceLog} onClearAudit={clearAudit} /> : drawer === "form" ? <AssetForm form={form} setForm={setForm} editing={editing} saving={saving} onClose={() => setDrawer("")} onSubmit={submitAsset} /> : null}</aside></div>}

      {modal === "qr" && selected && <Modal title="Asset QR tag" onClose={() => setModal("")}><div className="qr-sheet"><QrImage asset={selected} token={token} /><div className="eyebrow">{selected.tag}</div><h3>{selected.name}</h3><p>{selected.location} · {selected.serialNumber || "No serial number"}</p><div className="qr-actions"><button className="button secondary" onClick={() => downloadQr(selected)}><Download size={15} />Download PNG</button><button className="button primary" onClick={() => printQr(selected)}><QrCode size={15} />Print tag</button></div></div></Modal>}
      {modal === "scanner" && <Modal title="Scan an asset tag" onClose={() => { setModal(""); setScannerError(""); }}><div className="scanner-body"><div id="asset-qr-reader" className="qr-reader" /><p className="scanner-tip"><Camera size={15} />Point your camera at an AssetTrack QR tag.</p><div className="form-divider"><span>or enter a tag manually</span></div><form className="lookup-form" onSubmit={(e) => { e.preventDefault(); lookupAsset(lookup); }}><input autoFocus aria-label="Asset tag" placeholder="LAT-2026-0001" value={lookup} onChange={(e) => setLookup(e.target.value)} /><button className="button primary">Find asset</button></form>{scannerError && <div className="inline-error"><CircleAlert size={15} />{scannerError}</div>}</div></Modal>}
      {modal === "transfer" && selected && <WorkflowModal title="Transfer custody" icon={<ArrowLeftRight size={17} />} onClose={() => setModal("")} onSubmit={(payload) => updateAsset("transfer", payload, "Custody transfer recorded.")} fields={[{ name: "user", label: "New custodian", placeholder: "Full name" }, { name: "department", label: "Department", placeholder: "e.g. Engineering" }, { name: "location", label: "New location", placeholder: "Building or site", required: true }, { name: "notes", label: "Transfer notes", placeholder: "Optional context", textarea: true }]} />}
      {modal === "maintenance" && selected && <WorkflowModal title="Log maintenance" icon={<Wrench size={17} />} onClose={() => setModal("")} onSubmit={(payload) => updateAsset("maintenance", { ...payload, cost: Number(payload.cost || 0) }, "Maintenance log added.")} fields={[{ name: "type", label: "Maintenance type", select: ["preventive", "repair", "inspection"] }, { name: "vendor", label: "Vendor", placeholder: "Service provider" }, { name: "cost", label: "Cost (USD)", type: "number", placeholder: "0.00" }, { name: "notes", label: "Notes", placeholder: "Work performed", textarea: true }]} />}
      {modal === "audit" && selected && <WorkflowModal title="Verify asset" icon={<ClipboardCheck size={17} />} onClose={() => setModal("")} onSubmit={(payload) => updateAsset("audit", payload, "Asset verification recorded.")} fields={[{ name: "notes", label: "Audit notes", placeholder: "Condition, location confirmation, or discrepancies", textarea: true }]} submitLabel="Confirm verification" />}
      {toast && <div className="toast"><Check size={16} />{toast}</div>}
    </div>
  );

  function filterQuery() {
    const params = new URLSearchParams();
    if (query) params.set("search", query);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (categoryFilter !== "all") params.set("category", categoryFilter);
    return params.size ? `?${params}` : "";
  }
}

function Kpi({ label, value, note, icon, color }) {
  return <div className="kpi-card"><div className={`kpi-icon ${color}`}>{icon}</div><span className="kpi-label">{label}</span><strong className="kpi-value">{value}</strong><span className="kpi-note">{note}</span><span className={`kpi-corner ${color}`}><ArrowUpRight size={14} /></span></div>;
}

function QrImage({ asset, token }) {
  const [imageUrl, setImageUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let url = "";
    request(`/assets/${asset._id}/qr.png`, { token })
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setImageUrl(url);
      })
      .catch((err) => { if (active) setError(err.message); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset._id, token]);
  return <div className="qr-image-wrap">{imageUrl ? <img src={imageUrl} alt={`QR code for ${asset.tag}`} /> : error ? <span className="muted small">{error}</span> : <span className="muted small">Generating QR tag…</span>}</div>;
}

function statusName(status) {
  return ({ active: "Active", in_maintenance: "In maintenance", audit_pending: "Audit pending", retired: "Retired" })[status] || status;
}
function StatusPill({ status }) {
  return <span className={`status-pill status-${status}`}><span />{statusName(status)}</span>;
}
function AssetTable({ assets, onSelect, showAudit = false }) {
  return <div className="table-scroll"><table className="asset-table"><thead><tr><th>ASSET</th><th>TAG / SERIAL</th><th>CATEGORY</th><th>LOCATION</th><th>BOOK VALUE</th><th>STATUS</th><th>{showAudit ? "LAST AUDIT" : "PURCHASED"}</th><th /></tr></thead><tbody>{assets.map((asset) => <tr key={asset._id} onClick={() => onSelect(asset)}><td><div className="asset-name-cell"><span className="asset-type-icon">{asset.category === "vehicles" ? <Truck size={17} /> : asset.category === "laptops" ? <Laptop size={17} /> : <Box size={17} />}</span><span><strong>{asset.name}</strong><small>{asset.custodian || "Unassigned"}</small></span></div></td><td><span className="mono tag-value">{asset.tag}</span><small className="sub-value">{asset.serialNumber || "—"}</small></td><td>{categoryName(asset.category)}</td><td><span className="location-cell"><MapPin size={13} />{asset.location}</span></td><td className="money">{fullCurrency.format(asset.currentBookValue)}</td><td><StatusPill status={asset.status} /></td><td>{dateText(showAudit ? asset.lastAuditedAt : asset.purchaseDate)}</td><td><MoreHorizontal size={17} className="row-more" /></td></tr>)}</tbody></table></div>;
}
function TableSkeleton() {
  return <div className="skeleton-list">{[0, 1, 2, 3].map((row) => <div className="skeleton-row" key={row}><span /><span /><span /><span /></div>)}</div>;
}
function EmptyState({ onAdd, isSearch = false }) {
  return <div className="empty-state"><div className="empty-icon"><Box size={21} /></div><strong>{isSearch ? "No assets match your filters" : "Your asset register is ready"}</strong><span>{isSearch ? "Try adjusting your search or filters." : "Add your first asset to start tracking your fixed-asset ledger."}</span>{!isSearch && <button className="button primary" onClick={onAdd}><Plus size={15} />Add first asset</button>}</div>;
}

function DetailDrawer({ asset, onClose, onEdit, onQr, onTransfer, onMaintenance, onAudit, onStatus, onDeleteTransfer, onDeleteMaintenance, onClearAudit }) {
  return <>
    <div className="drawer-header"><div className="eyebrow">ASSET RECORD <span>·</span> {asset.tag}</div><IconButton title="Close details" onClick={onClose}><X size={18} /></IconButton></div>
    <div className="detail-scroll">
      <div className="detail-title"><div className="detail-type-icon"><Box size={21} /></div><div><h2>{asset.name}</h2><p>{categoryName(asset.category)} · {asset.serialNumber || "No serial number"}</p></div><IconButton title="Edit asset" onClick={onEdit}><Pencil size={16} /></IconButton></div>
      <div className="detail-status"><StatusPill status={asset.status} /><button className="link-button" onClick={() => onQr()}><QrCode size={15} />QR tag</button></div>
      <div className="detail-value-grid"><div><span>Purchase value</span><strong className="money">{fullCurrency.format(asset.purchaseCost)}</strong></div><div><span>Net book value</span><strong className="money book-value">{fullCurrency.format(asset.currentBookValue)}</strong></div></div>
      <section className="detail-section"><div className="section-title"><h3>Asset information</h3><Settings2 size={15} /></div><DetailRow label="Asset tag" value={asset.tag} mono /><DetailRow label="Serial number" value={asset.serialNumber || "—"} /><DetailRow label="Purchase date" value={dateText(asset.purchaseDate)} /><DetailRow label="Useful life" value={`${asset.usefulLife} years`} /><DetailRow label="Depreciation" value={asset.depreciationMethod === "straight_line" ? "Straight-line" : "Declining balance"} /><DetailRow label="Salvage value" value={fullCurrency.format(asset.salvageValue)} /></section>
      <section className="detail-section">
        <div className="section-title"><h3>Custody & location</h3><button className="link-button" onClick={onTransfer}><ArrowLeftRight size={14} />Transfer</button></div>
        <DetailRow label="Custodian" value={asset.custodian || "Unassigned"} /><DetailRow label="Department" value={asset.department || "—"} /><DetailRow label="Location" value={asset.location} />
        <div className="history-title">TRANSFER HISTORY</div>
        {asset.transferHistory?.length ? [...asset.transferHistory].reverse().map((entry, index) => (
          <div className="history-row" key={entry._id || `${entry.timestamp}-${index}`}>
            <span className="history-dot" />
            <div><strong>{entry.user || "Unassigned"} · {entry.location}</strong><small>{dateText(entry.timestamp)}{entry.department ? ` · ${entry.department}` : ""}{entry.notes ? ` · ${entry.notes}` : ""}</small></div>
            <IconButton title="Delete transfer history entry" onClick={() => onDeleteTransfer(entry._id)}><Trash2 size={14} /></IconButton>
          </div>
        )) : <p className="muted small">No transfer history.</p>}
      </section>
      <section className="detail-section">
        <div className="section-title"><h3>Maintenance</h3><button className="link-button" onClick={onMaintenance}><Plus size={14} />Add log</button></div>
        {asset.maintenanceLogs?.length ? [...asset.maintenanceLogs].reverse().map((log) => (
          <div className="maintenance-row" key={log._id}>
            <Wrench size={15} />
            <div><strong>{categoryName(log.type)} · {log.vendor || "No vendor"}</strong><small>{dateText(log.performedAt)} · {fullCurrency.format(log.cost)}{log.notes ? ` · ${log.notes}` : ""}</small></div>
            <IconButton title="Delete maintenance log" onClick={() => onDeleteMaintenance(log._id)}><Trash2 size={14} /></IconButton>
          </div>
        )) : <p className="muted small">No maintenance logs yet.</p>}
      </section>
      <section className="detail-section">
        <div className="section-title"><h3>Audit verification</h3><button className="link-button" onClick={onAudit}><ClipboardCheck size={14} />Verify</button></div>
        <div className="audit-date-row"><DetailRow label="Last audited" value={dateText(asset.lastAuditedAt)} />{(asset.lastAuditedAt || asset.auditNotes) && <IconButton title="Clear audit verification" onClick={onClearAudit}><Trash2 size={14} /></IconButton>}</div>
        <p className="audit-note">{asset.auditNotes || "No audit notes recorded."}</p>
      </section>
    </div>
    <div className="drawer-footer"><select aria-label="Change asset status" value={asset.status} onChange={(e) => onStatus(e.target.value)}>{["active", "in_maintenance", "audit_pending", "retired"].map((status) => <option value={status} key={status}>{statusName(status)}</option>)}</select><button className="button secondary" onClick={onEdit}><Pencil size={15} />Edit details</button></div>
  </>;
}
function DetailRow({ label, value, mono }) {
  return <div className="detail-row"><span>{label}</span><strong className={mono ? "mono" : ""}>{value}</strong></div>;
}

function AssetForm({ form, setForm, editing, saving, onClose, onSubmit }) {
  const field = (name) => (event) => setForm((previous) => ({ ...previous, [name]: event.target.value }));
  return <><div className="drawer-header"><div><div className="eyebrow">{editing ? "EDIT RECORD" : "NEW RECORD"}</div><h2 className="form-drawer-title">{editing ? "Edit asset" : "Register an asset"}</h2></div><IconButton title="Close form" onClick={onClose}><X size={18} /></IconButton></div><form onSubmit={onSubmit} className="asset-form"><p className="muted">Enter the asset details below. A unique tag will be assigned automatically.</p><div className="form-section-label">IDENTIFICATION</div><label>Asset name *<input required maxLength="120" value={form.name} onChange={field("name")} placeholder="e.g. MacBook Pro 14″" /></label><div className="form-grid"><label>Category *<select value={form.category} onChange={field("category")}>{["laptops", "machinery", "furniture", "vehicles", "other"].map((c) => <option value={c} key={c}>{categoryName(c)}</option>)}</select></label><label>Serial number<input value={form.serialNumber} onChange={field("serialNumber")} placeholder="Optional" /></label></div><div className="form-section-label">PURCHASE & DEPRECIATION</div><div className="form-grid"><label>Purchase date *<input required type="date" value={form.purchaseDate} onChange={field("purchaseDate")} /></label><label>Useful life (years) *<input required type="number" min="1" max="100" value={form.usefulLife} onChange={field("usefulLife")} /></label><label>Purchase cost (USD) *<input required type="number" min="0" step="0.01" value={form.purchaseCost} onChange={field("purchaseCost")} placeholder="0.00" /></label><label>Salvage value (USD)<input type="number" min="0" step="0.01" value={form.salvageValue} onChange={field("salvageValue")} /></label></div><label>Depreciation method<select value={form.depreciationMethod} onChange={field("depreciationMethod")}><option value="straight_line">Straight-line</option><option value="declining_balance">Declining balance</option></select></label><div className="form-section-label">CUSTODY</div><label>Location *<input required value={form.location} onChange={field("location")} placeholder="Building, floor or site" /></label><div className="form-grid"><label>Custodian<input value={form.custodian} onChange={field("custodian")} placeholder="Full name" /></label><label>Department<input value={form.department} onChange={field("department")} placeholder="e.g. Finance" /></label></div><div className="form-bottom"><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Register asset"}<ArrowUpRight size={15} /></button></div></form></>;
}

function Modal({ title, children, onClose }) {
  return <div className="modal-backdrop" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}><div className="modal-header"><h2>{title}</h2><IconButton title="Close dialog" onClick={onClose}><X size={18} /></IconButton></div>{children}</section></div>;
}
function WorkflowModal({ title, icon, fields, onSubmit, onClose, submitLabel = "Save changes" }) {
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { await onSubmit(values); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Modal title={title} onClose={onClose}><form className="workflow-form" onSubmit={submit}><div className="workflow-icon">{icon}</div>{fields.map((field) => <label key={field.name}>{field.label}{field.textarea ? <textarea rows="3" placeholder={field.placeholder} value={values[field.name] || ""} onChange={(e) => setValues({ ...values, [field.name]: e.target.value })} /> : field.select ? <select value={values[field.name] || field.select[0]} onChange={(e) => setValues({ ...values, [field.name]: e.target.value })}>{field.select.map((item) => <option value={item} key={item}>{categoryName(item)}</option>)}</select> : <input required={field.required} type={field.type || "text"} placeholder={field.placeholder} value={values[field.name] || ""} onChange={(e) => setValues({ ...values, [field.name]: e.target.value })} />}</label>)}{error && <div className="inline-error"><CircleAlert size={15} />{error}</div>}<div className="form-bottom"><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{busy ? "Saving…" : submitLabel}<Check size={15} /></button></div></form></Modal>;
}

export default App;
