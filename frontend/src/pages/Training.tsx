import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, StopCircle, Clock, CheckCircle, XCircle, AlertCircle, ChevronRight, RefreshCw } from 'lucide-react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import EmptyState from '../components/common/EmptyState';
import { trainingAPI, projectsAPI, experimentsAPI } from '../services/api';
import type { TrainingJob, FrameworkInfo, DatasetInfo, Project, Experiment } from '../types';
import toast from 'react-hot-toast';

// ── Status helpers ─────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { icon: typeof Play; color: string; bg: string; label: string }> = {
  queued:    { icon: Clock,         color: 'text-slate-300',  bg: 'bg-slate-500/10',  label: 'Queued' },
  running:   { icon: RefreshCw,     color: 'text-blue-300',   bg: 'bg-blue-500/10',   label: 'Running' },
  completed: { icon: CheckCircle,   color: 'text-emerald-300',bg: 'bg-emerald-500/10',label: 'Completed' },
  failed:    { icon: XCircle,       color: 'text-red-300',    bg: 'bg-red-500/10',    label: 'Failed' },
  cancelled: { icon: AlertCircle,   color: 'text-amber-300',  bg: 'bg-amber-500/10',  label: 'Cancelled' },
};

const FRAMEWORK_COLORS: Record<string, string> = {
  sklearn: 'bg-orange-500/10 text-orange-300',
  pytorch: 'bg-red-500/10 text-red-300',
  tensorflow: 'bg-amber-500/10 text-amber-300',
};

// ── TrainLaunchModal ───────────────────────────────────────────────────────
function TrainLaunchModal({
  isOpen, onClose, projects, experiments, frameworks, datasets, onSubmit,
}: {
  isOpen: boolean; onClose: () => void;
  projects: Project[]; experiments: Experiment[];
  frameworks: FrameworkInfo; datasets: DatasetInfo[];
  onSubmit: (job: TrainingJob) => void;
}) {
  const [step, setStep] = useState(1); // 1=config, 2=hyperparams
  const [projectId, setProjectId] = useState('');
  const [experimentId, setExperimentId] = useState('');
  const [framework, setFramework] = useState('sklearn');
  const [algorithm, setAlgorithm] = useState('');
  const [dataset, setDataset] = useState('iris');
  const [testSize, setTestSize] = useState('0.2');
  const [description, setDescription] = useState('');
  const [hyperparams, setHyperparams] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const filteredExperiments = experiments.filter(e => !projectId || e.project_id === projectId);
  const algos = frameworks[framework]?.algorithms || [];
  const defaultParams = (frameworks[framework]?.default_hyperparameters || {})[algorithm] || {};

  // Reset algorithm when framework changes
  useEffect(() => {
    const first = frameworks[framework]?.algorithms?.[0] || '';
    setAlgorithm(first);
  }, [framework, frameworks]);

  // Reset hyperparams when algorithm changes
  useEffect(() => {
    const defaults = (frameworks[framework]?.default_hyperparameters || {})[algorithm] || {};
    const stringified: Record<string, string> = {};
    Object.entries(defaults).forEach(([k, v]) => { stringified[k] = String(v); });
    setHyperparams(stringified);
  }, [algorithm, framework, frameworks]);

  const handleSubmit = async () => {
    if (!experimentId) return toast.error('Select an experiment');
    if (!algorithm) return toast.error('Select an algorithm');
    setSubmitting(true);
    try {
      const parsed: Record<string, any> = {};
      Object.entries(hyperparams).forEach(([k, v]) => {
        const n = Number(v);
        parsed[k] = isNaN(n) ? v : n;
      });
      const { data } = await trainingAPI.submitJob({
        experiment_id: experimentId,
        project_id: projectId,
        framework, algorithm,
        hyperparameters: parsed,
        dataset: { name: dataset, test_size: parseFloat(testSize) || 0.2, random_state: 42 },
        description,
      });
      toast.success('Training job queued!');
      onSubmit(data);
      onClose();
      setStep(1);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to submit job');
    } finally { setSubmitting(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Launch Training Job" maxWidth="max-w-2xl">
      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-6">
        {[1, 2].map(s => (
          <div key={s} className="flex items-center gap-2">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all
              ${step >= s ? 'bg-blue-500 text-white' : 'bg-white/5 text-white/30'}`}>{s}</div>
            {s < 2 && <div className={`h-px w-10 transition-all ${step > s ? 'bg-blue-500' : 'bg-white/10'}`} />}
          </div>
        ))}
        <span className="ml-2 text-sm text-white/40">{step === 1 ? 'Configuration' : 'Hyperparameters'}</span>
      </div>

      {step === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Project</label>
              <select value={projectId} onChange={e => setProjectId(e.target.value)} className="glass-select w-full text-sm">
                <option value="">All Projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Experiment *</label>
              <select value={experimentId} onChange={e => setExperimentId(e.target.value)} className="glass-select w-full text-sm" required>
                <option value="">Select experiment</option>
                {filteredExperiments.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Framework</label>
              <div className="flex gap-2">
                {['sklearn', 'pytorch', 'tensorflow'].map(f => (
                  <button key={f} onClick={() => setFramework(f)}
                    className={`flex-1 py-2 rounded-xl text-xs font-medium transition-all border
                      ${framework === f ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' : 'bg-white/[0.03] text-white/40 border-white/10 hover:bg-white/[0.06]'}`}>
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Algorithm</label>
              <select value={algorithm} onChange={e => setAlgorithm(e.target.value)} className="glass-select w-full text-sm">
                {algos.map(a => <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Dataset</label>
              <select value={dataset} onChange={e => setDataset(e.target.value)} className="glass-select w-full text-sm">
                {datasets.map(d => <option key={d.name} value={d.name}>{d.name} ({d.task})</option>)}
              </select>
              {datasets.find(d => d.name === dataset) && (
                <p className="mt-1 text-[11px] text-white/30">{datasets.find(d => d.name === dataset)?.description}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-white/40 mb-1.5">Test Split</label>
              <input type="number" min="0.05" max="0.5" step="0.05" value={testSize}
                onChange={e => setTestSize(e.target.value)} className="glass-input text-sm" />
              <p className="mt-1 text-[11px] text-white/30">{Math.round(parseFloat(testSize) * 100)}% for testing</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-white/40 mb-1.5">Description (optional)</label>
            <input value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g. Baseline with default params" className="glass-input text-sm" />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={onClose} className="btn-ghost text-sm">Cancel</button>
            <button onClick={() => setStep(2)} disabled={!experimentId || !algorithm}
              className="btn-gradient text-sm">
              Next: Hyperparameters <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="glass-card p-4 bg-blue-500/5 border-blue-500/10">
            <p className="text-xs text-white/50">
              <span className="text-blue-300 font-medium">{framework}</span> · <span className="text-white/70">{algorithm.replace(/_/g, ' ')}</span> · <span className="text-white/50">{dataset} dataset</span>
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-white/40 mb-3">Hyperparameters</p>
            <div className="grid grid-cols-2 gap-3">
              {Object.entries(hyperparams).map(([key, val]) => (
                <div key={key}>
                  <label className="block text-xs text-white/30 mb-1">{key}</label>
                  <input value={val} onChange={e => setHyperparams(p => ({ ...p, [key]: e.target.value }))}
                    className="glass-input text-sm font-mono" />
                </div>
              ))}
              {Object.keys(hyperparams).length === 0 && (
                <p className="col-span-2 text-sm text-white/30">No configurable hyperparameters for this algorithm.</p>
              )}
            </div>
          </div>

          <div className="flex justify-between gap-3 pt-2">
            <button onClick={() => setStep(1)} className="btn-ghost text-sm">← Back</button>
            <button onClick={handleSubmit} disabled={submitting} className="btn-gradient text-sm">
              {submitting ? (
                <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Submitting...</span>
              ) : <><Play size={14} /> Launch Training</>}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ── JobCard ────────────────────────────────────────────────────────────────
function JobCard({ job, onClick }: { job: TrainingJob; onClick: () => void }) {
  const cfg = STATUS_CONFIG[job.status] || STATUS_CONFIG.queued;
  const Icon = cfg.icon;
  return (
    <div onClick={onClick} className="glass-card p-5 cursor-pointer group animate-fade-in">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${cfg.color} ${cfg.bg}`}>
            <Icon size={12} className={job.status === 'running' ? 'animate-spin' : ''} />
            {cfg.label}
          </span>
          <span className={`text-xs px-2 py-0.5 rounded-md font-medium ${FRAMEWORK_COLORS[job.framework] || 'bg-purple-500/10 text-purple-300'}`}>{job.framework}</span>
        </div>
        <span className="text-xs text-white/20">{job.created_at ? new Date(job.created_at).toLocaleDateString() : '—'}</span>
      </div>

      <p className="font-medium text-white/80 text-sm mb-1">{job.algorithm.replace(/_/g, ' ')}</p>
      <p className="text-xs text-white/30 mb-4 truncate">{job.dataset?.name} · {job.description || 'No description'}</p>

      {/* Progress bar */}
      {['queued', 'running'].includes(job.status) && (
        <div className="mb-3">
          <div className="flex justify-between text-xs text-white/30 mb-1">
            <span>{job.status === 'running' && job.total_epochs ? `Epoch ${job.current_epoch}/${job.total_epochs}` : 'Waiting...'}</span>
            <span>{Math.round(job.progress)}%</span>
          </div>
          <div className="h-1.5 bg-white/[0.05] rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full transition-all duration-500"
              style={{ width: `${job.progress}%` }} />
          </div>
        </div>
      )}

      {/* Final metrics */}
      {job.status === 'completed' && Object.keys(job.metrics).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(job.metrics).slice(0, 4).map(([k, v]) => (
            <span key={k} className="text-xs bg-emerald-500/5 text-emerald-300/70 px-2 py-0.5 rounded-md font-mono">
              {k}: {typeof v === 'number' ? v.toFixed(4) : v}
            </span>
          ))}
        </div>
      )}

      {job.status === 'failed' && job.error_message && (
        <p className="text-xs text-red-400/70 truncate">⚠ {job.error_message}</p>
      )}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function Training() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [frameworks, setFrameworks] = useState<FrameworkInfo>({});
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [showLaunch, setShowLaunch] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [polling, setPolling] = useState(false);

  const loadJobs = useCallback(async () => {
    try {
      const { data } = await trainingAPI.listJobs(filterProject || undefined, filterStatus || undefined);
      setJobs(data);
    } catch { /* silent */ }
  }, [filterProject, filterStatus]);

  const loadInitial = async () => {
    try {
      const [jobsRes, projRes, expRes, fwRes, dsRes] = await Promise.all([
        trainingAPI.listJobs(),
        projectsAPI.getAll(),
        experimentsAPI.getAll(),
        trainingAPI.getFrameworks(),
        trainingAPI.getDatasets(),
      ]);
      setJobs(jobsRes.data);
      setProjects(projRes.data);
      setExperiments(expRes.data);
      setFrameworks(fwRes.data);
      setDatasets(dsRes.data);
    } catch { toast.error('Failed to load training data'); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadInitial(); }, []);
  useEffect(() => { if (!loading) loadJobs(); }, [filterStatus, filterProject]);

  // Auto-poll when jobs are running/queued
  useEffect(() => {
    const hasActive = jobs.some(j => ['queued', 'running'].includes(j.status));
    if (hasActive) {
      const interval = setInterval(loadJobs, 3000);
      setPolling(true);
      return () => { clearInterval(interval); setPolling(false); };
    } else {
      setPolling(false);
    }
  }, [jobs, loadJobs]);

  const formatDuration = (s?: number) => {
    if (!s) return '—';
    if (s < 60) return `${s.toFixed(0)}s`;
    return `${(s / 60).toFixed(1)}m`;
  };

  const stats = {
    total: jobs.length,
    running: jobs.filter(j => j.status === 'running').length,
    completed: jobs.filter(j => j.status === 'completed').length,
    failed: jobs.filter(j => j.status === 'failed').length,
  };

  if (loading) {
    return (
      <div>
        <Header title="Training" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header title="Training Jobs" subtitle="Submit and monitor ML training jobs" />
      <div className="p-8 animate-fade-in space-y-6">

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-4">
          {[
            { label: 'Total Jobs', value: stats.total, color: 'text-white/60' },
            { label: 'Running', value: stats.running, color: 'text-blue-400' },
            { label: 'Completed', value: stats.completed, color: 'text-emerald-400' },
            { label: 'Failed', value: stats.failed, color: 'text-red-400' },
          ].map(s => (
            <div key={s.label} className="glass-card p-4 text-center">
              <p className={`text-2xl font-bold font-mono ${s.color}`}>{s.value}</p>
              <p className="text-xs text-white/30 mt-1">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <select value={filterProject} onChange={e => setFilterProject(e.target.value)} className="glass-select text-sm">
              <option value="">All Projects</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="glass-select text-sm">
              <option value="">All Statuses</option>
              {Object.keys(STATUS_CONFIG).map(s => <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>)}
            </select>
            {polling && (
              <span className="flex items-center gap-1.5 text-xs text-blue-400">
                <RefreshCw size={11} className="animate-spin" /> Live
              </span>
            )}
          </div>
          <button onClick={() => setShowLaunch(true)} className="btn-gradient text-sm">
            <Play size={15} /> Launch Training
          </button>
        </div>

        {/* Jobs grid */}
        {jobs.length === 0 ? (
          <EmptyState
            icon={Play}
            title="No training jobs yet"
            description="Launch your first training job to start training ML models"
            action={<button onClick={() => setShowLaunch(true)} className="btn-gradient text-sm"><Play size={15} /> Launch Training</button>}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {jobs.map(job => (
              <JobCard key={job.id} job={job} onClick={() => navigate(`/training/${job.id}`)} />
            ))}
          </div>
        )}
      </div>

      <TrainLaunchModal
        isOpen={showLaunch}
        onClose={() => setShowLaunch(false)}
        projects={projects}
        experiments={experiments}
        frameworks={frameworks}
        datasets={datasets}
        onSubmit={(job) => { setJobs(prev => [job, ...prev]); navigate(`/training/${job.id}`); }}
      />
    </div>
  );
}
