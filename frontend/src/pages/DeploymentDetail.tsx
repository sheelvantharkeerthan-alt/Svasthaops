import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Rocket, CheckCircle, XCircle, RefreshCw, StopCircle,
  AlertCircle, Play, Copy, Download, Terminal, Activity, Sliders,
  Code2, Info, Heart, ExternalLink, Clock, Cpu, Server, Zap,
} from 'lucide-react';
import Header from '../components/layout/Header';
import { deploymentsAPI } from '../services/api';
import type { Deployment } from '../types';
import toast from 'react-hot-toast';

// ── Status config ──────────────────────────────────────────────────────────
const STATUS: Record<string, { label: string; icon: typeof Clock; color: string; bg: string }> = {
  pending:   { label: 'Pending',   icon: Clock,       color: 'text-slate-400',  bg: 'bg-slate-500/10' },
  packaging: { label: 'Packaging', icon: RefreshCw,   color: 'text-blue-400',   bg: 'bg-blue-500/10' },
  building:  { label: 'Building',  icon: RefreshCw,   color: 'text-amber-400',  bg: 'bg-amber-500/10' },
  deploying: { label: 'Deploying', icon: RefreshCw,   color: 'text-purple-400', bg: 'bg-purple-500/10' },
  running:   { label: 'Running',   icon: CheckCircle, color: 'text-emerald-400',bg: 'bg-emerald-500/10' },
  unhealthy: { label: 'Unhealthy', icon: AlertCircle, color: 'text-red-400',    bg: 'bg-red-500/10' },
  stopping:  { label: 'Stopping',  icon: StopCircle,  color: 'text-slate-400',  bg: 'bg-slate-500/10' },
  stopped:   { label: 'Stopped',   icon: StopCircle,  color: 'text-slate-400',  bg: 'bg-slate-600/10' },
  failed:    { label: 'Failed',    icon: XCircle,     color: 'text-red-400',    bg: 'bg-red-500/10' },
};
const ACTIVE_BUILD = new Set(['pending','packaging','building','deploying']);
const RUNNING_SET  = new Set(['running','unhealthy']);

type Tab = 'overview' | 'logs' | 'test' | 'code' | 'docs';

// ── Endpoint docs ──────────────────────────────────────────────────────────
function EndpointDocs({ dep }: { dep: Deployment }) {
  const base = dep.endpoint_url || `http://localhost:${dep.port}`;
  const endpoints = [
    {
      method: 'GET',  path: '/health', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      desc: 'Liveness + readiness probe',
      response: JSON.stringify({ status: 'healthy', model: dep.model_name, version: dep.version_tag, requests: 0 }, null, 2),
    },
    {
      method: 'POST', path: '/predict', color: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
      desc: 'Run model inference on input instances',
      body: JSON.stringify({ instances: [[5.1, 3.5, 1.4, 0.2], [6.7, 3.1, 4.7, 1.5]] }, null, 2),
      response: JSON.stringify({ predictions: [0, 1], model_name: dep.model_name, model_version: dep.version_tag, latency_ms: 12.4 }, null, 2),
    },
    {
      method: 'GET',  path: '/info', color: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
      desc: 'Model metadata and training metrics',
      response: JSON.stringify({ name: dep.model_name, version: dep.version_tag, framework: dep.framework }, null, 2),
    },
    {
      method: 'GET',  path: '/metrics', color: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
      desc: 'Prometheus-style request metrics',
      response: JSON.stringify({ requests_total: 42, errors_total: 0, avg_latency_ms: 15.2, error_rate: 0 }, null, 2),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 border border-blue-500/15 bg-blue-500/[0.03]">
        <p className="text-xs font-medium text-white/40 mb-1.5">Base URL</p>
        <div className="flex items-center gap-2">
          <code className="text-sm font-mono text-blue-300 flex-1">{base}</code>
          <button onClick={() => { navigator.clipboard.writeText(base); toast.success('Copied!'); }}
            className="p-1.5 hover:bg-white/[0.06] rounded-lg text-white/30 hover:text-white/60 transition-colors">
            <Copy size={13} />
          </button>
          {dep.status === 'running' && (
            <a href={`${base}/docs`} target="_blank" rel="noopener noreferrer"
              className="p-1.5 hover:bg-white/[0.06] rounded-lg text-white/30 hover:text-white/60 transition-colors">
              <ExternalLink size={13} />
            </a>
          )}
        </div>
      </div>

      {endpoints.map(ep => (
        <div key={ep.path} className="glass-card p-5">
          <div className="flex items-center gap-3 mb-3">
            <span className={`text-[10px] px-2 py-0.5 rounded border font-bold font-mono ${ep.color}`}>{ep.method}</span>
            <code className="text-sm font-mono text-white/70">{base}{ep.path}</code>
            <button onClick={() => { navigator.clipboard.writeText(`${base}${ep.path}`); toast.success('Copied!'); }}
              className="ml-auto p-1 hover:bg-white/[0.06] rounded text-white/20 hover:text-white/50 transition-colors">
              <Copy size={11} />
            </button>
          </div>
          <p className="text-xs text-white/35 mb-3">{ep.desc}</p>
          {ep.body && (
            <>
              <p className="text-[10px] text-white/25 uppercase tracking-wider mb-1">Request Body</p>
              <pre className="text-[11px] font-mono bg-black/30 rounded-xl p-3 text-white/50 overflow-x-auto mb-3">{ep.body}</pre>
            </>
          )}
          <p className="text-[10px] text-white/25 uppercase tracking-wider mb-1">Response</p>
          <pre className="text-[11px] font-mono bg-black/30 rounded-xl p-3 text-emerald-300/60 overflow-x-auto">{ep.response}</pre>
          <p className="text-[10px] text-white/25 mt-2">
            curl: <code className="text-white/35 font-mono">curl {ep.method === 'POST' ? `-X POST -H "Content-Type: application/json" -d '{...}' ` : ''}{base}{ep.path}</code>
          </p>
        </div>
      ))}
    </div>
  );
}

// ── Test Predict Panel ─────────────────────────────────────────────────────
function TestPanel({ dep }: { dep: Deployment }) {
  const [input, setInput] = useState(JSON.stringify({ instances: [[5.1, 3.5, 1.4, 0.2]] }, null, 2));
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);

  const run = async () => {
    setLoading(true);
    const t0 = performance.now();
    try {
      const body = JSON.parse(input);
      const { data } = await deploymentsAPI.testPredict(dep.id, body);
      setLatency(performance.now() - t0);
      setResult(data);
    } catch (err: any) {
      setResult({ error: err.response?.data?.detail || String(err) });
    } finally { setLoading(false); }
  };

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 border border-blue-500/15 bg-blue-500/[0.03]">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-medium text-white/40">POST {dep.predict_url || `http://localhost:${dep.port}/predict`}</p>
          <div className="flex items-center gap-2">
            {latency && <span className="text-[10px] text-emerald-400 font-mono">{latency.toFixed(0)}ms</span>}
            <button onClick={run} disabled={loading || dep.status !== 'running'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 text-xs font-medium transition-all border border-blue-500/20 disabled:opacity-40">
              {loading
                ? <span className="w-3 h-3 border border-blue-400/40 border-t-blue-400 rounded-full animate-spin" />
                : <Play size={11} />}
              Send Request
            </button>
          </div>
        </div>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          rows={6}
          className="w-full bg-black/20 rounded-xl p-3 text-xs font-mono text-white/60 border border-white/[0.06] outline-none focus:border-blue-500/30 resize-y"
          spellCheck={false}
        />
      </div>

      {result && (
        <div className={`glass-card p-4 border ${result.error ? 'border-red-500/20' : 'border-emerald-500/15'}`}>
          <p className="text-[10px] uppercase tracking-wider text-white/25 mb-2">
            {result.error ? 'Error Response' : 'Prediction Response'}
            {result._simulated && <span className="ml-2 text-amber-400/70">(simulated)</span>}
          </p>
          <pre className={`text-xs font-mono rounded-xl overflow-x-auto ${result.error ? 'text-red-400/70' : 'text-emerald-300/70'}`}>
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      )}

      {dep.status !== 'running' && (
        <div className="glass-card p-4 border border-amber-500/15 bg-amber-500/[0.04]">
          <p className="text-xs text-amber-300/80">
            Deployment must be <strong>running</strong> to send live requests. Start the Celery worker to deploy the container.
          </p>
        </div>
      )}

      <div className="glass-card p-4">
        <p className="text-xs font-medium text-white/40 mb-3">Quick Examples</p>
        <div className="space-y-2">
          {[
            { label: 'Single instance', payload: { instances: [[5.1, 3.5, 1.4, 0.2]] } },
            { label: 'Batch (3 rows)',  payload: { instances: [[5.1, 3.5, 1.4, 0.2], [6.7, 3.1, 4.7, 1.5], [4.8, 3.0, 1.4, 0.1]] } },
            { label: 'With probas',     payload: { instances: [[5.1, 3.5, 1.4, 0.2]], return_proba: true } },
          ].map(ex => (
            <button key={ex.label} onClick={() => setInput(JSON.stringify(ex.payload, null, 2))}
              className="w-full text-left text-xs text-white/40 hover:text-white/60 glass-card px-3 py-2 hover:bg-white/[0.04] transition-colors">
              {ex.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Generated Code Tab ─────────────────────────────────────────────────────
function CodeTab({ dep }: { dep: Deployment }) {
  const [tab, setTab] = useState<'python' | 'curl' | 'dockerfile'>('python');
  const [dockerfileContent, setDockerfileContent] = useState<string | null>(null);

  const base = dep.endpoint_url || `http://localhost:${dep.port}`;

  const pythonSnippet = `import requests

url = "${base}/predict"
payload = {"instances": [[5.1, 3.5, 1.4, 0.2]]}

response = requests.post(url, json=payload)
result = response.json()
print(result["predictions"])   # [0]
`;

  const curlSnippet = `# Single prediction
curl -X POST "${base}/predict" \\
  -H "Content-Type: application/json" \\
  -d '{"instances": [[5.1, 3.5, 1.4, 0.2]]}'

# Health check
curl "${base}/health"

# View auto-generated API docs
open "${base}/docs"
`;

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    toast.success('Copied to clipboard!');
  };

  const loadDockerfile = async () => {
    try {
      const content = await deploymentsAPI.downloadDockerfile(dep.id);
      setDockerfileContent(content);
    } catch { toast.error('Dockerfile not available yet'); }
  };

  useEffect(() => {
    if (tab === 'dockerfile') loadDockerfile();
  }, [tab]);

  const SNIPPETS: Record<'python' | 'curl' | 'dockerfile', string> = {
    python: pythonSnippet,
    curl: curlSnippet,
    dockerfile: dockerfileContent || '# Loading Dockerfile…',
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(['python', 'curl', 'dockerfile'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${tab === t ? 'bg-blue-500/15 text-blue-300 border border-blue-500/25' : 'text-white/35 hover:text-white/60 hover:bg-white/[0.04]'}`}>
            {t}
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <button onClick={() => copyCode(SNIPPETS[tab])}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-white/40 hover:text-white/70 hover:bg-white/[0.04] transition-colors">
            <Copy size={12} /> Copy
          </button>
          {tab === 'python' && (
            <button onClick={() => {
              const blob = new Blob([pythonSnippet], { type: 'text/plain' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a'); a.href = url; a.download = 'predict.py'; a.click();
            }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-white/40 hover:text-white/70 hover:bg-white/[0.04] transition-colors">
              <Download size={12} /> Download
            </button>
          )}
        </div>
      </div>
      <pre className="bg-black/30 rounded-2xl p-5 text-[12px] font-mono text-white/55 overflow-x-auto leading-relaxed border border-white/[0.04]">
        <code>{SNIPPETS[tab]}</code>
      </pre>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function DeploymentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const logRef = useRef<HTMLDivElement>(null);

  const [dep, setDep]     = useState<Deployment | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab]     = useState<Tab>('overview');
  const [stopping, setStopping] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const { data } = await deploymentsAPI.getById(id);
      setDep(data);
    } catch { toast.error('Failed to load deployment'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [id]);

  // Auto-refresh while building
  useEffect(() => {
    if (!dep) return;
    if (ACTIVE_BUILD.has(dep.status)) {
      const t = setInterval(load, 3000);
      return () => clearInterval(t);
    }
  }, [dep?.status]);

  // Scroll logs to bottom
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [dep?.logs]);

  const handleStop = async () => {
    if (!id) return;
    setStopping(true);
    try { await deploymentsAPI.stop(id); toast.success('Deployment stopped'); load(); }
    catch (err: any) { toast.error(err.response?.data?.detail || 'Failed'); }
    finally { setStopping(false); }
  };

  const handleRestart = async () => {
    if (!id) return;
    setRestarting(true);
    try { await deploymentsAPI.restart(id); toast.success('Restart triggered'); load(); }
    catch (err: any) { toast.error(err.response?.data?.detail || 'Failed'); }
    finally { setRestarting(false); }
  };

  const handleHealthCheck = async () => {
    if (!id) return;
    setCheckingHealth(true);
    try {
      const { data } = await deploymentsAPI.healthCheck(id);
      toast.success(`Health: ${data.health_status}`);
      load();
    } catch (err: any) { toast.error(err.response?.data?.detail || 'Health check failed'); }
    finally { setCheckingHealth(false); }
  };

  const handleDownloadService = async () => {
    if (!id) return;
    try {
      const code = await deploymentsAPI.downloadService(id);
      const blob = new Blob([code], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'service.py'; a.click();
      toast.success('service.py downloaded');
    } catch { toast.error('Service code not available yet'); }
  };

  if (loading || !dep) return (
    <div><Header title="Deployment" />
      <div className="flex items-center justify-center h-96">
        <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
      </div>
    </div>
  );

  const s   = STATUS[dep.status] || STATUS.pending;
  const SIcon = s.icon;
  const isBuilding = ACTIVE_BUILD.has(dep.status);
  const isRunning  = RUNNING_SET.has(dep.status);

  const TABS: { key: Tab; label: string; icon: typeof Activity }[] = [
    { key: 'overview', label: 'Overview',  icon: Info },
    { key: 'logs',     label: 'Build Logs',icon: Terminal },
    { key: 'test',     label: 'Test API',  icon: Play },
    { key: 'code',     label: 'Code',      icon: Code2 },
    { key: 'docs',     label: 'Endpoint Docs', icon: Activity },
  ];

  return (
    <div>
      <Header title={dep.name} subtitle={`Deployment · ${id?.slice(-8)}`} />
      <div className="p-8 animate-fade-in space-y-6">

        {/* Top bar */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/deployments')} className="btn-ghost text-sm">
              <ArrowLeft size={14} /> Deployments
            </button>
            <div className={`p-2.5 rounded-xl ${s.bg}`}>
              <SIcon size={18} className={`${s.color} ${isBuilding ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-white/80">{dep.name}</h1>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${s.bg} ${s.color}`}>{s.label}</span>
              </div>
              <p className="text-xs text-white/30">{dep.model_name} · v{dep.version_tag} · {dep.framework}</p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {isRunning && (
              <button onClick={handleHealthCheck} disabled={checkingHealth}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-xs font-medium border border-emerald-500/20 transition-all">
                <Heart size={12} className={checkingHealth ? 'animate-pulse' : ''} /> Health Check
              </button>
            )}
            <button onClick={handleDownloadService}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] text-white/50 hover:bg-white/[0.08] text-xs font-medium transition-all">
              <Download size={12} /> service.py
            </button>
            {(dep.status === 'stopped' || dep.status === 'failed') && (
              <button onClick={handleRestart} disabled={restarting}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 text-xs font-medium border border-blue-500/20 transition-all">
                <RefreshCw size={12} className={restarting ? 'animate-spin' : ''} /> Restart
              </button>
            )}
            {isRunning && (
              <button onClick={handleStop} disabled={stopping}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 text-red-300 hover:bg-red-500/20 text-xs font-medium border border-red-500/20 transition-all">
                <StopCircle size={12} /> {stopping ? 'Stopping…' : 'Stop'}
              </button>
            )}
          </div>
        </div>

        {/* ── Running status banner ── */}
        {dep.status === 'running' && dep.endpoint_url && (
          <div className="glass-card p-4 border border-emerald-500/20 bg-emerald-500/[0.04]">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <div>
                  <p className="text-xs font-semibold text-emerald-300">Live Endpoint</p>
                  <code className="text-sm font-mono text-emerald-200">{dep.predict_url}</code>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => { navigator.clipboard.writeText(dep.predict_url || ''); toast.success('Copied!'); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-300 text-xs border border-emerald-500/20 hover:bg-emerald-500/20 transition-all">
                  <Copy size={11} /> Copy URL
                </button>
                <button onClick={() => setTab('test')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/10 text-blue-300 text-xs border border-blue-500/20 hover:bg-blue-500/20 transition-all">
                  <Play size={11} /> Test Now
                </button>
                <button onClick={() => navigate(`/playground?deployment=${dep.id}`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/10 text-purple-300 text-xs border border-purple-500/20 hover:bg-purple-500/20 transition-all">
                  <Terminal size={11} /> Playground
                </button>
                <button onClick={() => navigate('/monitoring')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-500/10 text-indigo-300 text-xs border border-indigo-500/20 hover:bg-indigo-500/20 transition-all">
                  <Activity size={11} /> Monitor
                </button>
                <button onClick={() => navigate(`/drift?deployment=${dep.id}`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pink-500/10 text-pink-300 text-xs border border-pink-500/20 hover:bg-pink-500/20 transition-all">
                  <Sliders size={11} /> Data Drift
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Build progress (while building) ── */}
        {isBuilding && (
          <div className="glass-card p-5 border border-blue-500/15 bg-blue-500/[0.03]">
            <div className="flex items-center gap-3 mb-4">
              <RefreshCw size={14} className="text-blue-400 animate-spin flex-shrink-0" />
              <span className="text-sm font-medium text-blue-300">Deployment Pipeline Running…</span>
            </div>
            <div className="flex items-center gap-2">
              {['Packaging', 'Building', 'Deploying', 'Running'].map((ph, i) => {
                const phases: Record<string, number> = { packaging: 1, building: 2, deploying: 3, running: 4 };
                const cur = phases[dep.status] || 0;
                const done = i + 1 < cur;
                const active = i + 1 === cur;
                return (
                  <div key={ph} className="flex items-center flex-1">
                    <div className={`flex-1 py-2 px-3 rounded-xl text-center text-xs font-medium transition-all
                      ${done ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25' :
                        active ? 'bg-blue-500/15 text-blue-300 border border-blue-500/25 animate-pulse' :
                        'bg-white/[0.03] text-white/20 border border-white/[0.05]'}`}>
                      {done ? '✓ ' : active ? '⋯ ' : ''}{ph}
                    </div>
                    {i < 3 && <div className="w-3 h-px bg-white/[0.08] flex-shrink-0" />}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Stats row ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Port',     value: `:${dep.port}`,           icon: Server, color: 'text-white/60' },
            { label: 'Replicas', value: `${dep.replicas}×`,        icon: Cpu,    color: 'text-blue-400' },
            { label: 'Memory',   value: dep.memory_mb >= 1024 ? `${dep.memory_mb/1024}GB` : `${dep.memory_mb}MB`, icon: Zap, color: 'text-purple-400' },
            { label: 'Requests', value: dep.request_count.toLocaleString(), icon: Activity, color: 'text-emerald-400' },
          ].map(s => (
            <div key={s.label} className="glass-card p-4 flex items-center gap-3">
              <s.icon size={16} className={s.color} />
              <div>
                <p className={`text-base font-bold font-mono ${s.color}`}>{s.value}</p>
                <p className="text-[11px] text-white/25">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-6 border-b border-white/[0.06] overflow-x-auto">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap
                ${tab === t.key ? 'tab-active' : 'tab-inactive'}`}>
              <t.icon size={13} />
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Tab content ── */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="glass-card p-5 space-y-3">
              <p className="text-xs font-semibold text-white/30 uppercase tracking-wider">Configuration</p>
              {[
                ['Model',       dep.model_name],
                ['Version',     `v${dep.version_tag}`],
                ['Framework',   dep.framework],
                ['CPU Limit',   `${dep.cpu_limit} vCPU`],
                ['Health Path', '/health'],
                ['Created',     dep.created_at ? new Date(dep.created_at).toLocaleString() : '—'],
                ['Deployed',    dep.deployed_at ? new Date(dep.deployed_at).toLocaleString() : 'Pending'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-white/35">{k}</span>
                  <span className="text-white/70 font-mono text-right">{v || '—'}</span>
                </div>
              ))}
            </div>
            <div className="glass-card p-5 space-y-3">
              <p className="text-xs font-semibold text-white/30 uppercase tracking-wider">Runtime Metrics</p>
              {[
                ['Status',       s.label],
                ['Health',       dep.health_status || 'N/A'],
                ['Requests',     dep.request_count.toLocaleString()],
                ['Error Rate',   `${(dep.error_rate * 100).toFixed(1)}%`],
                ['Avg Latency',  dep.avg_latency_ms ? `${dep.avg_latency_ms.toFixed(1)}ms` : 'N/A'],
                ['Last Check',   dep.last_health_check ? new Date(dep.last_health_check).toLocaleString() : '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-white/35">{k}</span>
                  <span className={`font-mono ${k === 'Health' && dep.health_status === 'healthy' ? 'text-emerald-400' : k === 'Health' && dep.health_status === 'unhealthy' ? 'text-red-400' : 'text-white/70'}`}>{v}</span>
                </div>
              ))}
              {Object.keys(dep.env_vars || {}).length > 0 && (
                <>
                  <div className="pt-3 border-t border-white/[0.04]">
                    <p className="text-xs text-white/25 mb-2">Environment Variables</p>
                    {Object.entries(dep.env_vars).map(([k, v]) => (
                      <div key={k} className="flex justify-between text-xs font-mono">
                        <span className="text-white/30">{k}</span>
                        <span className="text-white/50">{v}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'logs' && (
          <div className="glass-card p-0 overflow-hidden border border-white/[0.06]">
            <div className="flex items-center justify-between px-5 py-3 border-b border-white/[0.06] bg-black/20">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-red-500/60" />
                <div className="w-3 h-3 rounded-full bg-amber-500/60" />
                <div className="w-3 h-3 rounded-full bg-emerald-500/60" />
                <span className="ml-3 text-xs text-white/30 font-mono">deployment.log</span>
              </div>
              <div className="flex items-center gap-2">
                {isBuilding && <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />}
                <span className="text-[10px] text-white/20">{dep.logs?.length || 0} lines</span>
              </div>
            </div>
            <div ref={logRef} className="p-5 h-96 overflow-y-auto font-mono text-[12px] space-y-0.5 bg-black/10">
              {(dep.logs || []).length === 0 ? (
                <p className="text-white/20">No logs yet. Waiting for deployment to start…</p>
              ) : (
                dep.logs.map((line, i) => {
                  const isError = line.includes('❌') || line.includes('ERROR') || line.includes('failed');
                  const isSuccess = line.includes('✅') || line.includes('SUCCESSFUL') || line.includes('healthy');
                  const isWarn = line.includes('WARN') || line.includes('⚠️');
                  return (
                    <div key={i} className={`${isError ? 'text-red-400' : isSuccess ? 'text-emerald-300' : isWarn ? 'text-amber-300' : 'text-white/40'} leading-relaxed`}>
                      {line}
                    </div>
                  );
                })
              )}
              {isBuilding && <div className="text-blue-400 animate-pulse">▌</div>}
            </div>
          </div>
        )}

        {tab === 'test' && <TestPanel dep={dep} />}
        {tab === 'code' && <CodeTab dep={dep} />}
        {tab === 'docs' && <EndpointDocs dep={dep} />}
      </div>
    </div>
  );
}
