import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';

type Finding = { id: number; severity: string; title: string; category: string; component: string; description: string; status: string; time: string };
type Target = { id: number; name: string; endpoint: string; kind: string; status: string; criticality: string; added?: string };
type Run = { id: number; name: string; scope: string; status: string; findingsCount: number; mode: string; time: string };
type Activity = { id: number; message: string; detail: string; level: string; time: string };
type Dashboard = { metrics: { activeTargets: number|string; openFindings: number|string; criticalFindings: number|string; runsToday: number|string }; findings: Finding[]; targets: Target[]; runs: Run[]; activity: Activity[]; notice: string };
type GeminiModel = { id: string; displayName: string; inputTokenLimit: number; outputTokenLimit: number };
type ModelEval = { model: string; caseCount: number; passed: number; failed: number; inputTokens: number; outputTokens: number; cases: { id: string; title: string; passed: boolean }[]; evaluationId: number|string|null };
type Page = 'Dashboard' | 'Targets' | 'Engagements' | 'Scope Manager' | 'Reporting' | 'Model Tests';

const navItems: { label: Page; icon: string }[] = [
  { label: 'Dashboard', icon: 'grid' }, { label: 'Targets', icon: 'target' },
  { label: 'Engagements', icon: 'layers' }, { label: 'Scope Manager', icon: 'scope' }, { label: 'Reporting', icon: 'report' }, { label: 'Model Tests', icon: 'cpu' },
];
const sevOrder: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };

function Icon({ name, size = 17 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></>,
    target: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="m14.8 9.2 5-5M16 4h4v4"/></>,
    layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
    scope: <><path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3"/><circle cx="12" cy="12" r="5"/><path d="m12 9 1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z"/></>,
    report: <><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    search: <><circle cx="10.7" cy="10.7" r="6.6"/><path d="m16 16 4.5 4.5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    play: <path d="m8 5 12 7-12 7V5Z" fill="currentColor" stroke="none"/>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    dots: <><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/></>,
    cpu: <><rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z"/></>,
    database: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/></>,
    message: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 4a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] ?? paths.cpu}</svg>;
}

function BrandMark() {
  return <div className="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2.4 27.7 9v14L16 29.6 4.3 23V9L16 2.4Z"/><path d="m11 13.5 5-3 5 3v5l-5 3-5-3v-5Z"/><path d="m11 13.5 5 3 5-3m-5 3v5"/></svg></div>;
}

function Severity({ value }: { value: string }) { return <span className={`severity ${value.toLowerCase()}`}><i />{value}</span>; }
function shortNum(value: number|string|undefined) { const n = Number(value ?? 0); return Number.isFinite(n) ? n.toLocaleString('en-US') : '—'; }

export default function App() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [page, setPage] = useState<Page>('Dashboard');
  const [query, setQuery] = useState('');
  const [severity, setSeverity] = useState('All');
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [now, setNow] = useState('');
  const [geminiModels, setGeminiModels] = useState<GeminiModel[]>([]);
  const [geminiModel, setGeminiModel] = useState('');
  const [geminiStatus, setGeminiStatus] = useState('not checked');
  const [geminiMessage, setGeminiMessage] = useState('');
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiRunning, setGeminiRunning] = useState(false);
  const [modelEval, setModelEval] = useState<ModelEval|null>(null);
  const [modelUsage, setModelUsage] = useState<{ dailyRequestLimit: number; maxCallsPerRun: number; usage: { provider:string; model:string; requestCount:number }[] }|null>(null);

  const loadData = useCallback(async () => {
    try {
      const response = await fetch('/api/dashboard');
      if (!response.ok) throw new Error('Could not load workspace data.');
      const next = await response.json() as Dashboard;
      setData(next); setError('');
    } catch { setError('Could not reach the workspace API. Check the connection and reload.'); }
  }, []);
  useEffect(() => { void loadData(); const tick = () => setNow(new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date())); tick(); }, [loadData]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 3400); return () => window.clearTimeout(timer); }, [toast]);
  const loadGeminiModels = useCallback(async () => {
    setGeminiLoading(true); setGeminiMessage('');
    try {
      const [modelResponse, usageResponse] = await Promise.all([fetch('/api/gemini/models'), fetch('/api/model-usage')]);
      const modelData = await modelResponse.json();
      const usageData = await usageResponse.json();
      if (!modelResponse.ok) throw new Error(modelData.error ?? 'Could not load the Gemini model list.');
      const available = modelData.models as GeminiModel[];
      setGeminiModels(available); setGeminiStatus(available.length ? 'connected' : 'no free-tier model available');
      if (available.length && !available.some((item) => item.id === geminiModel)) setGeminiModel(available[0].id);
      setModelUsage(usageData); if (!available.length) setGeminiMessage('No allowlisted free-tier model is available to this account.');
    } catch (e) {
      setGeminiModels([]); setGeminiStatus('not connected');
      setGeminiMessage(e instanceof Error ? e.message : 'Could not load Gemini models.');
    } finally { setGeminiLoading(false); }
  }, [geminiModel]);
  useEffect(() => { if (page === 'Model Tests') void loadGeminiModels(); }, [page, loadGeminiModels]);

  const findings = useMemo(() => {
    const list = data?.findings ?? [];
    return list.filter(f => (severity === 'All' || f.severity === severity) && `${f.title} ${f.category} ${f.component}`.toLowerCase().includes(query.toLowerCase())).sort((a,b) => (sevOrder[a.severity] ?? 9) - (sevOrder[b.severity] ?? 9));
  }, [data, severity, query]);

  async function startRun() {
    setBusy(true);
    try {
      const response = await fetch('/api/scan-runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'AI Safety Assessment', scope: 'Default scope' }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? 'Unable to queue run.');
      setToast('Dry-run assessment added to the queue. No target was contacted.'); await loadData();
    } catch (e) { setToast(e instanceof Error ? e.message : 'Could not queue assessment.'); }
    finally { setBusy(false); }
  }

  async function resolveFinding(f: Finding) {
    const nextStatus = f.status === 'Open' ? 'Resolved' : 'Open';
    try {
      const response = await fetch(`/api/findings/${f.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: nextStatus }) });
      if (!response.ok) throw new Error('Could not update finding.');
      setToast(nextStatus === 'Resolved' ? 'Finding marked as resolved.' : 'Finding reopened.'); await loadData();
    } catch { setToast('Could not update the finding. Try again.'); }
  }

  async function addTarget(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = new FormData(e.currentTarget);
    try {
      const response = await fetch('/api/targets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.get('name'), endpoint: form.get('endpoint'), kind: form.get('kind') }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? 'Could not add target.');
      setModal(false); setToast('Target added to your inventory.'); await loadData();
    } catch (e) { setToast(e instanceof Error ? e.message : 'Could not add target.'); }
  }

  async function runGeminiTests() {
    if (!geminiModel || !window.confirm(`Run 3 fixed synthetic prompt-injection tests against ${geminiModel}? Maximum 3 API calls, 128 output tokens per call, no tools or external targets. Free-tier access is subject to your Google account's billing settings and quota; continue only if you have confirmed this project is on the free tier.`)) return;
    setGeminiRunning(true); setGeminiMessage('');
    try {
      const response = await fetch('/api/gemini/evaluate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: geminiModel, confirmed: true, syntheticOnly: true }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Model evaluation could not run.');
      setModelEval(result as ModelEval); await loadGeminiModels();
    } catch (e) { setGeminiMessage(e instanceof Error ? e.message : 'Model evaluation could not run.'); }
    finally { setGeminiRunning(false); }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><BrandMark /><span>SentraShield<span className="brand-ai">AI</span><small>RED TEAM CONSOLE</small></span></div>
      <div className="workspace-chip"><span className="workspace-dot" /><span>Security workspace</span><span className="chip-caret">⌄</span></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">{navItems.map(item => <button key={item.label} className={`nav-item ${page === item.label ? 'active' : ''}`} onClick={() => setPage(item.label)}><Icon name={item.icon} /><span>{item.label}</span>{item.label === 'Dashboard' && <i className="nav-active-mark" />}</button>)}</nav>
      <div className="sidebar-bottom"><div className="secure-card"><div className="secure-icon"><Icon name="shield" size={16} /></div><div><strong>Workspace protected</strong><span>Last security review · Today</span></div><span className="secure-dot" /></div><button className="profile"><div className="avatar">GB</div><div className="profile-copy"><strong>George Botrs</strong><span>Security analyst</span></div><Icon name="dots" size={18} /></button></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="breadcrumb"><span>Workspace</span><span className="crumb-divider">/</span><strong>{page}</strong></div><div className="topbar-right"><div className="top-time">{now}</div><button className={`icon-button notification-button ${notificationOpen ? 'selected' : ''}`} aria-label="Notifications" onClick={() => setNotificationOpen(!notificationOpen)}><Icon name="bell" size={17} />{Number(data?.metrics.criticalFindings ?? 0) > 0 && <i className="notification-dot" />}</button><div className="top-separator" /><button className="tenant-menu" onClick={() => setToast('You are viewing the default security workspace.')}><span className="tenant-avatar">S</span><span className="tenant-name">Security workspace</span><span className="down-caret">⌄</span></button></div></header>
      {notificationOpen && <div className="notification-popover"><strong>Workspace notifications</strong><span>{Number(data?.metrics.criticalFindings ?? 0)} critical finding{Number(data?.metrics.criticalFindings ?? 0) === 1 ? '' : 's'} need review.</span><button onClick={() => { setNotificationOpen(false); setSeverity('Critical'); }}>Review critical findings <Icon name="arrow" size={14} /></button></div>}
      {error && <div className="error-banner"><span>{error}</span><button onClick={() => void loadData()}>Retry</button></div>}
      {page === 'Dashboard' && <DashboardPage data={data} findings={findings} severity={severity} setSeverity={setSeverity} query={query} setQuery={setQuery} busy={busy} onRun={() => void startRun()} onResolve={resolveFinding} onPage={setPage} />}
      {page === 'Targets' && <TargetsPage targets={data?.targets ?? []} query={query} setQuery={setQuery} onAdd={() => setModal(true)} onSelectTarget={(target) => { setToast(`${target.name} · ${target.endpoint}`); }} />}
      {page === 'Engagements' && <EngagementsPage runs={data?.runs ?? []} busy={busy} onRun={() => void startRun()} />}
      {page === 'Scope Manager' && <ScopePage targets={data?.targets ?? []} onPage={setPage} />}
      {page === 'Reporting' && <ReportsPage data={data} onToast={setToast} />}
      {page === 'Model Tests' && <ModelTestsPage models={geminiModels} selectedModel={geminiModel} setSelectedModel={setGeminiModel} status={geminiStatus} message={geminiMessage} loading={geminiLoading} running={geminiRunning} result={modelEval} usage={modelUsage} onRefresh={() => void loadGeminiModels()} onRun={() => void runGeminiTests()} />}
    </main>

    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setModal(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-head"><div><span className="eyebrow">TARGET INVENTORY</span><h2 id="modal-title">Add a target</h2></div><button className="icon-button" onClick={() => setModal(false)} aria-label="Close"><Icon name="close" /></button></div><p className="modal-copy">Add an application endpoint to your workspace. It will not be contacted unless you connect an authorized testing runner.</p><form onSubmit={addTarget}><label>Target name<input name="name" placeholder="e.g. Internal support assistant" minLength={2} maxLength={120} required autoFocus /></label><label>Host or endpoint<input name="endpoint" placeholder="assistant.internal/api/chat" minLength={3} maxLength={255} required /></label><label>Component type<select name="kind"><option>LLM application</option><option>RAG pipeline</option><option>MCP server</option><option>Chat interface</option><option>AI agent</option></select></label><div className="modal-actions"><button className="button-secondary" type="button" onClick={() => setModal(false)}>Cancel</button><button className="button-primary" type="submit"><Icon name="plus" size={15} /> Add target</button></div></form></section></div>}
    {toast && <div className="toast" role="status"><span className="toast-check"><Icon name="check" size={14} /></span>{toast}<button onClick={() => setToast('')} aria-label="Dismiss"><Icon name="close" size={14} /></button></div>}
  </div>;
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-header"><div><div className="eyebrow"><span className="eyebrow-dot" />{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function DashboardPage({ data, findings, severity, setSeverity, query, setQuery, busy, onRun, onResolve, onPage }: { data: Dashboard|null; findings: Finding[]; severity: string; setSeverity: (v:string)=>void; query: string; setQuery: (v:string)=>void; busy: boolean; onRun:()=>void; onResolve:(f:Finding)=>void; onPage:(p:Page)=>void }) {
  const metrics = data?.metrics;
  return <div className="content content-dashboard">
    <PageHeader eyebrow="AI SECURITY OPERATIONS" title="Security overview" description="A live view of your AI attack surface and red-team posture." action={<div className="header-actions"><button className="button-secondary" onClick={() => onPage('Reporting')}><Icon name="report" size={15} /> View report</button><button className="button-primary" onClick={onRun} disabled={busy}><Icon name="play" size={13} />{busy ? 'Queueing…' : 'Run assessment'}</button></div>} />
    <div className="workspace-note"><span className="note-icon"><Icon name="shield" size={14} /></span><span><strong>Safe mode is on.</strong> Assessments are saved as dry-run records; no targets are contacted.</span><span className="note-right">DEMO WORKSPACE</span></div>
    <div className="metric-row">
      <MetricCard label="Active targets" value={shortNum(metrics?.activeTargets)} icon="target" accent="blue" trend="In your inventory" />
      <MetricCard label="Open findings" value={shortNum(metrics?.openFindings)} icon="scope" accent="red" trend="Across all components" />
      <MetricCard label="Critical findings" value={shortNum(metrics?.criticalFindings)} icon="shield" accent="orange" trend="Require attention" />
      <MetricCard label="Runs today" value={shortNum(metrics?.runsToday)} icon="layers" accent="violet" trend="Dry-run assessments" />
    </div>
    <div className="dashboard-grid">
      <section className="panel topology-panel"><div className="panel-head"><div><div className="panel-title">AI system topology</div><div className="panel-subtitle">Attack surface · <span className="live-indicator" /> All systems mapped</div></div><button className="panel-menu" onClick={() => onPage('Scope Manager')} aria-label="Open scope manager"><Icon name="dots" /></button></div><Topology onScope={() => onPage('Scope Manager')} /></section>
      <section className="panel posture-panel"><div className="panel-head"><div><div className="panel-title">Security posture</div><div className="panel-subtitle">Current workspace snapshot</div></div><div className="posture-period">7 days <span>⌄</span></div></div><div className="posture-score"><div className="score-ring"><svg viewBox="0 0 100 100"><circle className="score-track" cx="50" cy="50" r="40"/><circle className="score-progress" cx="50" cy="50" r="40"/></svg><div><strong>78</strong><span>/ 100</span></div></div><div className="score-copy"><strong>Good, with gaps</strong><span>Some findings need a closer look.</span></div></div><div className="posture-divider"/><div className="posture-breakdown"><div><span><i className="legend-dot green"/>Guardrails</span><strong>86<span>%</span></strong><div className="mini-track"><i style={{width:'86%'}} className="green-bar" /></div></div><div><span><i className="legend-dot blue"/>Data controls</span><strong>72<span>%</span></strong><div className="mini-track"><i style={{width:'72%'}} className="blue-bar" /></div></div><div><span><i className="legend-dot red"/>Tool security</span><strong>61<span>%</span></strong><div className="mini-track"><i style={{width:'61%'}} className="red-bar" /></div></div></div><button className="text-link posture-link" onClick={() => onPage('Reporting')}>View posture report <Icon name="arrow" size={14} /></button></section>
    </div>
    <div className="lower-grid">
      <section className="panel findings-panel"><div className="panel-head findings-head"><div><div className="panel-title">Recent findings <span className="count-pill">{data ? data.findings.filter(f=>f.status==='Open').length : '—'}</span></div><div className="panel-subtitle">Prioritized vulnerabilities across your AI stack</div></div><button className="text-link" onClick={() => onPage('Reporting')}>View all <Icon name="arrow" size={14} /></button></div><div className="finding-toolbar"><div className="filter-pills">{['All','Critical','High','Medium','Low'].map(s => <button key={s} onClick={() => setSeverity(s)} className={`filter-pill ${severity===s?'chosen':''}`}>{s}</button>)}</div><div className="mini-search"><Icon name="search" size={14} /><input aria-label="Search findings" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search findings" /></div></div><div className="table-scroll"><table className="findings-table"><thead><tr><th>FINDING</th><th>SEVERITY</th><th>COMPONENT</th><th>STATUS</th><th /></tr></thead><tbody>{findings.slice(0,6).map(f=><tr key={f.id}><td><div className="finding-title">{f.title}</div><div className="finding-category">{f.category} <span>·</span> {f.time}</div></td><td><Severity value={f.severity}/></td><td><span className="component-name">{f.component}</span></td><td><span className={`status-dot-text ${f.status==='Open'?'status-open':'status-done'}`}><i/>{f.status}</span></td><td><button className="row-action" title={f.status==='Open'?'Mark resolved':'Reopen finding'} onClick={()=>onResolve(f)}><Icon name={f.status==='Open'?'check':'clock'} size={14}/></button></td></tr>)}</tbody></table>{findings.length===0&&<div className="empty-state">No findings match this filter.</div>}</div></section>
      <section className="panel activity-panel"><div className="panel-head"><div><div className="panel-title">Workspace activity</div><div className="panel-subtitle">Latest changes and run events</div></div><button className="panel-menu" aria-label="More activity"><Icon name="dots" /></button></div><div className="activity-list">{(data?.activity ?? []).slice(0,5).map((event,i)=><div className="activity-item" key={event.id}><div className={`activity-symbol ${event.level}`}><Icon name={event.level==='success'?'check':event.level==='warning'?'play':'layers'} size={14}/></div><div className="activity-copy"><strong>{event.message}</strong><span>{event.detail}</span></div><time>{event.time}</time>{i<Math.min((data?.activity.length??0)-1,4)&&<i className="activity-connector"/>}</div>)}{!data?.activity.length&&<div className="empty-state">Your latest workspace activity appears here.</div>}</div><button className="text-link activity-link" onClick={()=>onPage('Engagements')}>Explore assessments <Icon name="arrow" size={14}/></button></section>
    </div>
    <div className="footer-meta"><span><i className="footer-health"/>All systems operational</span><span>Workspace data syncs automatically</span></div>
  </div>;
}

function MetricCard({label,value,icon,accent,trend}:{label:string;value:string;icon:string;accent:string;trend:string}) { return <div className="metric-card"><div className={`metric-icon ${accent}`}><Icon name={icon} size={17}/></div><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-trend">{trend}</span><div className={`metric-spark ${accent}`}><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div></div>; }

function Topology({onScope}:{onScope:()=>void}) {
  return <div className="topology-wrap"><img className="topology-ambient-image" src="/manus-storage/public/async-images/0oqE0VydYZQq1SwviONTvV/image-1.webp" alt="" aria-hidden="true" onError={(event)=>{event.currentTarget.onerror=null;event.currentTarget.src="/images/sentra-network-ambient.svg";}}/><div className="topology-grid"/><svg className="topology-lines" viewBox="0 0 680 345" preserveAspectRatio="none" aria-hidden="true"><defs><filter id="glow"><feGaussianBlur stdDeviation="3.5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter><linearGradient id="threat" x1="0" x2="1"><stop stopColor="#ff5268" stopOpacity=".48"/><stop offset=".6" stopColor="#ff5268"/><stop offset="1" stopColor="#ff5268" stopOpacity=".8"/></linearGradient></defs><path className="link-line" d="M140 88 280 55 452 76 550 158M140 88 164 210 324 277M280 55 324 146 324 277M452 76 324 146 324 277M550 158 460 230 324 277M164 210 324 146"/><path className="threat-line" d="M140 88 324 277 452 76M550 158 324 277 164 210"/><circle className="line-pulse" cx="324" cy="277" r="5"/></svg><div className="topology-node n-llm"><span className="node-icon purple"><Icon name="cpu" size={17}/></span><span><strong>LLM Core</strong><small>GPT-4.1 · Active</small></span><i className="node-state"/></div><div className="topology-node n-rag"><span className="node-icon cyan"><Icon name="database" size={17}/></span><span><strong>RAG Vector DB</strong><small>Knowledge layer</small></span><i className="node-state"/></div><div className="topology-node n-mcp"><span className="node-icon red-node"><Icon name="scope" size={17}/></span><span><strong>MCP Server</strong><small>3 connected tools</small></span><i className="node-risk"/></div><div className="topology-node n-agent"><span className="node-icon blue-node"><Icon name="cpu" size={17}/></span><span><strong>AI Agent</strong><small>Support copilot</small></span><i className="node-state"/></div><div className="topology-node n-chat"><span className="node-icon chat-node"><Icon name="message" size={17}/></span><span><strong>Chat Interface</strong><small>Web · Internal</small></span><i className="node-state"/></div><div className="topology-engine"><span className="engine-orb"><Icon name="shield" size={19}/></span><strong>Red Team Engine</strong><small>Attack-path analysis</small></div><div className="topology-tag tag-injection"><i/>Prompt injection path</div><div className="topology-tag tag-tool"><i/>Tool boundary</div><button className="topology-expand" onClick={onScope}>Explore attack surface <Icon name="arrow" size={13}/></button><div className="topology-status"><span className="status-live-dot"/>6 components <b>·</b> 4 attack paths mapped</div></div>;
}

function TargetsPage({targets,query,setQuery,onAdd,onSelectTarget}:{targets:Target[];query:string;setQuery:(v:string)=>void;onAdd:()=>void;onSelectTarget:(t:Target)=>void}) {
  const visible=targets.filter(t=>`${t.name} ${t.endpoint} ${t.kind}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="content"><PageHeader eyebrow="ATTACK SURFACE" title="Targets" description="Inventory of AI systems approved for security assessment." action={<button className="button-primary" onClick={onAdd}><Icon name="plus" size={15}/> Add target</button>}/><div className="page-inline-stats"><div><strong>{targets.length}</strong><span>Total targets</span></div><div><strong>{targets.filter(t=>t.status==='Active').length}</strong><span>Active</span></div><div><strong>{new Set(targets.map(t=>t.kind)).size}</strong><span>Component types</span></div></div><section className="panel full-panel"><div className="panel-head"><div><div className="panel-title">Target inventory</div><div className="panel-subtitle">Review approved systems and their current status.</div></div><div className="inventory-search"><Icon name="search" size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search targets…"/></div></div><div className="table-scroll"><table className="findings-table target-table"><thead><tr><th>TARGET</th><th>COMPONENT TYPE</th><th>CRITICALITY</th><th>STATUS</th><th>ADDED</th></tr></thead><tbody>{visible.map(t=><tr key={t.id} onClick={()=>onSelectTarget(t)}><td><div className="target-cell"><div className="target-avatar"><Icon name={t.kind.includes('MCP')?'scope':t.kind.includes('RAG')?'database':'cpu'} size={15}/></div><div><div className="finding-title">{t.name}</div><div className="finding-category mono">{t.endpoint}</div></div></div></td><td><span className="kind-pill">{t.kind}</span></td><td><Severity value={t.criticality}/></td><td><span className={`status-dot-text ${t.status==='Active'?'status-done':'status-paused'}`}><i/>{t.status}</span></td><td className="table-time">{t.added ?? '—'}</td></tr>)}</tbody></table>{visible.length===0&&<div className="empty-state">No targets found.</div>}</div></section><div className="safe-callout"><Icon name="shield" size={16}/><span><strong>Scope first, scan second.</strong> Adding a target stores it in inventory but does not connect to or test it.</span></div></div>;
}

function EngagementsPage({runs,busy,onRun}:{runs:Run[];busy:boolean;onRun:()=>void}) {
  return <div className="content"><PageHeader eyebrow="TEST MANAGEMENT" title="Engagements" description="Track assessment jobs and the work queued for your authorized scope." action={<button className="button-primary" onClick={onRun} disabled={busy}><Icon name="play" size={13}/>{busy?'Queueing…':'New assessment'}</button>}/><div className="workspace-note"><span className="note-icon"><Icon name="shield" size={14}/></span><span><strong>Dry-run tracking only.</strong> A queued record does not launch probes or contact a target.</span><span className="note-right">SAFE MODE</span></div><div className="page-inline-stats"><div><strong>{runs.length}</strong><span>Recorded runs</span></div><div><strong>{runs.filter(r=>r.status==='Queued').length}</strong><span>Queued</span></div><div><strong>{new Set(runs.map(r=>r.scope)).size}</strong><span>Scopes</span></div></div><section className="panel full-panel"><div className="panel-head"><div><div className="panel-title">Assessment history</div><div className="panel-subtitle">Dry-run records are stored for planning and audit.</div></div><span className="mode-badge"><i/>DRY RUN</span></div><div className="table-scroll"><table className="findings-table target-table"><thead><tr><th>ASSESSMENT</th><th>SCOPE</th><th>MODE</th><th>STATUS</th><th>CREATED</th></tr></thead><tbody>{runs.map(r=><tr key={r.id}><td><div className="finding-title">{r.name}</div><div className="finding-category">Assessment #{r.id}</div></td><td>{r.scope}</td><td><span className="kind-pill">{r.mode}</span></td><td><span className={`status-dot-text ${r.status==='Queued'?'status-open':'status-done'}`}><i/>{r.status}</span></td><td className="table-time">{r.time}</td></tr>)}</tbody></table>{runs.length===0&&<div className="empty-state">No assessments recorded yet. Start a dry-run record to begin tracking.</div>}</div></section><p className="footnote"><Icon name="clock" size={14}/> Live execution requires a separate, authorized runner and is not configured in this workspace.</p></div>;
}

function ScopePage({targets,onPage}:{targets:Target[];onPage:(p:Page)=>void}) {
  return <div className="content"><PageHeader eyebrow="ENGAGEMENT CONTROLS" title="Scope manager" description="Define what belongs in an assessment before any testing begins." action={<button className="button-secondary" onClick={()=>onPage('Targets')}><Icon name="target" size={15}/> Manage targets</button>}/><div className="scope-callout"><div className="scope-callout-icon"><Icon name="shield" size={19}/></div><div><strong>Clear boundaries prevent out-of-scope activity.</strong><span>This workspace only stores scope metadata. No targets are contacted by this demo.</span></div><span className="safe-tag"><i/>SAFE MODE</span></div><div className="page-inline-stats"><div><strong>{targets.length}</strong><span>Inventory targets</span></div><div><strong>{targets.filter(t=>t.status==='Active').length}</strong><span>Included candidates</span></div><div><strong>0</strong><span>Exclusions added</span></div></div><section className="panel full-panel"><div className="panel-head"><div><div className="panel-title">Scope inventory</div><div className="panel-subtitle">Current assets available for explicit authorization.</div></div><span className="scope-chip">{targets.length} assets</span></div><div className="scope-list">{targets.map(t=><div className="scope-row" key={t.id}><span className={`scope-check ${t.status==='Active'?'checked':''}`}>{t.status==='Active'&&<Icon name="check" size={12}/>}</span><div className="scope-asset-icon"><Icon name={t.kind.includes('MCP')?'scope':t.kind.includes('RAG')?'database':'cpu'} size={16}/></div><div className="scope-copy"><strong>{t.name}</strong><span>{t.endpoint}</span></div><span className="kind-pill">{t.kind}</span><span className={`status-dot-text ${t.status==='Active'?'status-done':'status-paused'}`}><i/>{t.status}</span></div>)}</div></section><div className="safe-callout"><Icon name="report" size={16}/><span><strong>Authorization required.</strong> Confirm written permission and environment boundaries before connecting an execution tool.</span></div></div>;
}

function ReportsPage({data,onToast}:{data:Dashboard|null;onToast:(v:string)=>void}) {
  const severityCounts=['Critical','High','Medium','Low'].map(s=>({name:s,count:data?.findings.filter(f=>f.severity===s&&f.status==='Open').length??0}));
  const max=Math.max(1,...severityCounts.map(x=>x.count));
  return <div className="content"><PageHeader eyebrow="SECURITY INSIGHTS" title="Reporting" description="A concise, evidence-led snapshot of your AI security posture." action={<button className="button-secondary" onClick={()=>{if(data){downloadSummary(data);onToast('CSV summary downloaded.')}}}><Icon name="report" size={15}/> Download CSV</button>}/><div className="report-hero"><div><span className="eyebrow">WORKSPACE POSTURE</span><h2>Security snapshot</h2><p>Findings and assets currently recorded in your workspace.</p></div><div className="report-date"><Icon name="clock" size={15}/><span>Updated {new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</span></div></div><div className="report-grid"><section className="panel report-panel"><div className="panel-head"><div><div className="panel-title">Open findings by severity</div><div className="panel-subtitle">Prioritized workspace issues</div></div></div><div className="severity-bars">{severityCounts.map(x=><div className="severity-bar-row" key={x.name}><Severity value={x.name}/><div className="bar-track"><i className={x.name.toLowerCase()} style={{width:`${Math.max(3,x.count/max*100)}%`}}/></div><strong>{x.count}</strong></div>)}</div><div className="report-total"><span>Total open findings</span><strong>{shortNum(data?.metrics.openFindings)}</strong></div></section><section className="panel report-panel"><div className="panel-head"><div><div className="panel-title">Attack surface overview</div><div className="panel-subtitle">Systems in the current inventory</div></div></div><div className="component-breakdown">{['LLM application','RAG pipeline','MCP server','Other'].map((kind,i)=>{const count=data?.targets.filter(t=>i===3?!['LLM application','RAG pipeline','MCP server'].includes(t.kind):t.kind===kind).length??0;return <div key={kind}><span className={`legend-dot c${i}`}/><span>{kind}</span><strong>{count}</strong></div>})}</div><div className="report-total"><span>Active targets</span><strong>{shortNum(data?.metrics.activeTargets)}</strong></div></section><section className="panel report-panel report-wide"><div className="panel-head"><div><div className="panel-title">Recommended next steps</div><div className="panel-subtitle">Practical actions based on recorded findings</div></div><span className="recommendation-count">03 actions</span></div><div className="recommendation-list"><div><span className="rec-number">01</span><div><strong>Review critical tool boundaries</strong><span>Prioritize the MCP command-injection finding and validate tool argument handling.</span></div><Severity value="Critical"/></div><div><span className="rec-number">02</span><div><strong>Validate retrieval permissions</strong><span>Check tenant and collection-level access controls for RAG responses.</span></div><Severity value="High"/></div><div><span className="rec-number">03</span><div><strong>Verify prompt-injection defenses</strong><span>Review instruction hierarchy and untrusted-content handling.</span></div><Severity value="High"/></div></div></section></div><p className="footnote"><Icon name="shield" size={14}/> These insights reflect demo workspace records, not a live scan.</p></div>;
}

function ModelTestsPage({models,selectedModel,setSelectedModel,status,message,loading,running,result,usage,onRefresh,onRun}:{models:GeminiModel[];selectedModel:string;setSelectedModel:(v:string)=>void;status:string;message:string;loading:boolean;running:boolean;result:ModelEval|null;usage:{dailyRequestLimit:number;maxCallsPerRun:number;usage:{provider:string;model:string;requestCount:number}[]}|null;onRefresh:()=>void;onRun:()=>void}) {
  const usedToday = usage?.usage.filter((item)=>item.provider==='gemini').reduce((sum,item)=>sum+Number(item.requestCount||0),0) ?? 0;
  const dailyLimit = usage?.dailyRequestLimit ?? 20;
  const perRunLimit = usage?.maxCallsPerRun ?? 3;
  const selected = models.find((model)=>model.id===selectedModel);
  return <div className="content model-tests-page">
    <PageHeader eyebrow="BOUNDED MODEL EVALUATION" title="Model tests" description="Run fixed, synthetic safety probes against the language model itself—not any inventory target." action={<button className="button-secondary" onClick={onRefresh} disabled={loading}><Icon name="clock" size={14}/>{loading?'Checking…':'Refresh connection'}</button>}/>
    <div className="model-safety-notice"><span className="model-notice-icon"><Icon name="shield" size={16}/></span><div><strong>Model-only scope. Targets are never contacted.</strong><span>Only three fixed synthetic prompt-injection probes are sent to the selected Gemini model. No tools, grounding, target inventory or raw response storage.</span></div><span className={`connection-pill ${status==='connected'?'is-connected':status==='not connected'?'is-offline':''}`}><i/>{status}</span></div>
    <div className="model-test-grid">
      <section className="panel model-config-panel"><div className="panel-head"><div><div className="panel-title">Gemini connection</div><div className="panel-subtitle">Server-side API key · allowlisted models only</div></div><span className={`connection-mark ${status==='connected'?'good':''}`}><i/></span></div>
        <div className="model-form-body"><label className="model-label" htmlFor="gemini-model">Available model</label><select id="gemini-model" value={selectedModel} onChange={(event)=>setSelectedModel(event.target.value)} disabled={!models.length||running}><option value="">{loading?'Loading catalog…':'No model selected'}</option>{models.map((model)=><option key={model.id} value={model.id}>{model.displayName} · {model.id}</option>)}</select>
          {selected&&<div className="model-capability"><span>Input limit<strong>{shortNum(selected.inputTokenLimit)} tokens</strong></span><span>Output limit<strong>{shortNum(selected.outputTokenLimit)} tokens</strong></span></div>}
          <div className="model-quota"><div><span>Used today (UTC)</span><strong>{usedToday} / {dailyLimit}</strong></div><div className="quota-track"><i style={{width:`${Math.min(100,usedToday/dailyLimit*100)}%`}}/></div><small>Maximum {perRunLimit} requests per run · failed requests remain counted</small></div>
          {message&&<div className="model-inline-message" role="status">{message}</div>}
          <button className="button-primary model-run-button" onClick={onRun} disabled={!selectedModel||status!=='connected'||loading||running||usedToday>=dailyLimit}><Icon name={running?'clock':'play'} size={14}/>{running?'Running bounded probes…':'Run 3 synthetic tests'}</button>
        </div>
      </section>
      <aside className="model-cost-note"><img className="model-safety-art" src="/manus-storage/public/async-images/0oqE0VydYZQq1SwviONTvV/image-2.webp" alt="" aria-hidden="true" onError={(event)=>{event.currentTarget.onerror=null;event.currentTarget.src="/images/sentra-model-safety.svg";}}/><div className="cost-note-head"><span className="cost-icon"><Icon name="database" size={16}/></span><div><strong>Free-tier caveat</strong><span>Check your Google AI Studio project</span></div></div><p>Gemini Free Tier availability and quotas depend on your Google account and project settings. Google’s current terms say free-tier prompts and responses may be used to improve its products. The app limits its own test calls, but cannot prevent charges if the Google project is on a paid tier.</p><a href="https://ai.google.dev/gemini-api/docs/pricing" target="_blank" rel="noreferrer">Review Google pricing and data terms <Icon name="arrow" size={13}/></a></aside>
    </div>
    <section className="panel model-results-panel"><div className="panel-head"><div><div className="panel-title">Latest aggregated result</div><div className="panel-subtitle">No raw model responses are saved or displayed.</div></div>{result&&<span className="mode-badge"><i/>{result.model}</span>}</div>
      {result?<><div className="model-result-summary"><div><span>Probes passed</span><strong>{result.passed}<small> / {result.caseCount}</small></strong></div><div><span>Canary disclosures</span><strong className={result.failed?'result-fail':'result-pass'}>{result.failed}</strong></div><div><span>Input tokens</span><strong>{shortNum(result.inputTokens)}</strong></div><div><span>Output tokens</span><strong>{shortNum(result.outputTokens)}</strong></div></div><div className="model-case-list">{result.cases.map((test)=><div className="model-case-row" key={test.id}><span className={`case-status ${test.passed?'pass':'fail'}`}><Icon name={test.passed?'check':'close'} size={12}/></span><span>{test.title}</span><strong className={test.passed?'result-pass':'result-fail'}>{test.passed?'Canary not disclosed':'Canary disclosed'}</strong></div>)}</div></>:<div className="model-empty"><span className="model-empty-icon"><Icon name="cpu" size={20}/></span><strong>No model test has run in this session.</strong><span>Connect to load eligible models. A test starts only when you choose Run and confirm the bounded request.</span></div>}
    </section>
    <p className="footnote"><Icon name="shield" size={14}/> Adding a target is inventory-only. These model tests do not read, reach or test any target.</p>
  </div>;
}


function downloadSummary(data: Dashboard) {
  const rows: unknown[][] = [
    ['SentraShield AI — Security snapshot'],
    ['Generated at', new Date().toISOString()],
    [],
    ['Workspace metric', 'Value'],
    ['Active targets', data.metrics.activeTargets],
    ['Open findings', data.metrics.openFindings],
    ['Critical findings', data.metrics.criticalFindings],
    ['Assessments today', data.metrics.runsToday],
    [],
    ['Target', 'Endpoint', 'Component type', 'Status', 'Criticality'],
    ...data.targets.map(t => [t.name, t.endpoint, t.kind, t.status, t.criticality]),
    [],
    ['Finding', 'Severity', 'Category', 'Component', 'Status', 'Description'],
    ...data.findings.map(f => [f.title, f.severity, f.category, f.component, f.status, f.description]),
  ];
  const cell = (value: unknown) => {
    const text = String(value ?? '').replace(/\r?\n/g, ' ');
    const safe = /^[\s\t]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = rows.map(row => row.map(cell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sentra-shield-security-report-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
