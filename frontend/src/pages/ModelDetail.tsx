import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Box, Plus, ChevronRight, Check,
  CheckCircle, Archive, FlaskConical, Copy,
  RotateCcw, Clock, Zap, AlertTriangle, RefreshCw,
  Package, Tag, Settings2, Activity, GitBranch,
} from 'lucide-react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import { modelsAPI, experimentsAPI, projectsAPI } from '../services/api';
import type { MLModel } from '../types';
import toast from 'react-hot-toast';
import api from '../services/api';

// ── Types ──────────────────────────────────────────────────────────────────
interface ModelVersion {
  id: string;
  model_id: string;
  version: string;
  description: string;
  stage: 'none' | 'staging' | 'production' | 'archived';
  metrics: Record<string, any>;
  experiment_id?: string;
  file_path?: string;
  file_size?: number;
  created_at?: string;
  tags?: string[];
}

interface Activity {
  id: string;
  action: string;
  message: string;
  user: string;
  timestamp?: string;
  version_id?: string;
}

// ── Stage config ───────────────────────────────────────────────────────────
const STAGE_CFG: Record<string, {
  label: string; icon: typeof CheckCircle;
  dot: string; bg: string; border: string; textColor: string; badgeBg: string;
}> = {
  production: {
    label: 'Production', icon: CheckCircle,
    dot: 'bg-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30',
    textColor: 'text-emerald-300', badgeBg: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25',
  },
  staging: {
    label: 'Staging', icon: Zap,
    dot: 'bg-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/30',
    textColor: 'text-blue-300', badgeBg: 'bg-blue-500/15 text-blue-300 border border-blue-500/25',
  },
  none: {
    label: 'Undeployed', icon: Clock,
    dot: 'bg-white/20', bg: 'bg-white/[0.04]', border: 'border-white/[0.08]',
    textColor: 'text-white/40', badgeBg: 'bg-white/[0.05] text-white/30 border border-white/[0.08]',
  },
  archived: {
    label: 'Archived', icon: Archive,
    dot: 'bg-slate-500', bg: 'bg-slate-500/10', border: 'border-slate-500/20',
    textColor: 'text-slate-400', badgeBg: 'bg-slate-500/15 text-slate-400 border border-slate-500/20',
  },
};

const ACTION_COLORS: Record<string, string> = {
  model_created:        'text-blue-400',
  version_created:      'text-purple-400',
  promoted_to_production: 'text-emerald-400',
  promoted_to_staging:  'text-blue-400',
  rolled_back:          'text-amber-400',
  archived:             'text-slate-400',
  rollback:             'text-amber-400',
  auto_archived:        'text-slate-400',
};

// ── Stage pipeline visual ──────────────────────────────────────────────────
function StagePipeline({ versions }: { versions: ModelVersion[] }) {
  const prod    = versions.find(v => v.stage === 'production');
  const staging = versions.find(v => v.stage === 'staging');
  const latest  = versions.find(v => v.stage === 'none');

  return (
    <div className="glass-card p-5">
      <p className="text-xs font-semibold text-white/30 uppercase tracking-wider mb-4">Deployment Pipeline</p>
      <div className="flex items-stretch gap-0">
        {[
          { label: 'Development', sub: latest ? `v${latest.version}` : 'No undeployed', stage: 'none', version: latest },
          { label: 'Staging',     sub: staging ? `v${staging.version}` : 'None in staging', stage: 'staging', version: staging },
          { label: 'Production',  sub: prod ? `v${prod.version}` : 'None in production', stage: 'production', version: prod },
        ].map((step, i) => {
          const cfg = STAGE_CFG[step.stage];
          const hasVersion = !!step.version;
          return (
            <div key={step.label} className="flex items-center flex-1">
              <div className={`flex-1 p-4 rounded-2xl border transition-all
                ${hasVersion ? `${cfg.bg} ${cfg.border}` : 'bg-white/[0.02] border-white/[0.05]'}`}>
                <div className={`flex items-center gap-2 mb-2`}>
                  <div className={`w-2 h-2 rounded-full ${hasVersion ? cfg.dot : 'bg-white/15'}`} />
                  <span className={`text-xs font-semibold ${hasVersion ? cfg.textColor : 'text-white/25'}`}>{step.label}</span>
                </div>
                <p className={`text-sm font-mono font-bold ${hasVersion ? 'text-white/80' : 'text-white/20'}`}>{step.sub}</p>
                {step.version && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {Object.entries(step.version.metrics)
                      .filter(([k, v]) => typeof v === 'number' && ['accuracy', 'f1_score', 'r2_score', 'roc_auc'].includes(k))
                      .slice(0, 2)
                      .map(([k, v]) => (
                        <span key={k} className="text-[10px] font-mono text-white/35">
                          {k.replace(/_/g, ' ')}: {(v as number).toFixed(3)}
                        </span>
                      ))}
                  </div>
                )}
              </div>
              {i < 2 && (
                <div className="flex items-center px-1">
                  <div className={`h-px w-6 ${staging || prod ? 'bg-white/15' : 'bg-white/[0.06]'}`} />
                  <ChevronRight size={12} className="text-white/15 -ml-1" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Version row ────────────────────────────────────────────────────────────
interface VersionRowProps {
  version: ModelVersion;
  isLatest: boolean;
  onPromote: (v: ModelVersion, stage: string) => void;
  onRollback: () => void;
  canRollback: boolean;
}
function VersionRow({ version: v, isLatest, onPromote, onRollback, canRollback }: VersionRowProps) {
  const cfg = STAGE_CFG[v.stage] || STAGE_CFG.none;
  const Icon = cfg.icon;

  const KEY_METRICS = ['accuracy', 'f1_score', 'roc_auc', 'r2_score', 'rmse'];
  const displayMetrics = Object.entries(v.metrics || {})
    .filter(([k, val]) => KEY_METRICS.includes(k) && typeof val === 'number')
    .slice(0, 4);

  return (
    <div className={`glass-card p-5 border-l-4 transition-all hover:shadow-lg
      ${v.stage === 'production' ? 'border-l-emerald-500' :
        v.stage === 'staging' ? 'border-l-blue-500' :
        v.stage === 'archived' ? 'border-l-slate-600' : 'border-l-transparent'}`}>

      <div className="flex items-start justify-between gap-4 flex-wrap">
        {/* Left: version info */}
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl ${cfg.bg}`}>
            <Icon size={16} className={cfg.textColor} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-white/90 font-mono text-sm">v{v.version}</span>
              {isLatest && <span className="text-[10px] bg-purple-500/10 text-purple-400 px-1.5 py-0.5 rounded">latest</span>}
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${cfg.badgeBg}`}>
                {cfg.label}
              </span>
            </div>
            <p className="text-xs text-white/35 mt-0.5">
              {v.description || 'No description'} ·{' '}
              {v.created_at ? new Date(v.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
            </p>
          </div>
        </div>

        {/* Right: promote actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Metric chips */}
          {displayMetrics.map(([k, val]) => (
            <span key={k} className="text-[11px] font-mono bg-white/[0.05] text-white/50 px-2 py-0.5 rounded-md hidden md:inline">
              {k.replace(/_/g,'_').replace('_score','')}: <span className="text-white/70">{(val as number).toFixed(3)}</span>
            </span>
          ))}

          {/* Action buttons */}
          {v.stage !== 'production' && v.stage !== 'archived' && (
            <button onClick={() => onPromote(v, 'production')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-xs font-medium transition-all border border-emerald-500/20">
              <CheckCircle size={12} /> → Production
            </button>
          )}
          {v.stage !== 'staging' && v.stage !== 'production' && v.stage !== 'archived' && (
            <button onClick={() => onPromote(v, 'staging')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 text-xs font-medium transition-all border border-blue-500/20">
              <Zap size={12} /> → Staging
            </button>
          )}
          {v.stage === 'staging' && (
            <button onClick={() => onPromote(v, 'production')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-xs font-medium transition-all border border-emerald-500/20">
              <CheckCircle size={12} /> → Production
            </button>
          )}
          {v.stage === 'production' && canRollback && (
            <button onClick={onRollback}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs font-medium transition-all border border-amber-500/20">
              <RotateCcw size={12} /> Rollback
            </button>
          )}
          {v.stage !== 'archived' && v.stage !== 'production' && (
            <button onClick={() => onPromote(v, 'archived')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.05] text-white/25 hover:text-white/50 text-xs transition-all">
              <Archive size={12} />
            </button>
          )}
          {v.stage === 'archived' && (
            <button onClick={() => onPromote(v, 'none')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] text-white/35 hover:bg-white/[0.08] text-xs font-medium transition-all">
              <RefreshCw size={12} /> Restore
            </button>
          )}

          {/* Experiment link */}
          {v.experiment_id && (
            <button onClick={() => window.open(`/experiments/${v.experiment_id}`, '_blank')}
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-white/25 hover:text-white/60 transition-all" title="View experiment">
              <FlaskConical size={13} />
            </button>
          )}
          {v.file_path && (
            <button onClick={() => { navigator.clipboard.writeText(v.file_path!); toast.success('Path copied!'); }}
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-white/25 hover:text-white/60 transition-all" title="Copy model path">
              <Copy size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Full metrics row */}
      {Object.keys(v.metrics || {}).length > 0 && (
        <div className="mt-4 pt-4 border-t border-white/[0.04] flex flex-wrap gap-2">
          {Object.entries(v.metrics)
            .filter(([, val]) => typeof val === 'number')
            .map(([k, val]) => (
              <span key={k} className="text-[11px] font-mono bg-white/[0.04] text-white/45 px-2 py-0.5 rounded-md">
                {k}: {(val as number).toFixed(4)}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}

// ── Register from Experiment modal ─────────────────────────────────────────
function RegisterFromExpModal({ modelId, onClose, onSuccess }: {
  modelId: string; onClose: () => void; onSuccess: () => void;
}) {
  const [experiments, setExperiments] = useState<any[]>([]);
  const [expId, setExpId] = useState('');
  const [version, setVersion] = useState('');
  const [desc, setDesc] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    experimentsAPI.getAll().then(r => {
      const done = r.data.filter((e: any) => e.status === 'completed');
      setExperiments(done);
    });
  }, []);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expId || !version) return toast.error('Select experiment and version tag');
    setLoading(true);
    try {
      await api.post(`/models/${modelId}/register-from-experiment`, {
        experiment_id: expId, version, description: desc,
      });
      toast.success(`Version ${version} registered from experiment!`);
      onSuccess();
    } catch (err: any) { toast.error(err.response?.data?.detail || 'Failed'); }
    finally { setLoading(false); }
  };

  return (
    <form onSubmit={handle} className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-white/40 mb-1.5">Select Completed Experiment</label>
        <select value={expId} onChange={e => setExpId(e.target.value)} className="glass-select w-full text-sm" required>
          <option value="">Choose experiment…</option>
          {experiments.map(ex => (
            <option key={ex.id} value={ex.id}>{ex.name}</option>
          ))}
        </select>
        {experiments.length === 0 && <p className="text-xs text-amber-400 mt-1">No completed experiments found.</p>}
      </div>
      <div>
        <label className="block text-xs font-medium text-white/40 mb-1.5">Version Tag *</label>
        <input value={version} onChange={e => setVersion(e.target.value)}
          placeholder="e.g. 1.0.0, v2, 2024-08-13" className="glass-input text-sm font-mono" required />
      </div>
      <div>
        <label className="block text-xs font-medium text-white/40 mb-1.5">Description</label>
        <textarea value={desc} onChange={e => setDesc(e.target.value)}
          placeholder="What changed in this version?" rows={2} className="glass-input text-sm resize-none" />
      </div>
      <p className="text-xs text-white/30 bg-white/[0.03] rounded-xl p-3">
        Metrics and model artifacts will be automatically imported from the selected experiment.
      </p>
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onClose} className="btn-ghost text-sm">Cancel</button>
        <button type="submit" disabled={loading} className="btn-gradient text-sm">
          {loading ? 'Registering…' : <><Package size={14} /> Register Version</>}
        </button>
      </div>
    </form>
  );
}

// ── Main ───────────────────────────────────────────────────────────────────
type Tab = 'versions' | 'activity';

export default function ModelDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [model, setModel]       = useState<MLModel | null>(null);
  const [versions, setVersions] = useState<ModelVersion[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [loading, setLoading]   = useState(true);
  const [tab, setTab]           = useState<Tab>('versions');

  // Modals
  const [showAddVersion, setShowAddVersion]     = useState(false);
  const [showFromExp, setShowFromExp]           = useState(false);
  const [showPromoteConfirm, setShowPromoteConfirm] = useState<{version: ModelVersion; stage: string} | null>(null);

  // Add version form
  const [newVersion, setNewVersion] = useState('');
  const [newDesc, setNewDesc]       = useState('');
  const [creating, setCreating]     = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [mRes, aRes] = await Promise.all([
        modelsAPI.getById(id),
        api.get<Activity[]>(`/models/${id}/activity`),
      ]);
      const m = mRes.data;
      setModel(m);
      setVersions((m as any).versions || []);
      setActivity(aRes.data);
    } catch { toast.error('Failed to load model'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [id]);

  const handleAddVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVersion.trim() || !id) return;
    setCreating(true);
    try {
      await modelsAPI.createVersion(id, { version: newVersion.trim(), description: newDesc.trim() });
      toast.success(`Version ${newVersion} added!`);
      setShowAddVersion(false);
      setNewVersion(''); setNewDesc('');
      load();
    } catch (err: any) { toast.error(err.response?.data?.detail || 'Failed'); }
    finally { setCreating(false); }
  };

  const handlePromote = async (version: ModelVersion, newStage: string) => {
    if (!id) return;
    // Confirm production promotions
    if (newStage === 'production') {
      setShowPromoteConfirm({ version, stage: newStage });
      return;
    }
    await doPromote(version, newStage);
  };

  const doPromote = async (version: ModelVersion, newStage: string) => {
    if (!id) return;
    try {
      await modelsAPI.updateVersionStage(id, version.id, newStage);
      toast.success(`v${version.version} → ${newStage}!`);
      setShowPromoteConfirm(null);
      load();
    } catch (err: any) { toast.error(err.response?.data?.detail || 'Transition not allowed'); }
  };

  const handleRollback = async () => {
    if (!id) return;
    try {
      const { data } = await api.post(`/models/${id}/rollback`);
      toast.success(data.message);
      load();
    } catch (err: any) { toast.error(err.response?.data?.detail || 'Rollback failed'); }
  };

  if (loading || !model) return (
    <div><Header title="Model" />
      <div className="flex items-center justify-center h-96">
        <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
      </div>
    </div>
  );

  const FRAMEWORK_COLORS: Record<string, string> = {
    sklearn: 'bg-orange-500/10 text-orange-300', pytorch: 'bg-red-500/10 text-red-300',
    tensorflow: 'bg-amber-500/10 text-amber-300', custom: 'bg-purple-500/10 text-purple-300',
    onnx: 'bg-blue-500/10 text-blue-300', xgboost: 'bg-green-500/10 text-green-300',
  };

  const prodVersion    = versions.find(v => v.stage === 'production');
  const stagingVersion = versions.find(v => v.stage === 'staging');
  const canRollback    = !!prodVersion && versions.filter(v => v.stage === 'archived').some(
    v => v.metrics && Object.keys(v.metrics).length > 0
  );

  const TABS: { key: Tab; label: string; icon: typeof Activity; count?: number }[] = [
    { key: 'versions', label: 'Versions', icon: GitBranch, count: versions.length },
    { key: 'activity', label: 'Activity Log', icon: Activity, count: activity.length },
  ];

  return (
    <div>
      <Header title={model.name} subtitle={`Model Registry · ${id?.slice(-8)}`} />
      <div className="p-8 animate-fade-in space-y-6">

        {/* Top bar */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <button onClick={() => navigate('/models')} className="btn-ghost text-sm">
              <ArrowLeft size={14} /> Registry
            </button>
            <div className="p-2.5 rounded-xl bg-white/[0.05]"><Box size={18} className="text-white/50" /></div>
            <div>
              <h1 className="text-sm font-semibold text-white/80">{model.name}</h1>
              <p className="text-xs text-white/30">{model.description || 'No description'}</p>
            </div>
            <span className={`text-xs px-2.5 py-1 rounded-lg font-medium ${FRAMEWORK_COLORS[model.framework] || FRAMEWORK_COLORS.custom}`}>
              {model.framework}
            </span>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowFromExp(true)} className="btn-ghost text-xs">
              <FlaskConical size={13} /> From Experiment
            </button>
            <button onClick={() => setShowAddVersion(true)} className="btn-gradient text-xs">
              <Plus size={13} /> Add Version
            </button>
          </div>
        </div>

        {/* Stage pipeline */}
        {versions.length > 0 && <StagePipeline versions={versions} />}

        {/* Quick status chips */}
        {(prodVersion || stagingVersion) && (
          <div className="flex flex-wrap gap-3">
            {prodVersion && (
              <div className="flex items-center gap-2.5 glass-card px-4 py-2.5 border border-emerald-500/20 bg-emerald-500/[0.04]">
                <CheckCircle size={14} className="text-emerald-400" />
                <div>
                  <p className="text-xs font-semibold text-emerald-300">Production</p>
                  <p className="text-[11px] text-emerald-400/70 font-mono">v{prodVersion.version}</p>
                </div>
                {canRollback && (
                  <button onClick={handleRollback}
                    className="ml-4 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs font-medium transition-all border border-amber-500/20">
                    <RotateCcw size={11} /> Rollback
                  </button>
                )}
              </div>
            )}
            {stagingVersion && (
              <div className="flex items-center gap-2.5 glass-card px-4 py-2.5 border border-blue-500/20 bg-blue-500/[0.04]">
                <Zap size={14} className="text-blue-400" />
                <div>
                  <p className="text-xs font-semibold text-blue-300">Staging</p>
                  <p className="text-[11px] text-blue-400/70 font-mono">v{stagingVersion.version}</p>
                </div>
                <button onClick={() => handlePromote(stagingVersion, 'production')}
                  className="ml-4 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-xs font-medium transition-all border border-emerald-500/20">
                  <ChevronRight size={11} /> Promote to Production
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-6 border-b border-white/[0.06]">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 pb-3 text-sm font-medium transition-colors
                ${tab === t.key ? 'tab-active' : 'tab-inactive'}`}>
              <t.icon size={13} />
              {t.label}
              {t.count !== undefined && t.count > 0 && (
                <span className="text-[10px] bg-white/[0.08] text-white/40 px-1.5 py-0.5 rounded-full">{t.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* ═══ VERSIONS ═══ */}
        {tab === 'versions' && (
          <div className="space-y-4">
            {versions.length === 0 ? (
              <div className="glass-card p-12 text-center">
                <Package size={32} className="text-white/15 mx-auto mb-3" />
                <p className="text-white/40 text-sm">No versions yet</p>
                <p className="text-white/20 text-xs mt-1">Add a version manually or import from an experiment</p>
                <div className="flex gap-3 justify-center mt-5">
                  <button onClick={() => setShowFromExp(true)} className="btn-ghost text-sm">
                    <FlaskConical size={13} /> From Experiment
                  </button>
                  <button onClick={() => setShowAddVersion(true)} className="btn-gradient text-sm">
                    <Plus size={13} /> Add Version
                  </button>
                </div>
              </div>
            ) : (
              versions.map((v, i) => (
                <VersionRow
                  key={v.id}
                  version={v}
                  isLatest={i === 0}
                  onPromote={handlePromote}
                  onRollback={handleRollback}
                  canRollback={canRollback}
                />
              ))
            )}
          </div>
        )}

        {/* ═══ ACTIVITY ═══ */}
        {tab === 'activity' && (
          <div className="space-y-2">
            {activity.length === 0 ? (
              <p className="text-center text-white/25 py-12 text-sm">No activity recorded yet.</p>
            ) : (
              activity.map((ev, i) => {
                const color = ACTION_COLORS[ev.action] || 'text-white/40';
                return (
                  <div key={ev.id || i} className="flex items-start gap-4 glass-card px-5 py-4">
                    <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${
                      ev.action.includes('production') ? 'bg-emerald-400' :
                      ev.action.includes('staging') ? 'bg-blue-400' :
                      ev.action.includes('rollback') ? 'bg-amber-400' :
                      ev.action.includes('arch') ? 'bg-slate-500' : 'bg-purple-400'
                    }`} />
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs font-semibold ${color} mb-0.5`}>{ev.action.replace(/_/g, ' ')}</p>
                      <p className="text-sm text-white/60">{ev.message}</p>
                      <p className="text-xs text-white/25 mt-1">{ev.user} · {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : '—'}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

      </div>

      {/* Add Version modal */}
      <Modal isOpen={showAddVersion} onClose={() => setShowAddVersion(false)} title="Add Model Version">
        <form onSubmit={handleAddVersion} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-white/40 mb-1.5">Version Tag *</label>
            <input value={newVersion} onChange={e => setNewVersion(e.target.value)}
              placeholder="e.g. 1.0.0  or  v2" className="glass-input text-sm font-mono" required />
          </div>
          <div>
            <label className="block text-xs font-medium text-white/40 mb-1.5">Description</label>
            <textarea value={newDesc} onChange={e => setNewDesc(e.target.value)}
              placeholder="What changed in this version?" rows={3} className="glass-input text-sm resize-none" />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setShowAddVersion(false)} className="btn-ghost text-sm">Cancel</button>
            <button type="submit" disabled={creating} className="btn-gradient text-sm">
              {creating ? 'Adding…' : <><Plus size={14} /> Add Version</>}
            </button>
          </div>
        </form>
      </Modal>

      {/* From Experiment modal */}
      <Modal isOpen={showFromExp} onClose={() => setShowFromExp(false)} title="Register Version from Experiment">
        {id && (
          <RegisterFromExpModal
            modelId={id}
            onClose={() => setShowFromExp(false)}
            onSuccess={() => { setShowFromExp(false); load(); }}
          />
        )}
      </Modal>

      {/* Promote to Production confirm */}
      <Modal
        isOpen={!!showPromoteConfirm}
        onClose={() => setShowPromoteConfirm(null)}
        title="Promote to Production"
        maxWidth="max-w-md"
      >
        {showPromoteConfirm && (
          <div className="space-y-4">
            <div className="glass-card p-4 border border-amber-500/20 bg-amber-500/[0.04]">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle size={14} className="text-amber-400" />
                <span className="text-xs font-semibold text-amber-300">Production Promotion</span>
              </div>
              <p className="text-sm text-white/60 leading-relaxed">
                You are promoting <span className="font-bold text-white/80 font-mono">v{showPromoteConfirm.version.version}</span> to production.
                {versions.find(v => v.stage === 'production') && (
                  <> The current production version <span className="font-bold text-white/80 font-mono">
                    v{versions.find(v => v.stage === 'production')!.version}
                  </span> will be <strong className="text-amber-300">automatically archived</strong>.</>
                )}
              </p>
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => setShowPromoteConfirm(null)} className="btn-ghost text-sm">Cancel</button>
              <button
                onClick={() => doPromote(showPromoteConfirm.version, showPromoteConfirm.stage)}
                className="btn-gradient text-sm bg-emerald-600 hover:bg-emerald-500">
                <CheckCircle size={14} /> Confirm Promotion
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
