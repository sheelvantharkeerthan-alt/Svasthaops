import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, RefreshCw, StopCircle, CheckCircle, XCircle,
  Clock, Terminal, BarChart3, Settings, FlaskConical, AlertCircle
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import Header from '../components/layout/Header';
import { trainingAPI } from '../services/api';
import type { TrainingJob } from '../types';
import toast from 'react-hot-toast';

// ── Colour helpers ─────────────────────────────────────────────────────────
const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

const LOG_LEVEL_STYLES: Record<string, string> = {
  info:    'text-white/70',
  warning: 'text-amber-300',
  error:   'text-red-400',
};

// ── Progress circle ────────────────────────────────────────────────────────
function ProgressCircle({ value }: { value: number }) {
  const r = 34;
  const circ = 2 * Math.PI * r;
  const dash = circ * (value / 100);
  return (
    <svg width="90" height="90" viewBox="0 0 90 90" className="-rotate-90">
      <circle cx="45" cy="45" r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="7" />
      <circle
        cx="45" cy="45" r={r} fill="none"
        stroke="url(#pg)" strokeWidth="7" strokeLinecap="round"
        strokeDasharray={`${dash} ${circ - dash}`}
        style={{ transition: 'stroke-dasharray 0.5s ease' }}
      />
      <defs>
        <linearGradient id="pg" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
    </svg>
  );
}

type Tab = 'overview' | 'logs' | 'metrics';

export default function TrainingJobDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [job, setJob] = useState<TrainingJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('overview');
  const [autoScroll, setAutoScroll] = useState(true);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadJob = useCallback(async () => {
    if (!id) return;
    try {
      const { data } = await trainingAPI.getJob(id);
      setJob(data);
      // Stop polling when job finishes
      if (['completed', 'failed', 'cancelled'].includes(data.status)) {
        if (intervalRef.current) clearInterval(intervalRef.current);
      }
    } catch { /* silent */ }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    loadJob().finally(() => setLoading(false));
  }, [id]);

  // Live polling
  useEffect(() => {
    intervalRef.current = setInterval(loadJob, 2500);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [loadJob]);

  // Auto-scroll logs
  useEffect(() => {
    if (autoScroll && tab === 'logs') {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [job?.logs?.length, tab, autoScroll]);

  const handleCancel = async () => {
    if (!id || !confirm('Cancel this training job?')) return;
    try {
      await trainingAPI.cancelJob(id);
      toast.success('Job cancelled');
      loadJob();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to cancel');
    }
  };

  // Build chart data from metric records
  const chartData = (() => {
    if (!job) return { data: [], keys: [] };
    // group metric_history-style from logs is not available here;
    // the job's metrics object is the final set.
    // For step-by-step we'd need the experiment metrics endpoint.
    return { data: [], keys: [] };
  })();

  const formatDuration = (s?: number) => {
    if (!s) return '—';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
  };

  const formatDate = (d?: string) => d ? new Date(d).toLocaleString() : '—';

  if (loading || !job) {
    return (
      <div>
        <Header title="Training Job" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  const isActive = ['queued', 'running'].includes(job.status);
  const statusIcon = {
    queued:    <Clock size={16} className="text-slate-400" />,
    running:   <RefreshCw size={16} className="text-blue-400 animate-spin" />,
    completed: <CheckCircle size={16} className="text-emerald-400" />,
    failed:    <XCircle size={16} className="text-red-400" />,
    cancelled: <AlertCircle size={16} className="text-amber-400" />,
  }[job.status];

  const TABS: { key: Tab; label: string; icon: typeof BarChart3 }[] = [
    { key: 'overview', label: 'Overview', icon: Settings },
    { key: 'logs', label: `Logs (${job.logs.length})`, icon: Terminal },
    { key: 'metrics', label: `Results (${Object.keys(job.metrics).length})`, icon: BarChart3 },
  ];

  return (
    <div>
      <Header
        title={`${job.framework} · ${job.algorithm.replace(/_/g, ' ')}`}
        subtitle={`Job ${job.id.slice(-8)} · ${job.dataset?.name || '—'} dataset`}
      />
      <div className="p-8 animate-fade-in space-y-6">

        {/* Top bar */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate('/training')} className="btn-ghost text-sm">
              <ArrowLeft size={15} /> Back
            </button>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] text-sm">
              {statusIcon}
              <span className="text-white/70 capitalize">{job.status}</span>
            </div>
            {job.experiment_id && (
              <Link to={`/experiments/${job.experiment_id}`}
                className="flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300">
                <FlaskConical size={12} /> View Experiment
              </Link>
            )}
          </div>
          {isActive && (
            <button onClick={handleCancel} className="btn-ghost text-sm text-red-400 border-red-500/20 hover:bg-red-500/10">
              <StopCircle size={14} /> Cancel Job
            </button>
          )}
        </div>

        {/* Hero progress card */}
        {isActive && (
          <div className="glass-card p-6 flex items-center gap-8">
            <div className="relative flex-shrink-0">
              <ProgressCircle value={job.progress} />
              <span className="absolute inset-0 flex items-center justify-center text-lg font-bold text-white font-mono">
                {Math.round(job.progress)}%
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-lg font-semibold text-white/80 mb-1">
                {job.status === 'queued' ? 'Waiting in queue…' : 'Training in progress…'}
              </p>
              {job.total_epochs && job.total_epochs > 0 && (
                <p className="text-sm text-white/40 mb-3">
                  Epoch {job.current_epoch} / {job.total_epochs}
                </p>
              )}
              <div className="h-2 bg-white/[0.05] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full transition-all duration-700"
                  style={{ width: `${job.progress}%` }}
                />
              </div>
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-xs text-white/30">Started</p>
              <p className="text-sm text-white/60 font-mono">{formatDate(job.started_at)}</p>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-6 border-b border-white/[0.06]">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 pb-3 text-sm font-medium transition-colors ${tab === t.key ? 'tab-active' : 'tab-inactive'}`}>
              <t.icon size={14} /> {t.label}
            </button>
          ))}
        </div>

        {/* ── Overview Tab ─── */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="glass-card p-6 space-y-4">
              <h3 className="text-xs font-semibold text-white/30 uppercase tracking-wider">Job Info</h3>
              {[
                ['Framework', job.framework],
                ['Algorithm', job.algorithm.replace(/_/g, ' ')],
                ['Dataset', job.dataset?.name || '—'],
                ['Test Split', `${((job.dataset?.test_size || 0.2) * 100).toFixed(0)}%`],
                ['Status', job.status],
                ['Celery Task', job.task_id ? job.task_id.slice(0, 16) + '…' : '—'],
                ['Duration', formatDuration(job.duration)],
                ['Created', formatDate(job.created_at)],
                ['Started', formatDate(job.started_at)],
                ['Finished', formatDate(job.completed_at)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-white/30">{k}</span>
                  <span className="text-white/70 font-mono truncate max-w-[55%] text-right">{v}</span>
                </div>
              ))}
            </div>

            <div className="glass-card p-6 space-y-4">
              <h3 className="text-xs font-semibold text-white/30 uppercase tracking-wider">Hyperparameters</h3>
              {Object.keys(job.hyperparameters).length === 0 ? (
                <p className="text-sm text-white/20">No hyperparameters</p>
              ) : Object.entries(job.hyperparameters).map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-white/30">{k}</span>
                  <span className="text-white/70 font-mono">{String(v)}</span>
                </div>
              ))}
            </div>

            {job.status === 'failed' && job.error_message && (
              <div className="col-span-full glass-card p-5 border-red-500/20 bg-red-500/5">
                <p className="text-xs font-semibold text-red-400 mb-2">Error</p>
                <pre className="text-sm text-red-300/80 whitespace-pre-wrap font-mono">{job.error_message}</pre>
              </div>
            )}
          </div>
        )}

        {/* ── Logs Tab ─── */}
        {tab === 'logs' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-white/30">{job.logs.length} log entries</p>
              <label className="flex items-center gap-2 text-xs text-white/40 cursor-pointer">
                <input type="checkbox" checked={autoScroll} onChange={e => setAutoScroll(e.target.checked)}
                  className="w-3 h-3" />
                Auto-scroll
              </label>
            </div>
            <div className="glass-card p-0 overflow-hidden">
              <div className="h-[480px] overflow-y-auto p-5 font-mono text-sm space-y-1 bg-black/20">
                {job.logs.length === 0 ? (
                  <p className="text-white/20">No logs yet…</p>
                ) : job.logs.map((log, i) => (
                  <div key={i} className={`flex gap-3 ${LOG_LEVEL_STYLES[log.level] || LOG_LEVEL_STYLES.info}`}>
                    <span className="text-white/20 flex-shrink-0 text-xs pt-0.5">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="break-all leading-relaxed">{log.message}</span>
                  </div>
                ))}
                <div ref={logsEndRef} />
              </div>
            </div>
          </div>
        )}

        {/* ── Metrics Tab ─── */}
        {tab === 'metrics' && (
          <div className="space-y-6">
            {Object.keys(job.metrics).length === 0 ? (
              <div className="glass-card p-12 text-center text-white/30 text-sm">
                {isActive ? 'Metrics will appear here as training progresses…' : 'No metrics recorded for this job.'}
              </div>
            ) : (
              <>
                {/* Metric cards */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {Object.entries(job.metrics).filter(([, v]) => typeof v === 'number').map(([k, v], i) => (
                    <div key={k} className="glass-card p-4 text-center">
                      <p className="text-xs text-white/30 mb-1 truncate">{k.replace(/_/g, ' ')}</p>
                      <p className="text-2xl font-bold font-mono"
                        style={{ color: CHART_COLORS[i % CHART_COLORS.length] }}>
                        {(v as number).toFixed(4)}
                      </p>
                    </div>
                  ))}
                </div>

                {/* All metrics table */}
                <div className="glass-card p-0 overflow-hidden">
                  <table className="glass-table">
                    <thead><tr><th>Metric</th><th>Value</th></tr></thead>
                    <tbody>
                      {Object.entries(job.metrics).map(([k, v]) => (
                        <tr key={k}>
                          <td className="text-white/60">{k}</td>
                          <td className="font-mono text-white/80">
                            {typeof v === 'number' ? v.toFixed(6) : String(v)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
