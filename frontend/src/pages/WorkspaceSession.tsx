import { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Check, ChevronRight, Play, FlaskConical, Layers, TrendingUp,
  GitFork, RefreshCw, CheckCircle, XCircle, Terminal,
  BarChart2, Save, ArrowLeft, Settings,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { workspaceAPI } from '../services/workspaceApi';
import type { TasksConfig, AlgorithmSchema, WorkspaceSession, ParamSchema } from '../services/workspaceApi';
import { projectsAPI } from '../services/api';
import type { Project } from '../types';
import toast from 'react-hot-toast';

// ── Constants ──────────────────────────────────────────────────────────────
const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

const TASK_META: Record<string, { icon: typeof Layers; color: string; bg: string }> = {
  classification: { icon: Layers,     color: 'text-blue-400',   bg: 'bg-blue-500/10' },
  regression:     { icon: TrendingUp, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  clustering:     { icon: GitFork,    color: 'text-purple-400', bg: 'bg-purple-500/10' },
};

const COMPLEXITY_BADGE: Record<string, string> = {
  low:    'bg-emerald-500/10 text-emerald-400',
  medium: 'bg-amber-500/10 text-amber-400',
  high:   'bg-red-500/10 text-red-400',
};

// ── Step Indicator ─────────────────────────────────────────────────────────
const STEPS = ['Task', 'Algorithm', 'Configure', 'Train', 'Results'];

function StepIndicator({ current, done }: { current: number; done: Set<number> }) {
  return (
    <div className="flex items-center gap-0">
      {STEPS.map((label, i) => {
        const step = i + 1;
        const isActive = current === step;
        const isDone = done.has(step);
        return (
          <div key={step} className="flex items-center">
            <div className="flex flex-col items-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300
                ${isDone ? 'bg-emerald-500 text-white' : isActive ? 'bg-blue-500 text-white' : 'bg-white/[0.06] text-white/30'}`}>
                {isDone ? <Check size={14} /> : step}
              </div>
              <span className={`text-[10px] mt-1 font-medium transition-colors ${isActive ? 'text-blue-400' : isDone ? 'text-emerald-400' : 'text-white/25'}`}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`w-12 h-px mb-4 mx-1 transition-all duration-500 ${isDone ? 'bg-emerald-500/40' : 'bg-white/[0.06]'}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Param input ────────────────────────────────────────────────────────────
function ParamInput({ schema, value, onChange }: {
  schema: ParamSchema;
  value: any;
  onChange: (v: any) => void;
}) {
  if (schema.type === 'select') {
    return (
      <select value={value} onChange={e => onChange(e.target.value)}
        className="glass-select w-full text-sm">
        {schema.options?.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (schema.type === 'bool') {
    return (
      <div className="flex gap-2">
        {['true', 'false'].map(v => (
          <button key={v} onClick={() => onChange(v === 'true')}
            className={`flex-1 py-2 rounded-xl text-xs font-medium transition-all border
              ${String(value) === v ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' : 'bg-white/[0.03] text-white/40 border-white/10'}`}>
            {v}
          </button>
        ))}
      </div>
    );
  }
  return (
    <input
      type="number"
      value={value}
      min={schema.min}
      max={schema.max}
      step={schema.step ?? (schema.type === 'float' ? 0.001 : 1)}
      onChange={e => onChange(schema.type === 'float' ? parseFloat(e.target.value) : parseInt(e.target.value))}
      className="glass-input text-sm font-mono w-full"
    />
  );
}

// ── Live log viewer ────────────────────────────────────────────────────────
function LogViewer({ logs }: { logs: WorkspaceSession['logs'] }) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [logs.length]);

  const levelStyle: Record<string, string> = {
    info:    'text-white/65',
    warning: 'text-amber-300',
    error:   'text-red-400',
  };

  return (
    <div className="h-72 overflow-y-auto bg-black/25 rounded-xl p-4 font-mono text-xs space-y-1">
      {logs.length === 0
        ? <p className="text-white/20 italic">Waiting for logs…</p>
        : logs.map((log, i) => (
          <div key={i} className={`flex gap-3 leading-relaxed ${levelStyle[log.level] || levelStyle.info}`}>
            <span className="text-white/20 flex-shrink-0">
              {new Date(log.timestamp).toLocaleTimeString()}
            </span>
            <span className="break-all">{log.message}</span>
          </div>
        ))
      }
      <div ref={endRef} />
    </div>
  );
}

// ── Metric chart ───────────────────────────────────────────────────────────
function MetricChart({ history }: { history: Record<string, Array<{ step?: number; value: number }>> }) {
  const metricKeys = Object.keys(history);
  if (metricKeys.length === 0) return null;

  // Build time-series data
  const stepMap = new Map<number, Record<string, number>>();
  metricKeys.forEach(key => {
    history[key].forEach(pt => {
      const s = pt.step ?? 0;
      if (!stepMap.has(s)) stepMap.set(s, { step: s });
      stepMap.get(s)![key] = pt.value;
    });
  });
  const data = Array.from(stepMap.values()).sort((a, b) => a.step - b.step);

  // Only show step-varying metrics in chart (skip constants)
  const chartKeys = metricKeys.filter(k => {
    const vals = history[k].map(p => p.value);
    return vals.length > 1 && new Set(vals).size > 1;
  });

  if (data.length < 2 || chartKeys.length === 0) return null;

  return (
    <div className="mt-4">
      <p className="text-xs text-white/30 mb-2">Training curves</p>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
          <XAxis dataKey="step" stroke="rgba(255,255,255,0.2)" tick={{ fontSize: 10 }} />
          <YAxis stroke="rgba(255,255,255,0.2)" tick={{ fontSize: 10 }} />
          <Tooltip
            contentStyle={{ background: '#0d1117', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', fontSize: 11 }}
            labelStyle={{ color: 'rgba(255,255,255,0.4)' }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {chartKeys.map((k, i) => (
            <Line key={k} type="monotone" dataKey={k}
              stroke={CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={2} dot={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Progress arc ───────────────────────────────────────────────────────────
function ProgressArc({ value, status }: { value: number; status: string }) {
  const r = 38, circ = 2 * Math.PI * r;
  const color = status === 'completed' ? '#10b981' : status === 'failed' ? '#ef4444' : '#3b82f6';
  return (
    <svg width={100} height={100} viewBox="0 0 100 100" className="-rotate-90">
      <circle cx={50} cy={50} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={8} />
      <circle cx={50} cy={50} r={r} fill="none" stroke={color} strokeWidth={8}
        strokeLinecap="round"
        strokeDasharray={`${circ * (value / 100)} ${circ}`}
        style={{ transition: 'stroke-dasharray 0.6s ease, stroke 0.3s ease' }} />
    </svg>
  );
}

// ── Main Workspace ─────────────────────────────────────────────────────────
export default function WorkspaceSession() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const initialTask = (params.get('task') || 'classification') as keyof TasksConfig;

  // ── State ──
  const [step, setStep] = useState(1);
  const [done, setDone] = useState<Set<number>>(new Set());

  // Step 1 — task
  const [selectedTask, setSelectedTask] = useState<keyof TasksConfig>(initialTask);

  // Step 2 — algorithm
  const [tasksConfig, setTasksConfig] = useState<TasksConfig | null>(null);
  const [selectedFramework, setSelectedFramework] = useState('sklearn');
  const [selectedAlgo, setSelectedAlgo] = useState<AlgorithmSchema | null>(null);

  // Step 3 — config
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState('');
  const [sessionName, setSessionName] = useState('');
  const [dataset, setDataset] = useState('iris');
  const [testSize, setTestSize] = useState(0.2);
  const [hyperparams, setHyperparams] = useState<Record<string, any>>({});

  // Step 4 — training
  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [experimentId, setExperimentId] = useState('');
  const [launching, setLaunching] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Step 5 — results
  const [saved, setSaved] = useState(false);

  // ── Load config ──
  useEffect(() => {
    workspaceAPI.getTasks().then(({ data }) => {
      setTasksConfig(data);
      // Auto-select first framework and algo for initial task
      const fw = Object.keys(data[initialTask]?.frameworks || {})[0] || 'sklearn';
      setSelectedFramework(fw);
      const algos = data[initialTask]?.frameworks[fw]?.algorithms || [];
      if (algos.length > 0) setSelectedAlgo(algos[0]);
    }).catch(() => toast.error('Failed to load task config'));

    projectsAPI.getAll().then(({ data }) => {
      setProjects(data);
      if (data.length > 0) setProjectId(data[0].id);
    });
  }, []);

  // Auto-set dataset based on task
  useEffect(() => {
    if (!tasksConfig) return;
    const defaultDs = tasksConfig[selectedTask]?.datasets?.[0] || 'iris';
    setDataset(defaultDs);
  }, [selectedTask, tasksConfig]);

  // Sync hyperparams when algorithm changes
  useEffect(() => {
    if (!selectedAlgo) return;
    const defaults: Record<string, any> = {};
    selectedAlgo.params.forEach(p => { defaults[p.key] = p.default; });
    setHyperparams(defaults);
  }, [selectedAlgo]);

  // Auto-generate session name
  useEffect(() => {
    if (selectedAlgo && selectedTask) {
      setSessionName(`${selectedAlgo.label} on ${dataset}`);
    }
  }, [selectedAlgo, dataset, selectedTask]);

  // ── Polling ──
  const pollSession = useCallback(async (sid: string) => {
    try {
      const { data } = await workspaceAPI.getSession(sid);
      setSession(data);
      if (['completed', 'failed', 'cancelled'].includes(data.status)) {
        if (pollRef.current) clearInterval(pollRef.current);
        if (data.status === 'completed') {
          markDone(4);
          setStep(5);
        } else if (data.status === 'failed') {
          toast.error('Training failed — check logs for details');
        }
      }
    } catch { /* silent */ }
  }, []);

  const markDone = (s: number) => setDone(prev => new Set(prev).add(s));

  // ── Navigation helpers ──
  const goStep = (s: number) => {
    markDone(step);
    setStep(s);
  };

  const handleFrameworkChange = (fw: string) => {
    setSelectedFramework(fw);
    const algos = tasksConfig?.[selectedTask]?.frameworks[fw]?.algorithms || [];
    setSelectedAlgo(algos[0] || null);
  };

  const handleTaskChange = (task: keyof TasksConfig) => {
    setSelectedTask(task);
    if (!tasksConfig) return;
    const fw = Object.keys(tasksConfig[task]?.frameworks || {})[0] || 'sklearn';
    setSelectedFramework(fw);
    const algos = tasksConfig[task]?.frameworks[fw]?.algorithms || [];
    setSelectedAlgo(algos[0] || null);
  };

  const handleLaunch = async () => {
    if (!projectId) return toast.error('Select a project');
    if (!selectedAlgo) return toast.error('No algorithm selected');
    setLaunching(true);
    try {
      const { data } = await workspaceAPI.createSession({
        name: sessionName || `${selectedAlgo.label} on ${dataset}`,
        project_id: projectId,
        task: selectedTask,
        framework: selectedFramework,
        algorithm: selectedAlgo.id,
        dataset_name: dataset,
        test_size: testSize,
        hyperparameters: hyperparams,
      });
      setSessionId(data.job_id);
      setExperimentId(data.experiment_id);
      markDone(3);
      setStep(4);
      toast.success('Training job submitted!');

      // Start polling
      pollRef.current = setInterval(() => pollSession(data.job_id), 2500);
      pollSession(data.job_id);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to launch training');
    } finally { setLaunching(false); }
  };

  useEffect(() => {
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, []);

  // ── Derived ──
  const taskMeta = TASK_META[selectedTask];
  const TaskIcon = taskMeta?.icon || Layers;
  const currentTask = tasksConfig?.[selectedTask];
  const availableFrameworks = Object.keys(currentTask?.frameworks || {});
  const availableAlgos = currentTask?.frameworks[selectedFramework]?.algorithms || [];
  const availableDatasets = currentTask?.datasets || [];

  const isActive = session && ['queued', 'running'].includes(session.status);

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen">
      {/* Sticky top header with steps */}
      <div className="sticky top-0 z-30 bg-[#0a0e27]/90 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="px-8 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate('/workspace')} className="text-white/30 hover:text-white/60 transition-colors">
              <ArrowLeft size={18} />
            </button>
            <div className={`p-2 rounded-xl ${taskMeta?.bg}`}>
              <TaskIcon size={18} className={taskMeta?.color} />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-white/80">
                {currentTask?.label || 'Workspace'} Workspace
              </h1>
              <p className="text-xs text-white/30">{selectedAlgo?.label || 'Configure your ML pipeline'}</p>
            </div>
          </div>
          <StepIndicator current={step} done={done} />
        </div>
      </div>

      {/* Content */}
      <div className="max-w-4xl mx-auto px-8 py-8 space-y-6 animate-fade-in">

        {/* ═══════════════ STEP 1: Task ═══════════════ */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-white mb-1">Choose ML Task</h2>
              <p className="text-sm text-white/40">What type of problem are you solving?</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['classification', 'regression', 'clustering'] as const).map(task => {
                const meta = TASK_META[task];
                const Icon = meta.icon;
                const isSelected = selectedTask === task;
                return (
                  <button key={task} onClick={() => handleTaskChange(task)}
                    className={`glass-card p-5 text-left transition-all duration-200 border-2
                      ${isSelected
                        ? 'border-blue-500/40 bg-blue-500/5 shadow-lg shadow-blue-500/10'
                        : 'border-transparent hover:border-white/10'}`}>
                    <div className={`p-2.5 rounded-xl ${meta.bg} w-fit mb-3`}>
                      <Icon size={20} className={meta.color} />
                    </div>
                    <p className="font-semibold text-white/80 mb-1 capitalize">{task}</p>
                    <p className="text-xs text-white/40 leading-relaxed">
                      {tasksConfig?.[task]?.description?.slice(0, 80)}…
                    </p>
                    {isSelected && (
                      <div className="mt-3 flex items-center gap-1.5 text-xs text-blue-400">
                        <Check size={12} /> Selected
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button onClick={() => goStep(2)} className="btn-gradient">
                Continue <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* ═══════════════ STEP 2: Algorithm ═══════════════ */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-white mb-1">Select Algorithm</h2>
              <p className="text-sm text-white/40">Choose the model that best fits your data and task.</p>
            </div>

            {/* Framework tabs */}
            {availableFrameworks.length > 1 && (
              <div className="flex gap-2 flex-wrap">
                {availableFrameworks.map(fw => (
                  <button key={fw} onClick={() => handleFrameworkChange(fw)}
                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-all border
                      ${selectedFramework === fw
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                        : 'bg-white/[0.03] text-white/40 border-white/10 hover:bg-white/[0.06]'}`}>
                    {fw}
                  </button>
                ))}
              </div>
            )}

            {/* Algorithm cards */}
            <div className="space-y-3">
              {availableAlgos.map(algo => {
                const isSelected = selectedAlgo?.id === algo.id;
                return (
                  <button key={algo.id} onClick={() => setSelectedAlgo(algo)}
                    className={`w-full glass-card p-5 text-left flex items-start gap-4 transition-all duration-200 border-2
                      ${isSelected
                        ? 'border-blue-500/40 bg-blue-500/5'
                        : 'border-transparent hover:border-white/10'}`}>
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5
                      ${isSelected ? 'border-blue-500 bg-blue-500' : 'border-white/20'}`}>
                      {isSelected && <div className="w-2 h-2 rounded-full bg-white" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold text-white/80 text-sm">{algo.label}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${COMPLEXITY_BADGE[algo.complexity]}`}>
                          {algo.complexity} complexity
                        </span>
                        <span className="text-[10px] text-white/25">{algo.params.length} params</span>
                      </div>
                      <p className="text-xs text-white/40 leading-relaxed">{algo.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-between">
              <button onClick={() => setStep(1)} className="btn-ghost text-sm"><ArrowLeft size={14} /> Back</button>
              <button onClick={() => goStep(3)} disabled={!selectedAlgo} className="btn-gradient">
                Configure <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* ═══════════════ STEP 3: Configure ═══════════════ */}
        {step === 3 && selectedAlgo && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-white mb-1">Configure Training</h2>
              <p className="text-sm text-white/40">Set your dataset, project, and hyperparameters.</p>
            </div>

            {/* Summary bar */}
            <div className="flex items-center gap-3 flex-wrap">
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium ${taskMeta?.bg} ${taskMeta?.color}`}>
                <TaskIcon size={12} /> {selectedTask}
              </span>
              <ChevronRight size={12} className="text-white/20" />
              <span className="text-xs px-3 py-1.5 rounded-xl bg-white/[0.05] text-white/50">{selectedFramework}</span>
              <ChevronRight size={12} className="text-white/20" />
              <span className="text-xs px-3 py-1.5 rounded-xl bg-white/[0.05] text-white/60 font-medium">{selectedAlgo.label}</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Left — project & dataset */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Session Name</label>
                  <input value={sessionName} onChange={e => setSessionName(e.target.value)}
                    placeholder="e.g. Baseline RF on Iris" className="glass-input text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Project *</label>
                  {projects.length === 0 ? (
                    <p className="text-xs text-amber-400">No projects found — create one first.</p>
                  ) : (
                    <select value={projectId} onChange={e => setProjectId(e.target.value)} className="glass-select w-full text-sm">
                      {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">Dataset</label>
                  <select value={dataset} onChange={e => setDataset(e.target.value)} className="glass-select w-full text-sm">
                    {availableDatasets.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/40 mb-1.5">
                    Test Split — <span className="text-white/60">{Math.round(testSize * 100)}% for testing</span>
                  </label>
                  <input type="range" min="0.1" max="0.4" step="0.05" value={testSize}
                    onChange={e => setTestSize(parseFloat(e.target.value))}
                    className="w-full accent-blue-500" />
                  <div className="flex justify-between text-[10px] text-white/25 mt-1">
                    <span>10%</span><span>40%</span>
                  </div>
                </div>
              </div>

              {/* Right — hyperparameters */}
              <div className="glass-card p-5 border border-white/[0.06]">
                <div className="flex items-center gap-2 mb-4">
                  <Settings size={14} className="text-white/30" />
                  <span className="text-xs font-semibold text-white/40 uppercase tracking-wider">Hyperparameters</span>
                </div>
                {selectedAlgo.params.length === 0 ? (
                  <p className="text-sm text-white/25 italic">No configurable hyperparameters for this algorithm.</p>
                ) : (
                  <div className="space-y-4">
                    {selectedAlgo.params.map(schema => (
                      <div key={schema.key}>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                          {schema.label}
                          {schema.min !== undefined && (
                            <span className="ml-2 text-white/25 font-normal">[{schema.min} – {schema.max}]</span>
                          )}
                        </label>
                        <ParamInput
                          schema={schema}
                          value={hyperparams[schema.key] ?? schema.default}
                          onChange={v => setHyperparams(p => ({ ...p, [schema.key]: v }))}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-between">
              <button onClick={() => setStep(2)} className="btn-ghost text-sm"><ArrowLeft size={14} /> Back</button>
              <button onClick={handleLaunch} disabled={launching || !projectId} className="btn-gradient">
                {launching
                  ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Launching…</>
                  : <><Play size={15} /> Launch Training</>}
              </button>
            </div>
          </div>
        )}

        {/* ═══════════════ STEP 4: Training ═══════════════ */}
        {step === 4 && (
          <div className="space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-xl font-bold text-white mb-1">Training in Progress</h2>
                <p className="text-sm text-white/40">Monitor live progress, logs and metrics</p>
              </div>
              {session?.status === 'failed' && (
                <button onClick={() => setStep(3)} className="btn-ghost text-sm text-red-400 border-red-500/20">
                  <ArrowLeft size={14} /> Reconfigure
                </button>
              )}
            </div>

            {/* Progress hero */}
            <div className="glass-card p-6 flex items-center gap-8">
              <div className="relative flex-shrink-0">
                <ProgressArc value={session?.progress ?? 0} status={session?.status ?? 'queued'} />
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold text-white font-mono">
                    {Math.round(session?.progress ?? 0)}%
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2">
                  {session?.status === 'queued' && <><RefreshCw size={14} className="text-slate-400 animate-spin" /><span className="text-sm text-white/50">Waiting in queue…</span></>}
                  {session?.status === 'running' && <><RefreshCw size={14} className="text-blue-400 animate-spin" /><span className="text-sm text-blue-300">Training…</span></>}
                  {session?.status === 'completed' && <><CheckCircle size={14} className="text-emerald-400" /><span className="text-sm text-emerald-300">Completed!</span></>}
                  {session?.status === 'failed' && <><XCircle size={14} className="text-red-400" /><span className="text-sm text-red-300">Failed</span></>}
                </div>

                {session?.total_epochs && session.total_epochs > 0 && (
                  <p className="text-xs text-white/30 mb-2">
                    Epoch {session.current_epoch} / {session.total_epochs}
                  </p>
                )}

                <div className="h-2 bg-white/[0.05] rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${session?.progress ?? 0}%`,
                      background: session?.status === 'completed'
                        ? 'linear-gradient(to right, #10b981, #059669)'
                        : session?.status === 'failed'
                        ? 'linear-gradient(to right, #ef4444, #dc2626)'
                        : 'linear-gradient(to right, #3b82f6, #8b5cf6)',
                    }} />
                </div>

                {/* Live metric chips */}
                {session?.metrics && Object.keys(session.metrics).length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {Object.entries(session.metrics).slice(0, 5).map(([k, v]) => (
                      typeof v === 'number' && (
                        <span key={k} className="text-xs font-mono bg-white/[0.05] text-white/60 px-2 py-0.5 rounded-md">
                          {k}: <span className="text-white/80">{v.toFixed(4)}</span>
                        </span>
                      )
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Logs + Chart two-column */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="glass-card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Terminal size={13} className="text-white/30" />
                  <span className="text-xs font-semibold text-white/40 uppercase tracking-wider">
                    Training Logs ({session?.logs?.length ?? 0})
                  </span>
                </div>
                <LogViewer logs={session?.logs ?? []} />
              </div>

              <div className="glass-card p-5">
                <div className="flex items-center gap-2 mb-1">
                  <BarChart2 size={13} className="text-white/30" />
                  <span className="text-xs font-semibold text-white/40 uppercase tracking-wider">Live Metrics</span>
                </div>
                {Object.keys(session?.metric_history ?? {}).length === 0 ? (
                  <div className="h-72 flex items-center justify-center text-sm text-white/20">
                    {isActive ? 'Metrics will appear shortly…' : 'No step-level metrics recorded'}
                  </div>
                ) : (
                  <MetricChart history={session?.metric_history ?? {}} />
                )}
              </div>
            </div>

            {session?.status === 'failed' && session.error_message && (
              <div className="glass-card p-5 border border-red-500/20 bg-red-500/5">
                <p className="text-xs font-semibold text-red-400 mb-2">Error Details</p>
                <pre className="text-xs text-red-300/80 whitespace-pre-wrap font-mono">{session.error_message}</pre>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════ STEP 5: Results ═══════════════ */}
        {step === 5 && session && (
          <div className="space-y-6">
            {/* Celebration header */}
            <div className="glass-card p-6 border border-emerald-500/20 bg-emerald-500/5 text-center">
              <CheckCircle size={40} className="text-emerald-400 mx-auto mb-3" />
              <h2 className="text-xl font-bold text-white mb-1">Training Complete!</h2>
              <p className="text-sm text-white/40">
                {selectedAlgo?.label} trained in {session.duration?.toFixed(1) ?? '—'}s · Experiment saved automatically
              </p>
              {saved && (
                <span className="inline-flex items-center gap-1.5 mt-3 text-xs text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-lg">
                  <Check size={12} /> Experiment record saved
                </span>
              )}
            </div>

            {/* Metric result cards */}
            <div>
              <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-3">Final Metrics</h3>
              {Object.keys(session.metrics).length === 0 ? (
                <p className="text-sm text-white/30">No metrics recorded.</p>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {Object.entries(session.metrics)
                    .filter(([, v]) => typeof v === 'number')
                    .map(([k, v], i) => (
                      <div key={k} className="glass-card p-4 text-center">
                        <p className="text-[11px] text-white/30 mb-1 truncate">{k.replace(/_/g, ' ')}</p>
                        <p className="text-2xl font-bold font-mono"
                          style={{ color: CHART_COLORS[i % CHART_COLORS.length] }}>
                          {(v as number).toFixed(4)}
                        </p>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Charts */}
            {Object.keys(session.metric_history).length > 0 && (
              <div className="glass-card p-5">
                <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-3">Training Curves</h3>
                <MetricChart history={session.metric_history} />
              </div>
            )}

            {/* Config recap */}
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-4">Session Summary</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                {[
                  ['Task', selectedTask],
                  ['Framework', selectedFramework],
                  ['Algorithm', selectedAlgo?.label ?? '—'],
                  ['Dataset', dataset],
                  ['Test Split', `${Math.round(testSize * 100)}%`],
                  ['Duration', `${session.duration?.toFixed(1) ?? '—'}s`],
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col">
                    <span className="text-xs text-white/30">{k}</span>
                    <span className="font-medium text-white/70 mt-0.5 capitalize">{v}</span>
                  </div>
                ))}
              </div>
              {Object.keys(hyperparams).length > 0 && (
                <div className="mt-4 pt-4 border-t border-white/[0.06]">
                  <p className="text-xs text-white/30 mb-2">Hyperparameters</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(hyperparams).map(([k, v]) => (
                      <span key={k} className="text-xs bg-white/[0.04] text-white/50 px-2 py-1 rounded-md font-mono">
                        {k}: {String(v)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-3 justify-between">
              <div className="flex gap-3">
                <button
                  onClick={() => { setSaved(true); toast.success('Experiment saved!'); }}
                  disabled={saved}
                  className={`btn-ghost text-sm ${saved ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  <Save size={14} /> {saved ? 'Saved' : 'Save Experiment'}
                </button>
                <button onClick={() => navigate(`/experiments/${experimentId}`)} className="btn-ghost text-sm">
                  <FlaskConical size={14} /> View Experiment
                </button>
                <button onClick={() => navigate('/compare')} className="btn-ghost text-sm">
                  Compare Results
                </button>
              </div>
              <button
                onClick={() => {
                  setStep(1);
                  setDone(new Set());
                  setSession(null);
                  setSessionId('');
                  setExperimentId('');
                  setSaved(false);
                }}
                className="btn-gradient text-sm"
              >
                <Play size={14} /> New Session
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
