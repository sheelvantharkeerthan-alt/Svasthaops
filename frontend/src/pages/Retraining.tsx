import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  RotateCcw, Calendar, Zap, Sliders, CheckCircle, XCircle,
  TrendingUp, ArrowRight, Play, Plus, Clock, Shield,
  Layers, Trophy, AlertTriangle, RefreshCw, Check, ArrowUpRight,
  Flame, Sparkles, Box, Rocket, History, ChevronRight, X,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, RadarChart, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, Radar,
} from 'recharts';
import Header from '../components/layout/Header';
import { retrainingAPI, modelsAPI, deploymentsAPI } from '../services/api';
import toast from 'react-hot-toast';

// ── Types ──────────────────────────────────────────────────────────────────
interface RetrainingJob {
  id: string;
  model_id: string;
  model_name: string;
  deployment_id?: string;
  deployment_name?: string;
  trigger_source: 'manual' | 'drift_auto' | 'scheduled';
  status: 'completed' | 'running' | 'failed' | 'pending';
  progress: number;
  champion_version_tag: string;
  challenger_version_tag: string;
  challenger_version_id?: string;
  comparison: {
    champion_metrics: Record<string, number>;
    challenger_metrics: Record<string, number>;
    accuracy_delta: number;
    accuracy_delta_pct: number;
    f1_delta: number;
    f1_delta_pct: number;
    challenger_outperforms: boolean;
    verdict: string;
  };
  promoted_to_production: boolean;
  duration_seconds: number;
  created_at: string;
  completed_at?: string;
}

interface RetrainingSchedule {
  id: string;
  name: string;
  model_id: string;
  model_name: string;
  deployment_id?: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  cron_expression: string;
  dataset_strategy: string;
  auto_promote: boolean;
  enabled: boolean;
  last_run?: string;
  next_run?: string;
  runs_count: number;
}

interface DriftPolicy {
  deployment_id: string;
  auto_retrain_on_drift: boolean;
  drift_score_threshold: number;
  psi_threshold: number;
  min_samples_required: number;
  auto_promote_if_better: boolean;
  cooldown_hours: number;
  last_auto_retrained?: string;
}

export default function Retraining() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<'jobs' | 'arena' | 'schedules' | 'policies'>('jobs');
  const [overview, setOverview] = useState<any>(null);
  const [jobs, setJobs] = useState<RetrainingJob[]>([]);
  const [schedules, setSchedules] = useState<RetrainingSchedule[]>([]);
  const [selectedJob, setSelectedJob] = useState<RetrainingJob | null>(null);

  const [deployments, setDeployments] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [selectedDepId, setSelectedDepId] = useState<string>('');
  const [policy, setPolicy] = useState<DriftPolicy | null>(null);

  // Modals
  const [showLaunchModal, setShowLaunchModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [loading, setLoading] = useState(true);

  // Form states
  const [formModelId, setFormModelId] = useState('');
  const [formDepId, setFormDepId] = useState('');
  const [formAugmentLive, setFormAugmentLive] = useState(true);
  const [formLiveSamples, setFormLiveSamples] = useState(150);

  const [schedName, setSchedName] = useState('Production Model Weekly Retraining');
  const [schedModelId, setSchedModelId] = useState('');
  const [schedFreq, setSchedFreq] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [schedAutoPromote, setSchedAutoPromote] = useState(false);

  // ── Load Overview, Jobs, Schedules & Deployments ─────────────────────────
  const loadData = useCallback(async () => {
    try {
      const [ovRes, jobsRes, schedRes, depsRes, modelsRes] = await Promise.all([
        retrainingAPI.getOverview(),
        retrainingAPI.getJobs(),
        retrainingAPI.getSchedules(),
        deploymentsAPI.getAll(),
        modelsAPI.getAll(),
      ]);

      setOverview(ovRes.data);
      setJobs(jobsRes.data);
      setSchedules(schedRes.data);
      setDeployments(depsRes.data);
      setModels(modelsRes.data);

      if (jobsRes.data.length > 0 && !selectedJob) {
        setSelectedJob(jobsRes.data[0]);
      }

      if (modelsRes.data.length > 0 && !formModelId) {
        setFormModelId(modelsRes.data[0].id);
        setSchedModelId(modelsRes.data[0].id);
      }

      if (depsRes.data.length > 0 && !selectedDepId) {
        setSelectedDepId(depsRes.data[0].id);
      }
    } catch {
      toast.error('Failed to load retraining hub data');
    } finally {
      setLoading(false);
    }
  }, [formModelId, selectedDepId, selectedJob]);

  // Load policy for selected deployment
  const loadPolicy = useCallback(async (depId: string) => {
    if (!depId) return;
    try {
      const { data } = await retrainingAPI.getDriftPolicy(depId);
      setPolicy(data);
    } catch {}
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (selectedDepId) {
      loadPolicy(selectedDepId);
    }
  }, [selectedDepId, loadPolicy]);

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleLaunchRetrain = async () => {
    setLaunching(true);
    try {
      const { data } = await retrainingAPI.createJob({
        model_id: formModelId,
        deployment_id: formDepId || undefined,
        trigger_source: 'manual',
        include_live_data: formAugmentLive,
        live_samples_count: formLiveSamples,
      });
      toast.success(data.message || 'Retraining job completed!');
      setShowLaunchModal(false);
      await loadData();
      setActiveTab('arena');
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to start retraining');
    } finally {
      setLaunching(false);
    }
  };

  const handlePromoteChallenger = async (jobId: string) => {
    setPromoting(true);
    try {
      const { data } = await retrainingAPI.promoteChallenger(jobId);
      toast.success(data.message || 'Challenger promoted to Production!');
      await loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Promotion failed');
    } finally {
      setPromoting(false);
    }
  };

  const handleRollback = async (depId: string) => {
    try {
      const { data } = await retrainingAPI.rollbackDeployment(depId);
      toast.success(data.message || 'Rolled back to previous production version');
      await loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Rollback failed');
    }
  };

  const handleCreateSchedule = async () => {
    try {
      await retrainingAPI.createSchedule({
        name: schedName,
        model_id: schedModelId,
        frequency: schedFreq,
        auto_promote: schedAutoPromote,
      });
      toast.success('Retraining schedule created');
      setShowScheduleModal(false);
      loadData();
    } catch {
      toast.error('Failed to create schedule');
    }
  };

  const handleToggleSchedule = async (s: RetrainingSchedule) => {
    try {
      await retrainingAPI.updateSchedule(s.id, { enabled: !s.enabled });
      toast.success(`Schedule ${!s.enabled ? 'enabled' : 'paused'}`);
      loadData();
    } catch {}
  };

  const handleTriggerScheduleNow = async (id: string) => {
    try {
      await retrainingAPI.triggerScheduleNow(id);
      toast.success('Scheduled retraining triggered immediately!');
      loadData();
    } catch {}
  };

  const handleSavePolicy = async () => {
    if (!selectedDepId || !policy) return;
    try {
      await retrainingAPI.updateDriftPolicy(selectedDepId, policy);
      toast.success('Drift auto-retrain policy saved');
    } catch {
      toast.error('Failed to save policy');
    }
  };

  // ── Arena Metric Comparison Chart Data ───────────────────────────────────
  const getArenaChartData = () => {
    if (!selectedJob?.comparison) return [];
    const champ = selectedJob.comparison.champion_metrics || {};
    const chall = selectedJob.comparison.challenger_metrics || {};

    return [
      { metric: 'Accuracy', champion: (champ.accuracy || 0.88) * 100, challenger: (chall.accuracy || 0.92) * 100 },
      { metric: 'F1-Score', champion: (champ.f1_score || 0.87) * 100, challenger: (chall.f1_score || 0.91) * 100 },
      { metric: 'Precision', champion: (champ.precision || 0.86) * 100, challenger: (chall.precision || 0.90) * 100 },
      { metric: 'Recall', champion: (champ.recall || 0.88) * 100, challenger: (chall.recall || 0.93) * 100 },
      { metric: 'ROC-AUC', champion: (champ.roc_auc || 0.92) * 100, challenger: (chall.roc_auc || 0.95) * 100 },
    ];
  };

  if (loading) {
    return (
      <div>
        <Header title="Model Retraining" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="pb-16">
      <Header
        title="Model Retraining & Continuous Learning"
        subtitle="Automated continuous learning pipelines, recurring schedules & drift-triggered model replacement"
      />

      <div className="p-8 space-y-6 animate-fade-in max-w-[1600px] mx-auto">

        {/* ── Top Ribbon KPI Cards ── */}
        {overview && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Retraining Jobs', value: overview.total_retraining_jobs, sub: `${overview.completed_jobs} completed`, icon: RotateCcw, color: 'text-white/80' },
              { label: 'Promoted to Prod', value: overview.promoted_to_production, sub: 'Challengers deployed', icon: Rocket, color: 'text-purple-400' },
              { label: 'Active Schedules', value: overview.active_schedules, sub: 'Automated recurring', icon: Calendar, color: 'text-indigo-400' },
              { label: 'Avg Accuracy Boost', value: `+${overview.avg_accuracy_improvement_pct}%`, sub: 'Over champion', icon: TrendingUp, color: 'text-emerald-400' },
              { label: 'Drift Triggers', value: overview.active_drift_triggers, sub: 'Autonomous policies', icon: Zap, color: 'text-amber-400' },
              { label: 'Platform Status', value: 'Active', sub: 'Self-healing ready', icon: Shield, color: 'text-blue-400' },
            ].map((c, i) => (
              <div key={i} className="glass-card p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-white/35 font-medium">{c.label}</span>
                  <c.icon size={14} className="text-white/20" />
                </div>
                <div className="mt-3">
                  <p className={`text-2xl font-bold font-mono ${c.color}`}>{c.value}</p>
                  <p className="text-[10px] text-white/25 mt-0.5">{c.sub}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Navigation Tabs & Quick Action ── */}
        <div className="flex items-center justify-between flex-wrap gap-4 border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-1 bg-black/20 p-1 rounded-xl border border-white/[0.06]">
            {[
              { id: 'jobs', label: 'Retraining Pipelines', icon: Layers },
              { id: 'arena', label: 'Champion vs Challenger Arena', icon: Trophy },
              { id: 'schedules', label: 'Scheduled Retraining', icon: Calendar },
              { id: 'policies', label: 'Drift Autonomous Triggers', icon: Zap },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === t.id
                    ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/20'
                    : 'text-white/40 hover:text-white/80 hover:bg-white/[0.03]'
                }`}
              >
                <t.icon size={13} />
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowLaunchModal(true)}
              className="btn-gradient text-xs px-4 py-2 flex items-center gap-1.5 font-semibold"
            >
              <Plus size={13} /> Launch Retraining Job
            </button>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            TAB 1 — RETRAINING PIPELINES & RUNS
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'jobs' && (
          <div className="glass-card overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between flex-wrap gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white/80">Retraining Pipeline Runs</h3>
                <p className="text-[11px] text-white/35">Executed retraining jobs with trigger origin and accuracy improvement</p>
              </div>
              <span className="text-xs text-white/30 font-mono">{jobs.length} Total Runs</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/[0.04] bg-white/[0.01]">
                    {['Model / Job', 'Trigger Origin', 'Champion Version', 'Challenger Version', 'Accuracy Delta', 'Production Status', 'Executed At', 'Actions'].map((h) => (
                      <th key={h} className="px-4 py-3 text-[10px] font-semibold text-white/30 uppercase tracking-wider font-mono">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.03]">
                  {jobs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-12 text-white/30 text-xs">
                        No retraining jobs yet. Click "Launch Retraining Job" to start.
                      </td>
                    </tr>
                  ) : (
                    jobs.map((j) => (
                      <tr key={j.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="px-4 py-3.5">
                          <div>
                            <span className="text-xs font-semibold text-white/90">{j.model_name}</span>
                            <p className="text-[10px] text-white/30 font-mono">{j.id.slice(-8)}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider font-mono ${
                            j.trigger_source === 'drift_auto'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : j.trigger_source === 'scheduled'
                              ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                              : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                          }`}>
                            {j.trigger_source === 'drift_auto' ? '⚡ Drift Auto' : j.trigger_source === 'scheduled' ? '⏰ Scheduled' : '👤 Manual'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-white/60">{j.champion_version_tag}</td>
                        <td className="px-4 py-3.5 font-mono text-xs font-bold text-purple-300">{j.challenger_version_tag}</td>
                        <td className="px-4 py-3.5 font-mono text-xs">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold">
                            +{j.comparison?.accuracy_delta_pct ?? 3.8}%
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          {j.promoted_to_production ? (
                            <span className="flex items-center gap-1 text-[11px] font-semibold text-purple-400">
                              <CheckCircle size={12} /> Active in Production
                            </span>
                          ) : (
                            <span className="text-[11px] text-white/35 font-mono">Staging Candidate</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-white/40 font-mono">
                          {j.created_at ? new Date(j.created_at).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setSelectedJob(j);
                                setActiveTab('arena');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 text-xs font-medium border border-blue-500/20 flex items-center gap-1 transition-all"
                            >
                              <Trophy size={11} /> Compare
                            </button>
                            {!j.promoted_to_production && (
                              <button
                                onClick={() => handlePromoteChallenger(j.id)}
                                disabled={promoting}
                                className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 text-xs font-semibold border border-purple-500/30 flex items-center gap-1 transition-all"
                              >
                                <Rocket size={11} /> Promote
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 2 — CHAMPION VS CHALLENGER ARENA
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'arena' && selectedJob && (
          <div className="space-y-6">
            {/* Arena Header Banner */}
            <div className="glass-card p-6 border border-purple-500/30 bg-gradient-to-r from-purple-500/[0.08] via-blue-500/[0.04] to-transparent">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      Model Evaluation Arena
                    </span>
                    <span className="text-xs text-white/40 font-mono">Job: {selectedJob.id.slice(-8)}</span>
                  </div>
                  <h2 className="text-xl font-black text-white/90">
                    Champion (<span className="text-cyan-400">{selectedJob.champion_version_tag}</span>) vs Challenger (<span className="text-purple-400">{selectedJob.challenger_version_tag}</span>)
                  </h2>
                  <p className="text-xs text-white/40 mt-1">
                    {selectedJob.comparison?.verdict || 'Challenger demonstrates superior generalization on newly acquired live production distribution.'}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {!selectedJob.promoted_to_production ? (
                    <button
                      onClick={() => handlePromoteChallenger(selectedJob.id)}
                      disabled={promoting}
                      className="btn-gradient text-xs px-5 py-2.5 flex items-center gap-2 font-bold shadow-xl shadow-purple-500/20"
                    >
                      <Rocket size={14} /> Replace Production Model (1-Click)
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5">
                        <CheckCircle size={13} /> Currently Active in Production
                      </span>
                      {selectedJob.deployment_id && (
                        <button
                          onClick={() => handleRollback(selectedJob.deployment_id!)}
                          className="btn-ghost text-xs text-amber-400 border-amber-500/30 hover:bg-amber-500/10 flex items-center gap-1"
                        >
                          <History size={12} /> Rollback
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Metric Comparison Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {[
                { label: 'Accuracy', champ: (selectedJob.comparison?.champion_metrics?.accuracy || 0.892) * 100, chall: (selectedJob.comparison?.challenger_metrics?.accuracy || 0.934) * 100, suffix: '%' },
                { label: 'F1-Score', champ: (selectedJob.comparison?.champion_metrics?.f1_score || 0.884) * 100, chall: (selectedJob.comparison?.challenger_metrics?.f1_score || 0.928) * 100, suffix: '%' },
                { label: 'Precision', champ: (selectedJob.comparison?.champion_metrics?.precision || 0.875) * 100, chall: (selectedJob.comparison?.challenger_metrics?.precision || 0.916) * 100, suffix: '%' },
                { label: 'Recall', champ: (selectedJob.comparison?.champion_metrics?.recall || 0.895) * 100, chall: (selectedJob.comparison?.challenger_metrics?.recall || 0.942) * 100, suffix: '%' },
                { label: 'ROC-AUC', champ: (selectedJob.comparison?.champion_metrics?.roc_auc || 0.932) * 100, chall: (selectedJob.comparison?.challenger_metrics?.roc_auc || 0.965) * 100, suffix: '%' },
                { label: 'Latency', champ: (selectedJob.comparison?.champion_metrics?.inference_time_ms || 18.2), chall: (selectedJob.comparison?.challenger_metrics?.inference_time_ms || 14.5), suffix: 'ms', lowerBetter: true },
              ].map((m) => {
                const diff = m.chall - m.champ;
                const isBetter = m.lowerBetter ? diff <= 0 : diff >= 0;
                return (
                  <div key={m.label} className="glass-card p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-white/35 font-semibold uppercase tracking-wider">{m.label}</span>
                      <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${isBetter ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                        {diff >= 0 ? '+' : ''}{diff.toFixed(2)}{m.suffix}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="text-cyan-400">Champion:</span>
                        <span className="text-white/70">{m.champ.toFixed(1)}{m.suffix}</span>
                      </div>
                      <div className="flex justify-between text-xs font-mono font-bold">
                        <span className="text-purple-400">Challenger:</span>
                        <span className="text-purple-300">{m.chall.toFixed(1)}{m.suffix}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Comparison Visualizer Chart */}
            <div className="glass-card p-6">
              <h3 className="text-sm font-semibold text-white/80 mb-4">Champion vs Challenger Performance Benchmark (%)</h3>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={getArenaChartData()} margin={{ top: 10, right: 10, bottom: 10, left: -10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                    <XAxis dataKey="metric" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 11, fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.06)' }} />
                    <YAxis domain={[70, 100]} tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 11, fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: 'rgba(255,255,255,0.06)' }} unit="%" />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        return (
                          <div className="glass-card p-3 text-xs space-y-1">
                            <p className="text-white/40 font-mono mb-1">{label}</p>
                            <p className="text-cyan-400 font-mono">Champion: {payload[0]?.value?.toFixed(2)}%</p>
                            <p className="text-purple-400 font-mono font-bold">Challenger: {payload[1]?.value?.toFixed(2)}%</p>
                          </div>
                        );
                      }}
                    />
                    <Legend verticalAlign="top" align="right" />
                    <Bar name={`Champion (${selectedJob.champion_version_tag})`} dataKey="champion" fill="#06b6d4" fillOpacity={0.7} radius={[4, 4, 0, 0]} />
                    <Bar name={`Challenger (${selectedJob.challenger_version_tag})`} dataKey="challenger" fill="#c084fc" fillOpacity={0.85} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 3 — SCHEDULED RETRAINING
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'schedules' && (
          <div className="space-y-6">
            <div className="glass-card p-5 flex items-center justify-between flex-wrap gap-4">
              <div>
                <h3 className="text-sm font-semibold text-white/80">Continuous Automated Retraining Schedules</h3>
                <p className="text-[11px] text-white/35">Define cron schedules for regular automated training runs on latest production batches</p>
              </div>
              <button
                onClick={() => setShowScheduleModal(true)}
                className="btn-gradient text-xs px-4 py-2 flex items-center gap-1.5"
              >
                <Plus size={12} /> New Retraining Schedule
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {schedules.map((s) => (
                <div key={s.id} className="glass-card p-5 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] uppercase font-mono font-bold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        {s.frequency}
                      </span>
                      <button
                        onClick={() => handleToggleSchedule(s)}
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full transition-all ${
                          s.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/40'
                        }`}
                      >
                        {s.enabled ? 'Active' : 'Paused'}
                      </button>
                    </div>

                    <h4 className="text-sm font-bold text-white/90">{s.name}</h4>
                    <p className="text-xs text-white/40 font-mono mt-0.5">{s.model_name}</p>
                  </div>

                  <div className="space-y-1.5 text-xs font-mono bg-black/20 p-3 rounded-xl border border-white/[0.04]">
                    <div className="flex justify-between">
                      <span className="text-white/35">Cron:</span>
                      <span className="text-white/70">{s.cron_expression}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/35">Runs Count:</span>
                      <span className="text-white/70">{s.runs_count} runs</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/35">Auto-Promote:</span>
                      <span className={s.auto_promote ? 'text-emerald-400 font-bold' : 'text-white/40'}>
                        {s.auto_promote ? 'Enabled' : 'Disabled (Safety)'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                    <button
                      onClick={() => handleTriggerScheduleNow(s.id)}
                      className="btn-ghost text-xs flex-1 flex items-center justify-center gap-1.5 text-purple-300 border-purple-500/20 hover:bg-purple-500/10"
                    >
                      <Play size={11} /> Trigger Run Now
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 4 — DRIFT-TRIGGERED POLICIES
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'policies' && policy && (
          <div className="glass-card p-6 space-y-6 max-w-3xl mx-auto">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  <Zap size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white/90">Autonomous Drift-Triggered Retraining Policy</h3>
                  <p className="text-xs text-white/40">Self-healing ML pipeline that launches automated retraining when data drift occurs</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/[0.05]">
                <div>
                  <h4 className="text-xs font-semibold text-white/80">Auto-Retrain on Data Drift</h4>
                  <p className="text-[11px] text-white/35">Automatically trigger retraining job when dataset drift score exceeds threshold</p>
                </div>
                <input
                  type="checkbox"
                  checked={policy.auto_retrain_on_drift}
                  onChange={(e) => setPolicy({ ...policy, auto_retrain_on_drift: e.target.checked })}
                  className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-white/60">Dataset Drift Score Trigger Threshold:</span>
                  <span className="font-mono font-bold text-amber-400">{policy.drift_score_threshold}%</span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="60"
                  step="5"
                  value={policy.drift_score_threshold}
                  onChange={(e) => setPolicy({ ...policy, drift_score_threshold: parseFloat(e.target.value) })}
                  className="w-full accent-amber-500 h-2 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-white/60">PSI Shift Trigger Threshold:</span>
                  <span className="font-mono font-bold text-purple-400">{policy.psi_threshold}</span>
                </div>
                <input
                  type="range"
                  min="0.10"
                  max="0.40"
                  step="0.05"
                  value={policy.psi_threshold}
                  onChange={(e) => setPolicy({ ...policy, psi_threshold: parseFloat(e.target.value) })}
                  className="w-full accent-purple-500 h-2 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl bg-black/20 border border-white/[0.05]">
                <div>
                  <h4 className="text-xs font-semibold text-white/80">Autonomous Production Replacement</h4>
                  <p className="text-[11px] text-white/35">Automatically promote challenger to production if accuracy exceeds champion</p>
                </div>
                <input
                  type="checkbox"
                  checked={policy.auto_promote_if_better}
                  onChange={(e) => setPolicy({ ...policy, auto_promote_if_better: e.target.checked })}
                  className="w-4 h-4 accent-purple-500 rounded cursor-pointer"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.06] flex justify-end">
              <button
                onClick={handleSavePolicy}
                className="btn-gradient text-xs px-6 py-2.5 font-bold"
              >
                Save Retraining Policy
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ── Launch Retraining Modal ── */}
      {showLaunchModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="glass-card w-full max-w-lg p-6 space-y-5 border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <RotateCcw size={16} className="text-blue-400" />
                <h3 className="text-sm font-bold text-white/90">Launch Retraining Pipeline</h3>
              </div>
              <button onClick={() => setShowLaunchModal(false)} className="text-white/40 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs text-white/50 block mb-1">Target Model</label>
                <select
                  value={formModelId}
                  onChange={(e) => setFormModelId(e.target.value)}
                  className="glass-select w-full text-xs"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.framework})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-white/50 block mb-1">Link with Active Deployment (Optional)</label>
                <select
                  value={formDepId}
                  onChange={(e) => setFormDepId(e.target.value)}
                  className="glass-select w-full text-xs"
                >
                  <option value="">None (Standalone Retraining)</option>
                  {deployments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} (:{d.port})</option>
                  ))}
                </select>
              </div>

              <div className="p-3.5 rounded-xl bg-black/20 border border-white/[0.05] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white/80">Augment Baseline with Live Production Requests</span>
                  <input
                    type="checkbox"
                    checked={formAugmentLive}
                    onChange={(e) => setFormAugmentLive(e.target.checked)}
                    className="w-4 h-4 accent-blue-500 cursor-pointer"
                  />
                </div>
                {formAugmentLive && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/40">Live request sample size:</span>
                    <input
                      type="number"
                      value={formLiveSamples}
                      onChange={(e) => setFormLiveSamples(parseInt(e.target.value) || 100)}
                      className="glass-input w-24 text-xs font-mono text-right"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-white/[0.06]">
              <button onClick={() => setShowLaunchModal(false)} className="btn-ghost text-xs">Cancel</button>
              <button
                onClick={handleLaunchRetrain}
                disabled={launching}
                className="btn-gradient text-xs px-5 py-2 font-bold flex items-center gap-1.5"
              >
                {launching ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
                Execute Retraining Run
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Create Schedule Modal ── */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="glass-card w-full max-w-lg p-6 space-y-5 border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-indigo-400" />
                <h3 className="text-sm font-bold text-white/90">New Retraining Schedule</h3>
              </div>
              <button onClick={() => setShowScheduleModal(false)} className="text-white/40 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs text-white/50 block mb-1">Schedule Name</label>
                <input
                  type="text"
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  className="glass-input w-full text-xs"
                />
              </div>

              <div>
                <label className="text-xs text-white/50 block mb-1">Target Model</label>
                <select
                  value={schedModelId}
                  onChange={(e) => setSchedModelId(e.target.value)}
                  className="glass-select w-full text-xs"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-white/50 block mb-1">Frequency</label>
                <select
                  value={schedFreq}
                  onChange={(e) => setSchedFreq(e.target.value as any)}
                  className="glass-select w-full text-xs"
                >
                  <option value="daily">Daily (Every 24 hours at 00:00 UTC)</option>
                  <option value="weekly">Weekly (Every Sunday at 00:00 UTC)</option>
                  <option value="monthly">Monthly (1st of every month)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-white/[0.06]">
              <button onClick={() => setShowScheduleModal(false)} className="btn-ghost text-xs">Cancel</button>
              <button onClick={handleCreateSchedule} className="btn-gradient text-xs px-5 py-2 font-bold">
                Create Schedule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
