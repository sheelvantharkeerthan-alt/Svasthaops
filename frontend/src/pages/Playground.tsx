import { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Send, Clock, CheckCircle, XCircle, ChevronDown,
  Copy, Trash2, Save, RotateCcw, History, BookOpen,
  Zap, Terminal, Play, Plus, X, ChevronRight,
  AlertCircle, Wifi, WifiOff,
} from 'lucide-react';
import Header from '../components/layout/Header';
import { deploymentsAPI, playgroundAPI } from '../services/api';
import type { Deployment } from '../types';
import toast from 'react-hot-toast';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface HistoryRecord {
  id: string;
  deployment_id: string;
  deployment_name?: string;
  model_name?: string;
  version_tag?: string;
  path: string;
  method: string;
  request_body: any;
  response_body: any;
  status_code: number;
  latency_ms: number;
  url?: string;
  timestamp?: string;
}

interface RequestResult {
  status_code: number;
  response: any;
  latency_ms: number;
  url: string;
  method: string;
  simulated: boolean;
  error?: string;
  timestamp: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────
const ENDPOINT_PRESETS = [
  { label: 'POST /predict',  method: 'POST', path: '/predict',  desc: 'Run model inference' },
  { label: 'GET  /health',   method: 'GET',  path: '/health',   desc: 'Liveness probe' },
  { label: 'GET  /info',     method: 'GET',  path: '/info',     desc: 'Model metadata' },
  { label: 'GET  /metrics',  method: 'GET',  path: '/metrics',  desc: 'Request telemetry' },
];

const TEMPLATE_BODIES: Record<string, string> = {
  '/predict': JSON.stringify({ instances: [[5.1, 3.5, 1.4, 0.2]] }, null, 2),
  '/health':  '',
  '/info':    '',
  '/metrics': '',
};

const EXAMPLE_TEMPLATES = [
  {
    label: 'Single row',
    body: JSON.stringify({ instances: [[5.1, 3.5, 1.4, 0.2]] }, null, 2),
  },
  {
    label: 'Batch (3 rows)',
    body: JSON.stringify({ instances: [[5.1, 3.5, 1.4, 0.2], [6.7, 3.1, 4.7, 1.5], [4.8, 3.0, 1.4, 0.1]] }, null, 2),
  },
  {
    label: 'With probabilities',
    body: JSON.stringify({ instances: [[5.1, 3.5, 1.4, 0.2]], return_proba: true }, null, 2),
  },
  {
    label: 'Regression input',
    body: JSON.stringify({ instances: [[3.5, 7.0, 4.2, 1.1, 0.8]] }, null, 2),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

/** Syntax-coloured JSON renderer */
function JsonView({ data, maxH = 'max-h-96' }: { data: any; maxH?: string }) {
  const stringify = (v: any): string => JSON.stringify(v, null, 2);
  const coloured  = (raw: string) =>
    raw
      .replace(/("(?:[^"\\]|\\.)*")\s*:/g,  '<span class="text-blue-300">$1</span>:')
      .replace(/:\s*("(?:[^"\\]|\\.)*")/g,  ': <span class="text-emerald-300">$1</span>')
      .replace(/:\s*(\d+\.?\d*)/g,          ': <span class="text-amber-300">$1</span>')
      .replace(/:\s*(true|false)/g,         ': <span class="text-purple-300">$1</span>')
      .replace(/:\s*(null)/g,              ': <span class="text-red-300">$1</span>');

  return (
    <div className={`${maxH} overflow-auto rounded-xl bg-black/30 border border-white/[0.05] p-4`}>
      <pre
        className="text-[12px] font-mono leading-relaxed text-white/60 whitespace-pre-wrap break-words"
        dangerouslySetInnerHTML={{ __html: coloured(stringify(data)) }}
      />
    </div>
  );
}

/** Status badge */
function StatusBadge({ code }: { code: number }) {
  const ok  = code >= 200 && code < 300;
  const warn = code >= 300 && code < 500;
  return (
    <span className={`text-xs font-bold font-mono px-2 py-0.5 rounded-lg
      ${ok ? 'bg-emerald-500/15 text-emerald-300' : warn ? 'bg-amber-500/15 text-amber-300' : 'bg-red-500/15 text-red-300'}`}>
      {code}
    </span>
  );
}

/** Latency badge */
function LatencyBadge({ ms }: { ms: number }) {
  const fast = ms < 100;
  const slow = ms > 500;
  return (
    <span className={`text-xs font-mono px-2 py-0.5 rounded-lg flex items-center gap-1
      ${fast ? 'bg-emerald-500/10 text-emerald-400' : slow ? 'bg-red-500/10 text-red-400' : 'bg-amber-500/10 text-amber-400'}`}>
      <Zap size={10} /> {ms.toFixed(1)}ms
    </span>
  );
}

/** Inline editor with line numbers */
function JsonEditor({
  value, onChange, rows = 12, placeholder,
}: {
  value: string; onChange: (v: string) => void; rows?: number; placeholder?: string;
}) {
  const lines   = value.split('\n').length;
  const lineNums = Array.from({ length: Math.max(lines, rows) }, (_, i) => i + 1);

  return (
    <div className="relative flex rounded-xl overflow-hidden border border-white/[0.07] bg-black/20 font-mono text-[12px]">
      {/* Line numbers */}
      <div className="select-none px-3 py-4 text-right text-white/15 bg-black/10 border-r border-white/[0.05] leading-[1.6rem] min-w-[2.8rem]">
        {lineNums.map(n => <div key={n}>{n}</div>)}
      </div>
      {/* Editor */}
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        rows={Math.max(rows, lines)}
        spellCheck={false}
        className="flex-1 p-4 bg-transparent text-white/70 outline-none resize-none leading-[1.6rem] placeholder-white/15"
      />
    </div>
  );
}

/** History item row */
function HistoryItem({
  rec, onReplay, onSelect,
}: { rec: HistoryRecord; onReplay: () => void; onSelect: () => void }) {
  const ok = rec.status_code >= 200 && rec.status_code < 300;
  return (
    <button
      onClick={onSelect}
      className="w-full text-left glass-card px-4 py-3 hover:bg-white/[0.04] transition-colors group"
    >
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-bold font-mono px-1.5 py-0.5 rounded
            ${rec.method === 'POST' ? 'bg-blue-500/15 text-blue-400' : 'bg-emerald-500/15 text-emerald-400'}`}>
            {rec.method}
          </span>
          <span className="text-xs font-mono text-white/60">{rec.path}</span>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge code={rec.status_code} />
          <LatencyBadge ms={rec.latency_ms} />
          <button
            onClick={e => { e.stopPropagation(); onReplay(); }}
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/10 text-white/30 hover:text-blue-400 transition-all"
            title="Replay"
          >
            <RotateCcw size={11} />
          </button>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-white/30 truncate">{rec.deployment_name || '—'} · v{rec.version_tag}</span>
        <span className="text-[10px] text-white/20 flex-shrink-0 ml-2">
          {rec.timestamp ? new Date(rec.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}
        </span>
      </div>
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────────────────────────
type Panel = 'history' | 'collections';

export default function Playground() {
  const [searchParams] = useSearchParams();
  const preselect = searchParams.get('deployment');

  // Deployments
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [selDep, setSelDep]           = useState<Deployment | null>(null);
  const [depOpen, setDepOpen]         = useState(false);

  // Request builder
  const [method, setMethod]     = useState('POST');
  const [path,   setPath]       = useState('/predict');
  const [body,   setBody]       = useState(TEMPLATE_BODIES['/predict']);
  const [headers, setHeaders]   = useState('{\n  "Content-Type": "application/json"\n}');
  const [showHeaders, setShowHeaders] = useState(false);

  // Response
  const [result,   setResult]   = useState<RequestResult | null>(null);
  const [sending,  setSending]  = useState(false);
  const responseRef = useRef<HTMLDivElement>(null);

  // History
  const [history,  setHistory]  = useState<HistoryRecord[]>([]);
  const [panel,    setPanel]    = useState<Panel>('history');
  const [collections, setCollections] = useState<any[]>([]);
  const [saveName, setSaveName] = useState('');
  const [showSave, setShowSave] = useState(false);

  // Stats
  const [stats, setStats] = useState<any>(null);

  // ── Load ──────────────────────────────────────────────────────────────────
  const loadDeployments = useCallback(async () => {
    try {
      const { data } = await deploymentsAPI.getAll();
      const running  = data.filter(d => d.status === 'running');
      setDeployments(running);
      if (preselect) {
        const found = data.find(d => d.id === preselect);
        if (found) setSelDep(found);
      } else if (running.length > 0) {
        setSelDep(running[0]);
      }
    } catch { toast.error('Failed to load deployments'); }
  }, [preselect]);

  const loadHistory = useCallback(async () => {
    try {
      const { data } = await playgroundAPI.getHistory(undefined, 50);
      setHistory(data);
    } catch {}
  }, []);

  const loadCollections = useCallback(async () => {
    try { const { data } = await playgroundAPI.getCollections(); setCollections(data); } catch {}
  }, []);

  const loadStats = useCallback(async () => {
    try { const { data } = await playgroundAPI.getStats(); setStats(data); } catch {}
  }, []);

  useEffect(() => {
    loadDeployments();
    loadHistory();
    loadCollections();
    loadStats();
  }, []);

  // ── Send request ──────────────────────────────────────────────────────────
  const handleSend = async () => {
    if (!selDep) return toast.error('Select a deployment first');
    setSending(true);
    setResult(null);

    let parsed: any = {};
    if (method === 'POST' && body.trim()) {
      try { parsed = JSON.parse(body); }
      catch { toast.error('Invalid JSON body'); setSending(false); return; }
    }

    try {
      const { data } = await playgroundAPI.proxy(selDep.id, parsed, path, method);
      setResult(data);
      // Scroll response into view
      setTimeout(() => responseRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
      await loadHistory();
      await loadStats();
    } catch (err: any) {
      const msg = err.response?.data?.detail || String(err);
      toast.error(msg);
      setResult({
        status_code: err.response?.status || 500,
        response:    { error: msg },
        latency_ms:  0,
        url:         '',
        method,
        simulated:   false,
        timestamp:   new Date().toISOString(),
      });
    } finally { setSending(false); }
  };

  // ── Keyboard shortcut: Ctrl+Enter → Send ─────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleSend();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selDep, body, path, method]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const copyResult = () => {
    if (!result) return;
    navigator.clipboard.writeText(JSON.stringify(result.response, null, 2));
    toast.success('Response copied!');
  };

  const copyCurl = () => {
    if (!selDep) return;
    const base = selDep.endpoint_url || `http://localhost:${selDep.port}`;
    const curl = method === 'POST'
      ? `curl -X POST "${base}${path}" \\\n  -H "Content-Type: application/json" \\\n  -d '${body.replace(/\n/g,'')}'`
      : `curl "${base}${path}"`;
    navigator.clipboard.writeText(curl);
    toast.success('cURL copied!');
  };

  const handleClearHistory = async () => {
    await playgroundAPI.clearHistory();
    setHistory([]);
    toast.success('History cleared');
  };

  const replayRecord = (rec: HistoryRecord) => {
    const dep = deployments.find(d => d.id === rec.deployment_id);
    if (dep) setSelDep(dep);
    setMethod(rec.method);
    setPath(rec.path);
    if (rec.request_body && Object.keys(rec.request_body).length)
      setBody(JSON.stringify(rec.request_body, null, 2));
    toast.success('Request loaded — press Send to replay');
  };

  const selectRecord = (rec: HistoryRecord) => {
    replayRecord(rec);
    setResult({
      status_code: rec.status_code,
      response:    rec.response_body,
      latency_ms:  rec.latency_ms,
      url:         rec.url || '',
      method:      rec.method,
      simulated:   false,
      timestamp:   rec.timestamp || '',
    });
  };

  const handleSaveCollection = async () => {
    if (!selDep || !saveName.trim()) return;
    await playgroundAPI.saveCollection(saveName, selDep.id, { method, path, body });
    toast.success('Saved to collection!');
    setShowSave(false);
    setSaveName('');
    loadCollections();
  };

  const handleEndpointSelect = (preset: typeof ENDPOINT_PRESETS[0]) => {
    setMethod(preset.method);
    setPath(preset.path);
    if (TEMPLATE_BODIES[preset.path] !== undefined) setBody(TEMPLATE_BODIES[preset.path]);
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-screen overflow-hidden">
      <Header title="API Playground" subtitle="Test deployed models interactively" />

      <div className="flex flex-1 overflow-hidden">
        {/* ══════════════════════════════════════════════════════════════════
            LEFT PANEL — History + Collections
        ══════════════════════════════════════════════════════════════════ */}
        <aside className="w-72 border-r border-white/[0.06] flex flex-col overflow-hidden flex-shrink-0">

          {/* Panel tabs */}
          <div className="flex border-b border-white/[0.06]">
            {([
              { key: 'history',     icon: History,  label: 'History' },
              { key: 'collections', icon: BookOpen, label: 'Saved' },
            ] as const).map(t => (
              <button key={t.key} onClick={() => setPanel(t.key)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-3 text-xs font-medium transition-colors
                  ${panel === t.key ? 'text-white/80 border-b-2 border-blue-500' : 'text-white/30 hover:text-white/50'}`}>
                <t.icon size={12} /> {t.label}
                {t.key === 'history' && history.length > 0 && (
                  <span className="text-[10px] bg-white/[0.08] text-white/35 px-1.5 rounded-full">{history.length}</span>
                )}
              </button>
            ))}
          </div>

          {/* Stats strip */}
          {stats && (
            <div className="grid grid-cols-3 border-b border-white/[0.05] divide-x divide-white/[0.05]">
              {[
                { v: stats.total_requests,         l: 'Requests' },
                { v: `${stats.avg_latency_ms}ms`, l: 'Avg Latency' },
                { v: stats.success_count,          l: 'Success' },
              ].map(s => (
                <div key={s.l} className="py-2 text-center">
                  <p className="text-xs font-bold font-mono text-white/60">{s.v}</p>
                  <p className="text-[9px] text-white/20">{s.l}</p>
                </div>
              ))}
            </div>
          )}

          {/* History panel */}
          {panel === 'history' && (
            <div className="flex-1 overflow-y-auto">
              {history.length > 0 && (
                <div className="flex items-center justify-between px-4 py-2 border-b border-white/[0.04]">
                  <span className="text-[10px] text-white/25">{history.length} requests</span>
                  <button onClick={handleClearHistory}
                    className="flex items-center gap-1 text-[10px] text-white/25 hover:text-red-400 transition-colors">
                    <Trash2 size={10} /> Clear
                  </button>
                </div>
              )}
              <div className="space-y-px p-2">
                {history.length === 0 ? (
                  <div className="text-center py-12">
                    <History size={24} className="text-white/10 mx-auto mb-2" />
                    <p className="text-xs text-white/20">No requests yet</p>
                    <p className="text-[10px] text-white/10 mt-0.5">Send a request to see history</p>
                  </div>
                ) : (
                  history.map(rec => (
                    <HistoryItem
                      key={rec.id}
                      rec={rec}
                      onReplay={() => replayRecord(rec)}
                      onSelect={() => selectRecord(rec)}
                    />
                  ))
                )}
              </div>
            </div>
          )}

          {/* Collections panel */}
          {panel === 'collections' && (
            <div className="flex-1 overflow-y-auto">
              <div className="p-3 border-b border-white/[0.04]">
                <button onClick={() => setShowSave(s => !s)}
                  className="w-full flex items-center gap-1.5 justify-center py-2 rounded-xl bg-blue-500/10 text-blue-400 hover:bg-blue-500/15 text-xs font-medium transition-all border border-blue-500/20">
                  <Save size={11} /> Save Current Request
                </button>
                {showSave && (
                  <div className="mt-2 flex gap-2">
                    <input value={saveName} onChange={e => setSaveName(e.target.value)}
                      placeholder="Collection name…" className="glass-input text-xs flex-1" />
                    <button onClick={handleSaveCollection} className="btn-gradient text-xs px-3">Save</button>
                  </div>
                )}
              </div>
              <div className="space-y-1 p-2">
                {collections.length === 0 ? (
                  <div className="text-center py-10">
                    <BookOpen size={22} className="text-white/10 mx-auto mb-2" />
                    <p className="text-xs text-white/20">No saved requests</p>
                  </div>
                ) : (
                  collections.map(col => (
                    <div key={col.id} className="glass-card p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium text-white/60">{col.name}</span>
                        <button onClick={async () => { await playgroundAPI.deleteCollection(col.id); loadCollections(); }}
                          className="text-white/20 hover:text-red-400 transition-colors"><X size={11} /></button>
                      </div>
                      <div className="space-y-1">
                        {(col.requests || []).map((req: any, i: number) => (
                          <button key={i} onClick={() => { setMethod(req.method); setPath(req.path); if (req.body) setBody(req.body); }}
                            className="w-full flex items-center gap-2 text-left text-[10px] text-white/35 hover:text-white/60 transition-colors py-1">
                            <ChevronRight size={9} />
                            <span className={`font-bold ${req.method === 'POST' ? 'text-blue-400' : 'text-emerald-400'}`}>{req.method}</span>
                            <span className="font-mono">{req.path}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </aside>

        {/* ══════════════════════════════════════════════════════════════════
            CENTRE — Request Builder
        ══════════════════════════════════════════════════════════════════ */}
        <main className="flex-1 overflow-y-auto flex flex-col min-w-0">

          {/* URL bar */}
          <div className="p-5 border-b border-white/[0.06] space-y-3">

            {/* Deployment selector + method + path */}
            <div className="flex items-center gap-2 flex-wrap">

              {/* Deployment dropdown */}
              <div className="relative">
                <button onClick={() => setDepOpen(o => !o)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all
                    ${selDep ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : 'bg-white/[0.05] border-white/[0.08] text-white/40'}
                    hover:bg-white/[0.08]`}>
                  {selDep
                    ? <><div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />{selDep.name}</>
                    : <><WifiOff size={13} /> No Deployment</>}
                  <ChevronDown size={13} />
                </button>
                {depOpen && (
                  <div className="absolute top-full mt-1 left-0 z-30 w-64 glass-card border border-white/10 shadow-2xl py-1">
                    {deployments.length === 0 ? (
                      <p className="text-xs text-white/30 px-4 py-3">No running deployments</p>
                    ) : (
                      deployments.map(d => (
                        <button key={d.id} onClick={() => { setSelDep(d); setDepOpen(false); }}
                          className={`w-full text-left px-4 py-2.5 text-sm hover:bg-white/[0.05] transition-colors
                            ${selDep?.id === d.id ? 'text-emerald-300 bg-emerald-500/[0.04]' : 'text-white/60'}`}>
                          <div className="font-medium">{d.name}</div>
                          <div className="text-[10px] text-white/30 font-mono mt-0.5">{d.model_name} · v{d.version_tag} · :{d.port}</div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Method */}
              <select value={method} onChange={e => setMethod(e.target.value)}
                className={`glass-select text-sm font-bold font-mono px-3 py-2
                  ${method === 'POST' ? 'text-blue-400' : 'text-emerald-400'}`}>
                <option value="POST">POST</option>
                <option value="GET">GET</option>
              </select>

              {/* Path */}
              <div className="flex-1 relative min-w-[200px]">
                <input
                  value={path}
                  onChange={e => setPath(e.target.value)}
                  className="glass-input font-mono text-sm w-full pr-28"
                  placeholder="/predict"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
                  {ENDPOINT_PRESETS.map(p => (
                    <button key={p.path} onClick={() => handleEndpointSelect(p)}
                      title={p.desc}
                      className={`text-[9px] px-1.5 py-0.5 rounded font-mono transition-colors
                        ${path === p.path ? 'bg-blue-500/20 text-blue-300' : 'bg-white/[0.04] text-white/25 hover:text-white/50'}`}>
                      {p.path.replace('/', '')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Send button */}
              <button
                onClick={handleSend}
                disabled={sending || !selDep}
                className="btn-gradient px-5 py-2 text-sm font-semibold disabled:opacity-40 flex items-center gap-2"
              >
                {sending
                  ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Sending…</>
                  : <><Send size={14} /> Send<span className="text-white/40 text-xs ml-1">⌘↵</span></>}
              </button>
            </div>

            {/* Endpoint quick-select pills */}
            <div className="flex items-center gap-2 flex-wrap">
              {ENDPOINT_PRESETS.map(ep => (
                <button key={ep.path} onClick={() => handleEndpointSelect(ep)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all
                    ${path === ep.path && method === ep.method
                      ? 'bg-blue-500/15 text-blue-300 border border-blue-500/25'
                      : 'bg-white/[0.04] text-white/35 hover:bg-white/[0.07] hover:text-white/60'}`}>
                  <span className={`text-[9px] font-bold ${ep.method === 'POST' ? 'text-blue-400' : 'text-emerald-400'}`}>{ep.method}</span>
                  <span className="font-mono">{ep.path}</span>
                </button>
              ))}
              <button onClick={copyCurl}
                className="ml-auto flex items-center gap-1.5 text-xs text-white/25 hover:text-white/50 transition-colors">
                <Terminal size={11} /> cURL
              </button>
            </div>
          </div>

          {/* Request body editor */}
          {method === 'POST' && (
            <div className="p-5 border-b border-white/[0.06] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-white/40 uppercase tracking-wider">Request Body</span>
                  <span className="text-[10px] text-white/20">JSON</span>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => setShowHeaders(h => !h)}
                    className={`text-xs flex items-center gap-1 transition-colors ${showHeaders ? 'text-blue-400' : 'text-white/25 hover:text-white/50'}`}>
                    Headers {showHeaders ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  </button>
                  {EXAMPLE_TEMPLATES.map(t => (
                    <button key={t.label} onClick={() => setBody(t.body)}
                      className="text-[10px] px-2 py-0.5 rounded bg-white/[0.04] text-white/30 hover:bg-white/[0.08] hover:text-white/60 transition-colors">
                      {t.label}
                    </button>
                  ))}
                  <button onClick={() => { try { setBody(JSON.stringify(JSON.parse(body), null, 2)); } catch {} }}
                    className="text-[10px] px-2 py-0.5 rounded bg-white/[0.04] text-white/30 hover:text-white/60 transition-colors">
                    Format
                  </button>
                </div>
              </div>

              {showHeaders && (
                <div className="space-y-1">
                  <p className="text-[10px] text-white/25 uppercase tracking-wider">Headers</p>
                  <JsonEditor value={headers} onChange={setHeaders} rows={4} />
                </div>
              )}

              <JsonEditor
                value={body}
                onChange={setBody}
                rows={10}
                placeholder={`{\n  "instances": [[5.1, 3.5, 1.4, 0.2]]\n}`}
              />
            </div>
          )}

          {/* ── Response panel ── */}
          <div ref={responseRef} className="p-5 flex-1">
            {!result && !sending && (
              <div className="flex flex-col items-center justify-center h-48 text-center">
                <div className="w-14 h-14 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mb-4">
                  <Play size={22} className="text-white/15" />
                </div>
                <p className="text-sm text-white/30">Hit Send to see the response</p>
                <p className="text-xs text-white/15 mt-1">⌘ + Enter to send quickly</p>
              </div>
            )}

            {sending && (
              <div className="flex items-center justify-center h-32">
                <div className="flex items-center gap-3 text-white/40">
                  <div className="w-5 h-5 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                  <span className="text-sm">Waiting for response…</span>
                </div>
              </div>
            )}

            {result && !sending && (
              <div className="space-y-4 animate-fade-in">
                {/* Response meta bar */}
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-3">
                    <StatusBadge code={result.status_code} />
                    <LatencyBadge ms={result.latency_ms} />
                    {result.simulated && (
                      <span className="text-[10px] px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        simulated
                      </span>
                    )}
                    {result.error && (
                      <span className="text-[10px] text-red-400 flex items-center gap-1">
                        <AlertCircle size={10} /> {result.error}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-white/20">
                      {result.timestamp ? new Date(result.timestamp).toLocaleTimeString() : ''}
                    </span>
                    <button onClick={copyResult}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-white/40 hover:text-white/70 hover:bg-white/[0.05] transition-colors">
                      <Copy size={11} /> Copy
                    </button>
                  </div>
                </div>

                {/* URL echo */}
                {result.url && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-black/20 border border-white/[0.05]">
                    <span className={`text-[10px] font-bold font-mono ${result.method === 'POST' ? 'text-blue-400' : 'text-emerald-400'}`}>
                      {result.method}
                    </span>
                    <span className="text-xs font-mono text-white/35 truncate">{result.url}</span>
                  </div>
                )}

                {/* Response body */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-white/30 uppercase tracking-wider">Response Body</p>
                  <JsonView data={result.response} maxH="max-h-[380px]" />
                </div>

                {/* Prediction highlight */}
                {result.response?.predictions !== undefined && (
                  <div className="glass-card p-4 border border-emerald-500/15 bg-emerald-500/[0.03]">
                    <p className="text-xs font-semibold text-emerald-400/70 mb-2 uppercase tracking-wider">Predictions</p>
                    <div className="flex flex-wrap gap-2">
                      {(result.response.predictions as any[]).map((p, i) => (
                        <div key={i}
                          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                          <span className="text-[10px] text-emerald-400/60">#{i}</span>
                          <span className="text-sm font-bold font-mono text-emerald-300">{String(p)}</span>
                        </div>
                      ))}
                    </div>
                    {result.response.probabilities && (
                      <div className="mt-3 pt-3 border-t border-emerald-500/15">
                        <p className="text-[10px] text-emerald-400/50 mb-2">Class Probabilities</p>
                        <div className="space-y-1.5">
                          {(result.response.probabilities as number[][]).map((row, i) => (
                            <div key={i} className="flex items-center gap-2">
                              <span className="text-[10px] text-white/30 w-4">#{i}</span>
                              <div className="flex gap-1 flex-1">
                                {row.map((p, j) => (
                                  <div key={j} className="flex-1">
                                    <div className="text-[9px] text-white/30 text-center mb-0.5">C{j}</div>
                                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-emerald-400"
                                        style={{ width: `${Math.round(p * 100)}%` }}
                                      />
                                    </div>
                                    <div className="text-[9px] text-white/30 text-center mt-0.5">{(p*100).toFixed(0)}%</div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>

        {/* ══════════════════════════════════════════════════════════════════
            RIGHT PANEL — Deployment info + connection status
        ══════════════════════════════════════════════════════════════════ */}
        <aside className="w-60 border-l border-white/[0.06] p-4 overflow-y-auto flex-shrink-0 space-y-4">
          <p className="text-[10px] uppercase tracking-wider text-white/25 font-semibold">Connection</p>

          {selDep ? (
            <>
              <div className={`glass-card p-3 border ${selDep.status === 'running' ? 'border-emerald-500/20 bg-emerald-500/[0.04]' : 'border-white/[0.07]'}`}>
                <div className="flex items-center gap-2 mb-2">
                  {selDep.status === 'running'
                    ? <Wifi size={12} className="text-emerald-400" />
                    : <WifiOff size={12} className="text-white/25" />}
                  <span className={`text-xs font-semibold ${selDep.status === 'running' ? 'text-emerald-300' : 'text-white/35'}`}>
                    {selDep.status === 'running' ? 'Connected' : selDep.status}
                  </span>
                </div>
                {[
                  ['Model',  selDep.model_name],
                  ['Version', `v${selDep.version_tag}`],
                  ['Framework', selDep.framework],
                  ['Port', `:${selDep.port}`],
                  ['Replicas', `${selDep.replicas}×`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between text-[11px] mt-1">
                    <span className="text-white/25">{k}</span>
                    <span className="text-white/55 font-mono">{v}</span>
                  </div>
                ))}
              </div>

              {selDep.endpoint_url && (
                <div className="glass-card p-3">
                  <p className="text-[10px] text-white/25 mb-1.5">Base URL</p>
                  <code className="text-[10px] font-mono text-blue-300 break-all leading-relaxed">
                    {selDep.endpoint_url}
                  </code>
                  <button onClick={() => { navigator.clipboard.writeText(selDep.endpoint_url!); toast.success('Copied!'); }}
                    className="mt-2 flex items-center gap-1 text-[10px] text-white/25 hover:text-white/50 transition-colors">
                    <Copy size={9} /> Copy URL
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-8">
              <WifiOff size={20} className="text-white/10 mx-auto mb-2" />
              <p className="text-[11px] text-white/20">No deployment selected</p>
              <p className="text-[10px] text-white/12 mt-0.5">Select a running deployment above</p>
            </div>
          )}

          {/* Keyboard shortcuts */}
          <div className="space-y-1.5 pt-2 border-t border-white/[0.05]">
            <p className="text-[10px] uppercase tracking-wider text-white/20 font-semibold">Shortcuts</p>
            {[
              ['⌘ + Enter', 'Send request'],
              ['Format btn', 'Pretty-print JSON'],
              ['History row', 'Replay request'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between text-[10px]">
                <span className="font-mono text-white/30">{k}</span>
                <span className="text-white/20">{v}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
