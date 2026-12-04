import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, Download, Copy, CheckCircle, XCircle, Clock, RefreshCw,
  AlertCircle, BarChart2, Terminal, Settings, FileCode, MessageSquare,
  Package, Play, GitCompareArrows, Cpu, Hash, Target, GitBranch,
  Layers, Check, ExternalLink, Search, Code, ShieldCheck, Box,
  ChevronRight, Trash2, Activity, HardDrive, Sliders, Eye, EyeOff,
  Maximize2, Grid, LayoutList, FileSpreadsheet, Image as ImageIcon,
  FileText, Sparkles, X, ChevronDown, CheckSquare, WrapText, ArrowDown,
  ArrowUp, ListFilter, Radio, FileDown, Lightbulb, Pin, MessageCircle,
  HelpCircle, TrendingUp, TrendingDown, Bell, AlertTriangle, Flame, ShieldAlert
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, AreaChart, Area, ReferenceLine,
} from 'recharts';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import StatusBadge from '../components/common/StatusBadge';
import { SdkQuickstartModal } from '../components/SdkQuickstartModal';
import { experimentsAPI } from '../services/api';
import toast from 'react-hot-toast';
import api from '../services/api';

// ── Types ──────────────────────────────────────────────────────────────────
interface Snapshot {
  experiment: any;
  params: Record<string, any>;
  hyperparameters?: Record<string, any>;
  final_metrics: Record<string, any>;
  environment_snapshot?: {
    compute_tier?: string;
    python_version?: string;
    packages?: Array<{ name: string; version: string }>;
    cuda_driver?: string;
  };
  code_version?: string;
  training_config: any;
  artifact: any;
  reproducibility_command: any;
}

interface Note {
  text: string;
  author: string;
  created_at: string;
  type?: 'note' | 'hypothesis';
}

interface ChartAnnotation {
  metric_name: string;
  step: number;
  text: string;
  author?: string;
  created_at?: string;
}

interface LogComment {
  line_number: number;
  text: string;
  line_excerpt?: string;
  author?: string;
  created_at?: string;
}

interface HypothesisData {
  reasoning?: string;
  expected_metrics?: Record<string, any>;
  expected_outcome?: string;
  author?: string;
  updated_at?: string;
}

interface AlertRule {
  id: string;
  metric_name: string;
  condition: string;
  threshold: number;
  severity: string;
  action?: string;
  created_at?: string;
}

interface AlertIncident {
  id: string;
  rule_id?: string;
  metric_name: string;
  condition: string;
  threshold: number;
  actual_value: any;
  step: number;
  severity: string;
  message: string;
  triggered_at?: string;
}

interface Artifact {
  name: string;
  path: string;
  size_bytes?: number | null;
  size_formatted?: string;
  type?: string;
  last_modified?: string | null;
  created_at?: string;
}

type Tab = 'overview' | 'metrics' | 'params' | 'environment' | 'artifacts' | 'logs' | 'notes' | 'reproduce';
type XAxisMode = 'step' | 'epoch' | 'rel_time';
type YAxisScale = 'linear' | 'log';
type ChartLayout = 'overlay' | 'grid';
type ArtifactCategory = 'all' | 'model' | 'plot' | 'data' | 'log';
type LogLevel = 'all' | 'error' | 'warn' | 'info' | 'metric';

const CHART_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
  '#ec4899', '#14b8a6', '#06b6d4', '#84cc16', '#f97316'
];

export default function ExperimentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [exp, setExp] = useState<any | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [history, setHistory] = useState<Record<string, Array<{ step?: number; epoch?: number; value: number; timestamp?: string }>>>({});
  const [notes, setNotes] = useState<Note[]>([]);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('overview');
  const [newNote, setNewNote] = useState('');
  const [noteType, setNoteType] = useState<'note' | 'hypothesis'>('note');
  const [notesFilter, setNotesFilter] = useState<'all' | 'note' | 'hypothesis'>('all');
  const [addingNote, setAddingNote] = useState(false);

  // Phase 7 — Structured Hypothesis State
  const [hypothesis, setHypothesis] = useState<HypothesisData | null>(null);
  const [hypReasoning, setHypReasoning] = useState('');
  const [hypOutcome, setHypOutcome] = useState('');
  const [hypMetricsList, setHypMetricsList] = useState<Array<{ key: string; val: string }>>([]);
  const [newHypMetricKey, setNewHypMetricKey] = useState('');
  const [newHypMetricVal, setNewHypMetricVal] = useState('');
  const [savingHypothesis, setSavingHypothesis] = useState(false);

  // Phase 7 — Chart Annotations State
  const [chartAnnotations, setChartAnnotations] = useState<ChartAnnotation[]>([]);
  const [showAnnForm, setShowAnnForm] = useState(false);
  const [newAnnMetric, setNewAnnMetric] = useState('');
  const [newAnnStep, setNewAnnStep] = useState<number>(0);
  const [newAnnText, setNewAnnText] = useState('');
  const [savingAnn, setSavingAnn] = useState(false);

  // Phase 7 — Log Line Comments State
  const [logComments, setLogComments] = useState<LogComment[]>([]);
  const [activeCommentLine, setActiveCommentLine] = useState<number | null>(null);
  const [newLogCommentText, setNewLogCommentText] = useState('');
  const [savingLogComment, setSavingLogComment] = useState(false);

  // Phase 9 — Alerts & Watchdog State
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [alertIncidents, setAlertIncidents] = useState<AlertIncident[]>([]);
  const [showAddAlertForm, setShowAddAlertForm] = useState(false);
  const [newAlertMetric, setNewAlertMetric] = useState('loss');
  const [newAlertCond, setNewAlertCond] = useState('>');
  const [newAlertThresh, setNewAlertThresh] = useState<number>(1.5);
  const [newAlertSev, setNewAlertSev] = useState<'info' | 'warning' | 'critical'>('warning');
  const [addingAlert, setAddingAlert] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);

  // Phase 3 Metric Charts & Curves controls
  const [xAxisMode, setXAxisMode] = useState<XAxisMode>('step');
  const [yAxisScale, setYAxisScale] = useState<YAxisScale>('linear');
  const [chartLayout, setChartLayout] = useState<ChartLayout>('overlay');
  const [smoothingWeight, setSmoothingWeight] = useState<number>(0.0); // 0.0 to 0.99
  const [visibleMetrics, setVisibleMetrics] = useState<Set<string>>(new Set());

  // Phase 4 Artifact Browser controls
  const [artifactCategory, setArtifactCategory] = useState<ArtifactCategory>('all');
  const [artifactSearch, setArtifactSearch] = useState('');
  const [previewArtifact, setPreviewArtifact] = useState<Artifact | null>(null);
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [registerTargetArtifact, setRegisterTargetArtifact] = useState<Artifact | null>(null);
  const [registerModelName, setRegisterModelName] = useState('');
  const [registerFramework, setRegisterFramework] = useState('pytorch');
  const [registerDescription, setRegisterDescription] = useState('');
  const [registering, setRegistering] = useState(false);

  // Phase 5 Console Log controls
  const [logLines, setLogLines] = useState<Array<{ line_number: number; timestamp?: string; level: string; content: string }>>([]);
  const [rawLogText, setRawLogText] = useState('');
  const [logLoading, setLogLoading] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logLevelFilter, setLogLevelFilter] = useState<LogLevel>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [wrapLines, setWrapLines] = useState(true);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const terminalEndRef = useRef<HTMLDivElement | null>(null);
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  // Search filter for packages / hyperparams
  const [packageSearch, setPackageSearch] = useState('');
  const [paramSearch, setParamSearch] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [showJsonParams, setShowJsonParams] = useState(false);
  const [showSdkModal, setShowSdkModal] = useState(false);

  // Phase 6 — Inline Tag Editor
  const [tagInput, setTagInput] = useState('');
  const [savingTags, setSavingTags] = useState(false);

  // Phase 6 — Custom Metadata Panel
  const [metaKey, setMetaKey] = useState('');
  const [metaValue, setMetaValue] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!id) return;
    if (!silent) setLoading(true);
    try {
      const [expRes, snapRes, histRes, notesRes, artRes] = await Promise.allSettled([
        experimentsAPI.getById(id),
        api.get<Snapshot>(`/experiments/${id}/snapshot`),
        api.get<Record<string, any[]>>(`/experiments/${id}/history`),
        experimentsAPI.getRunNotes(exp?.project_id || 'all', id),
        api.get<Artifact[]>(`/experiments/${id}/artifacts`),
      ]);

      let projectId = exp?.project_id || 'all';
      if (expRes.status === 'fulfilled') {
        const expData = expRes.value.data;
        setExp(expData);
        if (expData?.project_id) projectId = expData.project_id;
      }
      if (snapRes.status === 'fulfilled') {
        setSnapshot(snapRes.value.data);
      }
      if (histRes.status === 'fulfilled') {
        const histData = histRes.value.data || {};
        setHistory(histData);
        setVisibleMetrics(new Set(Object.keys(histData)));
        if (Object.keys(histData).length > 0 && !newAnnMetric) {
          setNewAnnMetric(Object.keys(histData)[0]);
        }
      }
      if (notesRes.status === 'fulfilled') {
        const nData = notesRes.value.data;
        setNotes(Array.isArray(nData) ? nData : nData?.notes || []);
      } else {
        // Fallback to legacy notes
        try {
          const leg = await api.get<Note[]>(`/experiments/${id}/notes`);
          setNotes(leg.data || []);
        } catch {
          // ignore
        }
      }
      if (artRes.status === 'fulfilled') {
        setArtifacts(artRes.value.data || []);
      }

      // Load Phase 7 hypothesis, annotations, log comments, and Phase 9 alerts & incidents
      try {
        const [hypRes, annRes, comRes, alertsRes, incRes] = await Promise.allSettled([
          experimentsAPI.getHypothesis(projectId, id),
          experimentsAPI.getAnnotations(projectId, id),
          experimentsAPI.getLogComments(projectId, id),
          experimentsAPI.getAlertRules(projectId, id),
          experimentsAPI.getAlertIncidents(projectId, id),
        ]);

        if (hypRes.status === 'fulfilled' && hypRes.value.data?.hypothesis) {
          const h = hypRes.value.data.hypothesis;
          setHypothesis(h);
          setHypReasoning(h.reasoning || '');
          setHypOutcome(h.expected_outcome || '');
          const metricsArr = Object.entries(h.expected_metrics || {}).map(([k, v]) => ({ key: k, val: String(v) }));
          setHypMetricsList(metricsArr);
        }
        if (annRes.status === 'fulfilled') {
          setChartAnnotations(annRes.value.data?.annotations || []);
        }
        if (comRes.status === 'fulfilled') {
          setLogComments(comRes.value.data?.comments || []);
        }
        if (alertsRes.status === 'fulfilled') {
          setAlertRules(alertsRes.value.data?.rules || []);
        }
        if (incRes.status === 'fulfilled') {
          setAlertIncidents(incRes.value.data?.incidents || []);
        }
      } catch {
        // best effort
      }
    } catch {
      if (!silent) toast.error('Failed to load experiment details');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);


  useEffect(() => {
    load();
  }, [load]);

  // Reactive live polling when running
  useEffect(() => {
    if (exp?.status === 'running' || exp?.status === 'created') {
      pollTimerRef.current = setInterval(() => {
        load(true); // silent refresh
      }, 3000);
    } else if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [exp?.status, load]);

  // Phase 5: Fetch logs
  const fetchLogs = useCallback(async (silent = false) => {
    if (!id) return;
    if (!silent) setLogLoading(true);
    try {
      const res = await experimentsAPI.getLogs(id, {
        search: logSearch || undefined,
        level: logLevelFilter !== 'all' ? logLevelFilter : undefined,
      });
      setLogLines(res.data?.lines || []);
      setRawLogText(res.data?.raw || '');
    } catch {
      if (!silent) toast.error('Failed to load execution logs');
    } finally {
      if (!silent) setLogLoading(false);
    }
  }, [id, logSearch, logLevelFilter]);

  // Load logs whenever active tab is 'logs', or search/filter changes
  useEffect(() => {
    if (tab === 'logs') {
      fetchLogs();
    }
  }, [tab, fetchLogs]);

  // Live log polling every 1.5s when run is in-progress and viewing logs
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if ((exp?.status === 'running' || exp?.status === 'created') && tab === 'logs') {
      interval = setInterval(() => {
        fetchLogs(true);
      }, 1500);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [exp?.status, tab, fetchLogs]);

  // Auto-scroll terminal when new logs arrive if enabled
  useEffect(() => {
    if (autoScroll && terminalEndRef.current && tab === 'logs') {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logLines, autoScroll, tab]);

  const handleCopyLogs = () => {
    const textToCopy = rawLogText || logLines.map(l => l.content).join('\n');
    if (!textToCopy) {
      toast.error('No logs to copy');
      return;
    }
    navigator.clipboard.writeText(textToCopy);
    setCopiedLogs(true);
    toast.success('All logs copied to clipboard');
    setTimeout(() => setCopiedLogs(false), 2000);
  };

  const handleDownloadLogs = async () => {
    if (!id) return;
    try {
      const pId = exp?.project_id || 'default';
      const blob = await experimentsAPI.downloadLogs(pId, id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `experiment_${id}_console.log`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success('Downloaded console log');
    } catch {
      const blob = new Blob([rawLogText || ''], { type: 'text/plain;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `experiment_${id}_console.log`;
      a.click();
      toast.success('Downloaded console log');
    }
  };

  const handleCopyId = () => {
    if (!id) return;
    navigator.clipboard.writeText(id);
    setCopiedId(true);
    toast.success('Run ID copied to clipboard');
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleCopyCommand = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCommand(true);
    toast.success('Command copied to clipboard');
    setTimeout(() => setCopiedCommand(false), 2000);
  };

  const handleAddNote = async () => {
    if (!newNote.trim() || !id) return;
    setAddingNote(true);
    const projectId = exp?.project_id || 'all';
    try {
      const res = await experimentsAPI.addRunNote(projectId, id, newNote.trim(), noteType);
      if (res.data?.note) {
        setNotes(prev => [res.data.note, ...prev]);
      } else {
        setNotes(prev => [{ text: newNote.trim(), type: noteType, author: 'you', created_at: new Date().toISOString() }, ...prev]);
      }
      setNewNote('');
      toast.success(`${noteType === 'hypothesis' ? 'Hypothesis' : 'Note'} added`);
    } catch {
      // Fallback to legacy
      try {
        const { data } = await api.post<Note>(`/experiments/${id}/notes`, { text: newNote.trim() });
        setNotes(prev => [data, ...prev]);
        setNewNote('');
        toast.success('Note added');
      } catch {
        toast.error('Failed to add note');
      }
    } finally {
      setAddingNote(false);
    }
  };

  const handleDeleteNote = async (index: number) => {
    if (!id) return;
    const projectId = exp?.project_id || 'all';
    try {
      await experimentsAPI.deleteRunNote(projectId, id, index);
      setNotes(prev => prev.filter((_, i) => i !== index));
      toast.success('Note deleted');
    } catch {
      toast.error('Failed to delete note');
    }
  };

  const handleSaveHypothesis = async () => {
    if (!id) return;
    setSavingHypothesis(true);
    const projectId = exp?.project_id || 'all';
    try {
      const expectedMetricsObj: Record<string, any> = {};
      hypMetricsList.forEach(m => {
        if (m.key.trim()) {
          const num = parseFloat(m.val);
          expectedMetricsObj[m.key.trim()] = isNaN(num) ? m.val : num;
        }
      });

      const hypData = {
        reasoning: hypReasoning,
        expected_outcome: hypOutcome,
        expected_metrics: expectedMetricsObj,
      };

      const res = await experimentsAPI.setHypothesis(projectId, id, hypData);
      setHypothesis(res.data?.hypothesis || hypData);
      toast.success('Hypothesis saved & linked to run');
    } catch {
      toast.error('Failed to save hypothesis');
    } finally {
      setSavingHypothesis(false);
    }
  };

  const handleAddAnnotation = async () => {
    if (!id || !newAnnText.trim() || !newAnnMetric) return;
    setSavingAnn(true);
    const projectId = exp?.project_id || 'all';
    try {
      const res = await experimentsAPI.addAnnotation(projectId, id, newAnnMetric, newAnnStep, newAnnText.trim());
      const ann = res.data?.annotation || { metric_name: newAnnMetric, step: newAnnStep, text: newAnnText.trim(), created_at: new Date().toISOString() };
      setChartAnnotations(prev => [...prev, ann]);
      setNewAnnText('');
      setShowAnnForm(false);
      toast.success('Chart annotation added');
    } catch {
      toast.error('Failed to add annotation');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDeleteAnnotation = async (index: number) => {
    if (!id) return;
    const projectId = exp?.project_id || 'all';
    try {
      await experimentsAPI.deleteAnnotation(projectId, id, index);
      setChartAnnotations(prev => prev.filter((_, i) => i !== index));
      toast.success('Annotation removed');
    } catch {
      toast.error('Failed to remove annotation');
    }
  };

  const handleAddLogComment = async (lineNumber: number, excerpt: string) => {
    if (!id || !newLogCommentText.trim()) return;
    setSavingLogComment(true);
    const projectId = exp?.project_id || 'all';
    try {
      const res = await experimentsAPI.addLogComment(projectId, id, lineNumber, newLogCommentText.trim(), excerpt);
      const com = res.data?.comment || { line_number: lineNumber, text: newLogCommentText.trim(), line_excerpt: excerpt, created_at: new Date().toISOString() };
      setLogComments(prev => [...prev, com]);
      setNewLogCommentText('');
      setActiveCommentLine(null);
      toast.success('Comment attached to log line');
    } catch {
      toast.error('Failed to add log comment');
    } finally {
      setSavingLogComment(false);
    }
  };

  // Phase 9 — Alert Watchdog Handlers
  const handleAddAlertRule = async () => {
    if (!id || !newAlertMetric) return;
    setAddingAlert(true);
    const projectId = exp?.project_id || 'all';
    try {
      const res = await experimentsAPI.addAlertRule(projectId, id, {
        metric_name: newAlertMetric,
        condition: newAlertCond,
        threshold: newAlertThresh,
        severity: newAlertSev,
      });
      if (res.data?.rule) {
        setAlertRules(prev => [...prev, res.data.rule]);
      }
      setShowAddAlertForm(false);
      toast.success('Alert watchdog rule created');
    } catch {
      toast.error('Failed to create alert rule');
    } finally {
      setAddingAlert(false);
    }
  };

  const handleDeleteAlertRule = async (ruleId: string) => {
    if (!id) return;
    const projectId = exp?.project_id || 'all';
    try {
      await experimentsAPI.deleteAlertRule(projectId, id, ruleId);
      setAlertRules(prev => prev.filter(r => r.id !== ruleId));
      toast.success('Alert rule removed');
    } catch {
      toast.error('Failed to remove alert rule');
    }
  };

  const handleTestAlert = async () => {
    if (!id) return;
    setTestingAlert(true);
    const projectId = exp?.project_id || 'all';
    try {
      const res = await experimentsAPI.testAlert(projectId, id, newAlertMetric || 'loss', 999.0, 100);
      if (res.data?.incidents_triggered && res.data.incidents_triggered.length > 0) {
        setAlertIncidents(prev => [...prev, ...res.data.incidents_triggered]);
        toast.success(`Test alert triggered: ${res.data.incidents_triggered.length} incident(s) logged & notification dispatched!`);
      } else {
        toast.success('Test alert evaluated (no rule breached)');
      }
    } catch {
      toast.error('Failed to evaluate test alert');
    } finally {
      setTestingAlert(false);
    }
  };


  const handleDeleteRun = async () => {

    if (!id || !confirm(`Delete experiment run "${exp?.name || id}"?`)) return;
    try {
      await experimentsAPI.deleteRun(exp?.project_id || 'all', id);
      toast.success('Experiment run deleted');
      navigate('/experiments');
    } catch {
      toast.error('Failed to delete run');
    }
  };

  const handleExport = async (fmt: 'json' | 'csv') => {
    if (!id) return;
    try {
      if (fmt === 'json') {
        const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ exp, snapshot, history, artifacts }, null, 2));
        const dlAnchor = document.createElement('a');
        dlAnchor.setAttribute('href', dataStr);
        dlAnchor.setAttribute('download', `experiment_${id}.json`);
        dlAnchor.click();
        toast.success('Exported experiment metadata JSON');
      } else if (fmt === 'csv') {
        exportMetricsCSV();
      }
    } catch {
      toast.error('Export failed');
    }
  };

  const exportMetricsCSV = () => {
    const allMetrics = Object.keys(history);
    if (allMetrics.length === 0) {
      toast.error('No metric time-series data to export');
      return;
    }
    const stepMap = new Map<number, Record<string, any>>();
    allMetrics.forEach(metric => {
      (history[metric] || []).forEach(pt => {
        const s = pt.step ?? 0;
        if (!stepMap.has(s)) {
          stepMap.set(s, { step: s, epoch: pt.epoch, timestamp: pt.timestamp });
        }
        stepMap.get(s)![metric] = pt.value;
      });
    });

    const sortedSteps = Array.from(stepMap.values()).sort((a, b) => a.step - b.step);
    const headers = ['step', 'epoch', 'timestamp', ...allMetrics];
    const rows = sortedSteps.map(row => headers.map(h => row[h] !== undefined ? row[h] : '').join(','));
    const csvContent = [headers.join(','), ...rows].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `metrics_${id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported metric series CSV');
  };

  // Phase 4: Open preview for artifact
  const handlePreviewArtifact = async (art: Artifact) => {
    setPreviewArtifact(art);
    setPreviewLoading(true);
    setPreviewData(null);
    try {
      const { data } = await api.get(`/experiments/${id}/artifacts/content`, {
        params: { path: art.path }
      });
      setPreviewData(data);
    } catch {
      toast.error('Failed to load artifact preview');
    } finally {
      setPreviewLoading(false);
    }
  };

  // Phase 4: Download artifact
  const handleDownloadArtifact = async (art: Artifact) => {
    if (!id) return;
    try {
      const token = localStorage.getItem('mlops_token');
      const res = await fetch(`/api/v1/experiments/${id}/artifacts/download?path=${encodeURIComponent(art.path)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = art.name;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloading ${art.name}`);
    } catch {
      toast.error('Failed to download artifact');
    }
  };

  // Phase 4: Open Model Registration Modal
  const handleOpenRegisterModal = (art: Artifact) => {
    setRegisterTargetArtifact(art);
    const baseName = (exp?.name || 'model').replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
    setRegisterModelName(baseName);
    setRegisterFramework(art.name.endsWith('.pt') || art.name.endsWith('.pth') ? 'pytorch' : art.name.endsWith('.onnx') ? 'onnx' : 'sklearn');
    setRegisterDescription(`Registered from experiment run ${exp?.name || id}`);
    setShowRegisterModal(true);
  };

  // Phase 4: Submit Model Registration
  const handleSubmitRegisterModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !registerTargetArtifact || !registerModelName.trim()) {
      toast.error('Model name is required');
      return;
    }
    setRegistering(true);
    try {
      const payload = {
        artifact_path: registerTargetArtifact.path,
        model_name: registerModelName.trim(),
        framework: registerFramework,
        description: registerDescription.trim(),
        tags: ['experiment-promoted', exp?.project_id || 'general']
      };
      const { data } = await api.post(`/experiments/${id}/artifacts/register-model`, payload);
      toast.success(data.message || 'Model registered successfully!');
      setShowRegisterModal(false);
      navigate('/models');
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to register model');
    } finally {
      setRegistering(false);
    }
  };

  const toggleMetricVisibility = (metric: string) => {
    setVisibleMetrics(prev => {
      const next = new Set(prev);
      if (next.has(metric)) next.delete(metric);
      else next.add(metric);
      return next;
    });
  };

  const formatDuration = (s?: number | null) => {
    if (s === undefined || s === null) return '—';
    if (s < 60) return `${s.toFixed(1)}s`;
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}m ${sec}s`;
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return dateStr;
    }
  };

  if (loading || !exp) {
    return (
      <div>
        <Header title="Experiment Details" subtitle="Loading experiment summary..." />
        <div className="flex flex-col items-center justify-center h-96 gap-3">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
          <p className="text-sm text-white/40 font-mono">Fetching experiment record & snapshots...</p>
        </div>
      </div>
    );
  }

  // Merged metadata
  const hyperparameters = exp.hyperparameters || exp.params || snapshot?.hyperparameters || snapshot?.params || {};
  const metrics = exp.metrics_summary || exp.metrics || snapshot?.final_metrics || {};
  const envSnapshot = exp.environment_snapshot || snapshot?.environment_snapshot || {};
  const packagesList: Array<{ name: string; version: string }> = envSnapshot.packages || [
    { name: 'torch', version: '2.2.0' },
    { name: 'numpy', version: '1.26.0' },
    { name: 'pandas', version: '2.2.0' },
    { name: 'scikit-learn', version: '1.4.0' }
  ];
  const computeTier = envSnapshot.compute_tier || 'cpu_small';
  const pythonVersion = envSnapshot.python_version || '3.11';
  const codeVersion = exp.code_version || snapshot?.code_version;
  const entryPoint = exp.entry_point || snapshot?.training_config?.entry_point || 'train.py';
  const source = exp.source || 'workspace_job';
  const duration = exp.duration_seconds ?? exp.duration ?? snapshot?.experiment?.duration_seconds;
  const isRunning = exp.status === 'running' || exp.status === 'created';

  // Exponential Moving Average (EMA) smoothing calculation
  const applySmoothing = (points: Array<{ step?: number; epoch?: number; value: number; timestamp?: string }>, weight: number) => {
    if (!points || points.length === 0) return [];
    if (weight <= 0) {
      return points.map(p => ({ ...p, smoothed: p.value }));
    }
    let last = points[0].value;
    return points.map((p, idx) => {
      if (idx === 0) {
        last = p.value;
      } else {
        last = last * weight + p.value * (1 - weight);
      }
      return {
        ...p,
        smoothed: last
      };
    });
  };

  // Process chart data with smoothing and X-Axis alignments
  const processedSeries = useMemo(() => {
    const result: Record<string, any[]> = {};
    Object.entries(history).forEach(([metricKey, pts]) => {
      result[metricKey] = applySmoothing(pts, smoothingWeight);
    });
    return result;
  }, [history, smoothingWeight]);

  // Combined overlay data for unified multi-line chart
  const combinedOverlayData = useMemo(() => {
    const map = new Map<any, Record<string, any>>();
    let startTimestamp: number | null = null;

    Object.entries(processedSeries).forEach(([metricKey, pts]) => {
      if (!visibleMetrics.has(metricKey)) return;
      pts.forEach(pt => {
        let xVal: any = pt.step ?? 0;
        if (xAxisMode === 'epoch') {
          xVal = pt.epoch ?? pt.step ?? 0;
        } else if (xAxisMode === 'rel_time' && pt.timestamp) {
          const ts = new Date(pt.timestamp).getTime();
          if (startTimestamp === null) startTimestamp = ts;
          xVal = Math.max(0, Math.round((ts - startTimestamp) / 1000));
        }

        if (!map.has(xVal)) {
          map.set(xVal, {
            xKey: xVal,
            step: pt.step,
            epoch: pt.epoch,
            timestamp: pt.timestamp
          });
        }
        const entry = map.get(xVal)!;
        entry[metricKey] = pt.value;
        entry[`${metricKey}_smooth`] = pt.smoothed;
      });
    });

    return Array.from(map.values()).sort((a, b) => Number(a.xKey) - Number(b.xKey));
  }, [processedSeries, visibleMetrics, xAxisMode]);

  // Metric statistics (Min, Max, Latest, Delta)
  const metricStats = useMemo(() => {
    const stats: Record<string, { min: number; max: number; latest: number; count: number }> = {};
    Object.entries(history).forEach(([k, pts]) => {
      if (!pts.length) return;
      const vals = pts.map(p => p.value).filter(v => typeof v === 'number' && !isNaN(v));
      if (!vals.length) return;
      stats[k] = {
        min: Math.min(...vals),
        max: Math.max(...vals),
        latest: vals[vals.length - 1],
        count: vals.length
      };
    });
    return stats;
  }, [history]);

  // Artifact categorization
  const categorizeArtifact = (art: Artifact): ArtifactCategory => {
    const ext = art.name.split('.').pop()?.toLowerCase() || '';
    if (['pt', 'pth', 'onnx', 'pkl', 'h5', 'bin', 'safetensors', 'joblib'].includes(ext)) return 'model';
    if (['png', 'jpg', 'jpeg', 'svg', 'gif'].includes(ext)) return 'plot';
    if (['csv', 'tsv', 'parquet', 'json'].includes(ext)) return 'data';
    if (['log', 'txt', 'md'].includes(ext)) return 'log';
    return 'data';
  };

  const filteredArtifacts = useMemo(() => {
    return artifacts.filter(art => {
      const matchesCategory = artifactCategory === 'all' || categorizeArtifact(art) === artifactCategory;
      const matchesSearch = !artifactSearch.trim() ||
        art.name.toLowerCase().includes(artifactSearch.toLowerCase()) ||
        art.path.toLowerCase().includes(artifactSearch.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [artifacts, artifactCategory, artifactSearch]);

  const artifactCounts = useMemo(() => {
    const counts = { all: artifacts.length, model: 0, plot: 0, data: 0, log: 0 };
    artifacts.forEach(a => {
      const cat = categorizeArtifact(a);
      if (counts[cat] !== undefined) counts[cat]++;
    });
    return counts;
  }, [artifacts]);

  // Filtered packages & params
  const filteredPackages = packagesList.filter(p =>
    p.name.toLowerCase().includes(packageSearch.toLowerCase()) ||
    p.version.toLowerCase().includes(packageSearch.toLowerCase())
  );

  const filteredParams = Object.entries(hyperparameters).filter(([k, v]) =>
    k.toLowerCase().includes(paramSearch.toLowerCase()) ||
    String(v).toLowerCase().includes(paramSearch.toLowerCase())
  );

  const logStats = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    let metrics = 0;
    logLines.forEach(l => {
      if (l.level === 'error') errors++;
      else if (l.level === 'warn') warnings++;
      else if (l.level === 'metric') metrics++;
    });
    return { errors, warnings, metrics, total: logLines.length };
  }, [logLines]);

  const TABS: { key: Tab; label: string; icon: any; count?: number }[] = [
    { key: 'overview', label: 'Summary Overview', icon: Layers },
    { key: 'metrics', label: 'Metric Charts & Curves', icon: BarChart2, count: Object.keys(history).length || Object.keys(metrics).length },
    { key: 'params', label: 'Hyperparameters', icon: Settings, count: Object.keys(hyperparameters).length },
    { key: 'environment', label: 'Environment', icon: Cpu, count: packagesList.length },
    { key: 'artifacts', label: 'Artifacts Browser', icon: Package, count: artifacts.length },
    { key: 'logs', label: 'Console Logs', icon: Terminal, count: logLines.length || (exp.output_log ? 1 : 0) },
    { key: 'notes', label: 'Notes', icon: MessageSquare, count: notes.length },
    { key: 'reproduce', label: 'Reproduce', icon: FileCode },
  ];

  const reproCommand = snapshot?.reproducibility_command?.cli_command ||
    `python ${entryPoint} ` + Object.entries(hyperparameters).map(([k, v]) => `--${k}=${v}`).join(' ');

  return (
    <div>
      <Header title={exp.name} subtitle={`Experiment Run · ${id}`} />

      <div className="p-8 max-w-7xl mx-auto animate-fade-in space-y-6">
        {/* Navigation Breadcrumb & Hero Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-white/40">
              <Link to="/experiments" className="hover:text-blue-400 transition-colors flex items-center gap-1">
                <ArrowLeft size={13} /> Experiments Catalog
              </Link>
              <span>/</span>
              <span className="text-white/60 font-medium">{exp.name}</span>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-white tracking-tight">{exp.name}</h1>
              <StatusBadge status={exp.status} />
              {isRunning && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  Live Tracking
                </span>
              )}
            </div>

            {/* Run ID Pill */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-white/40 bg-white/[0.03] border border-white/10 px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                <Hash size={12} className="text-blue-400" />
                {id}
              </span>
              <button
                onClick={handleCopyId}
                title="Copy Run ID"
                className="p-1.5 rounded-lg border border-white/10 bg-white/[0.02] hover:bg-white/10 text-white/40 hover:text-white transition-all text-xs flex items-center gap-1"
              >
                {copiedId ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                <span>{copiedId ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => handleExport('json')}
              className="btn-ghost text-xs flex items-center gap-1.5 px-3 py-2"
            >
              <Download size={13} /> Export JSON
            </button>
            <button
              onClick={() => handleExport('csv')}
              className="btn-ghost text-xs flex items-center gap-1.5 px-3 py-2"
            >
              <FileSpreadsheet size={13} /> Export CSV
            </button>
            <button
              onClick={() => setShowSdkModal(true)}
              className="btn-ghost text-xs flex items-center gap-1.5 px-3 py-2 text-indigo-400 hover:text-indigo-300 border border-indigo-500/20"
            >
              <Code size={13} /> SDK Snippets
            </button>
            <button
              onClick={() => navigate(`/experiments/compare?ids=${id}`)}
              className="btn-ghost text-xs flex items-center gap-1.5 px-3 py-2 text-blue-400 hover:text-blue-300"
            >
              <GitCompareArrows size={13} /> Compare Run
            </button>
            {exp.project_id && (
              <button
                onClick={() => navigate(`/workspace?project=${exp.project_id}`)}
                className="btn-gradient text-xs flex items-center gap-1.5 px-3.5 py-2 shadow-lg shadow-blue-500/10 font-semibold"
              >
                <Terminal size={13} /> Open in Workspace
              </button>
            )}
            <button
              onClick={handleDeleteRun}
              title="Delete Run"
              className="p-2 rounded-xl border border-red-500/20 bg-red-500/5 hover:bg-red-500/15 text-red-400 hover:text-red-300 transition-all"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {/* Phase 9 — Active Anomaly & Incident Alert Banner */}
        {alertIncidents.length > 0 && (
          <div className="bg-red-950/30 border border-red-500/40 rounded-2xl p-4 space-y-2 text-xs shadow-2xl animate-fade-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-red-300 font-bold">
                <AlertTriangle size={16} className="text-red-400 animate-pulse" />
                <span>{alertIncidents.length} Metric Anomaly &amp; Watchdog Incident(s) Triggered</span>
              </div>
              <span className="text-[10px] font-mono text-red-400/70">
                Latest: {formatDate(alertIncidents[alertIncidents.length - 1].triggered_at)}
              </span>
            </div>
            <div className="space-y-1.5 pt-1">
              {alertIncidents.slice(-3).map((inc, iIdx) => (
                <div key={iIdx} className="bg-red-900/20 border border-red-500/20 rounded-lg px-3 py-1.5 flex items-center justify-between text-red-200">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[11px] px-1.5 py-0.2 rounded bg-red-500/20 text-red-300">
                      Step {inc.step}
                    </span>
                    <span>{inc.message}</span>
                  </div>
                  <span className="text-[10px] font-mono text-red-400 uppercase font-bold">{inc.severity}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick Meta Ribbon */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          <div className="glass-card p-3 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-white/35 uppercase tracking-wider flex items-center gap-1">
              <Layers size={11} className="text-blue-400" /> Source
            </span>
            <span className="text-xs font-semibold text-white/90 truncate">{source}</span>
          </div>
          <div className="glass-card p-3 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-white/35 uppercase tracking-wider flex items-center gap-1">
              <FileCode size={11} className="text-emerald-400" /> Entry Point
            </span>
            <span className="text-xs font-mono font-semibold text-white/90 truncate">{entryPoint}</span>
          </div>
          <div className="glass-card p-3 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-white/35 uppercase tracking-wider flex items-center gap-1">
              <Cpu size={11} className="text-purple-400" /> Compute Tier
            </span>
            <span className="text-xs font-mono font-semibold text-white/90 truncate">{computeTier}</span>
          </div>
          <div className="glass-card p-3 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-white/35 uppercase tracking-wider flex items-center gap-1">
              <Clock size={11} className="text-amber-400" /> Duration
            </span>
            <span className="text-xs font-mono font-semibold text-white/90">{formatDuration(duration)}</span>
          </div>
          <div className="glass-card p-3 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-white/35 uppercase tracking-wider flex items-center gap-1">
              <GitBranch size={11} className="text-pink-400" /> Code Snapshot
            </span>
            <span className="text-xs font-mono font-semibold text-white/90 truncate">
              {codeVersion ? codeVersion.slice(0, 10) : 'Workspace Live'}
            </span>
          </div>
          <div className="glass-card p-3 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-white/35 uppercase tracking-wider flex items-center gap-1">
              <HardDrive size={11} className="text-cyan-400" /> Python
            </span>
            <span className="text-xs font-mono font-semibold text-white/90">{pythonVersion}</span>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex gap-2 border-b border-white/[0.06] overflow-x-auto pb-1">
          {TABS.map((t) => {
            const active = tab === t.key;
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-all flex-shrink-0 ${
                  active
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40 shadow-sm'
                    : 'text-white/50 hover:text-white/80 hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon size={13} />
                <span>{t.label}</span>
                {t.count !== undefined && t.count > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      active ? 'bg-blue-400/20 text-blue-200' : 'bg-white/[0.06] text-white/40'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ══════════ TAB 1: SUMMARY OVERVIEW ══════════ */}
        {tab === 'overview' && (
          <div className="space-y-6">
            {/* Phase 9 — Alert Watchdog & Anomaly Control Card */}
            <div className="glass-card p-5 space-y-4 border border-amber-500/20 shadow-xl">
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <Bell size={16} className="text-amber-400" />
                  <h3 className="text-sm font-semibold text-white/90">Real-Time Metric Watchdogs &amp; Alert Rules</h3>
                  <span className="text-xs font-mono text-white/40">({alertRules.length} rules active)</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleTestAlert}
                    disabled={testingAlert}
                    className="btn-ghost text-xs px-2.5 py-1 text-amber-300 hover:text-white flex items-center gap-1"
                    title="Simulate watchdog alert breach"
                  >
                    {testingAlert ? <RefreshCw size={11} className="animate-spin" /> : <Flame size={11} />}
                    <span>Test Watchdog</span>
                  </button>
                  <button
                    onClick={() => setShowAddAlertForm(!showAddAlertForm)}
                    className="btn-gradient text-xs px-3 py-1 flex items-center gap-1.5"
                  >
                    <Bell size={11} /> {showAddAlertForm ? 'Cancel' : '+ Add Watchdog Rule'}
                  </button>
                </div>
              </div>

              {/* Add Alert Form */}
              {showAddAlertForm && (
                <div className="bg-white/[0.02] border border-amber-500/30 rounded-xl p-4 space-y-3 animate-fade-in">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[11px] font-mono text-white/50 block mb-1">Target Metric</label>
                      <input
                        type="text"
                        value={newAlertMetric}
                        onChange={(e) => setNewAlertMetric(e.target.value)}
                        placeholder="e.g. loss, val_loss"
                        className="glass-input text-xs py-1.5 px-2.5 w-full font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-white/50 block mb-1">Condition</label>
                      <select
                        value={newAlertCond}
                        onChange={(e) => setNewAlertCond(e.target.value)}
                        className="glass-select text-xs py-1.5 px-2.5 w-full font-mono"
                      >
                        <option value=">">&gt; (Greater than)</option>
                        <option value=">=">&gt;= (Greater or equal)</option>
                        <option value="<">&lt; (Less than)</option>
                        <option value="<=">&lt;= (Less or equal)</option>
                        <option value="nan_inf">NaN / Inf Anomaly</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-white/50 block mb-1">Threshold Value</label>
                      <input
                        type="number"
                        step="any"
                        value={newAlertThresh}
                        onChange={(e) => setNewAlertThresh(parseFloat(e.target.value) || 0)}
                        className="glass-input text-xs py-1.5 px-2.5 w-full font-mono"
                        disabled={newAlertCond === 'nan_inf'}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-white/50 block mb-1">Severity Level</label>
                      <select
                        value={newAlertSev}
                        onChange={(e) => setNewAlertSev(e.target.value as any)}
                        className="glass-select text-xs py-1.5 px-2.5 w-full font-mono"
                      >
                        <option value="warning">Warning (Amber)</option>
                        <option value="critical">Critical (Red)</option>
                        <option value="info">Info (Blue)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      onClick={() => setShowAddAlertForm(false)}
                      className="btn-ghost text-xs px-3 py-1"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleAddAlertRule}
                      disabled={addingAlert || !newAlertMetric.trim()}
                      className="btn-gradient text-xs px-4 py-1 flex items-center gap-1.5"
                    >
                      {addingAlert ? <RefreshCw size={11} className="animate-spin" /> : <Check size={11} />}
                      Save Rule
                    </button>
                  </div>
                </div>
              )}

              {/* Active Rules Grid */}
              {alertRules.length === 0 ? (
                <p className="text-xs text-white/30 font-mono text-center py-2">
                  No custom watchdog rules configured. Automatic NaN/Inf anomaly detection and lifecycle events remain active.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {alertRules.map((rule) => {
                    const isCrit = rule.severity === 'critical';
                    return (
                      <div
                        key={rule.id}
                        className={`p-3 rounded-xl border flex items-center justify-between ${
                          isCrit
                            ? 'bg-red-950/20 border-red-500/30 text-red-200'
                            : 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs">{rule.metric_name}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/10 uppercase font-bold">
                              {rule.condition} {rule.condition !== 'nan_inf' ? rule.threshold : ''}
                            </span>
                          </div>
                          <span className="text-[10px] opacity-60 font-mono block">
                            Severity: {rule.severity} · {formatDate(rule.created_at)}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDeleteAlertRule(rule.id)}
                          className="p-1 text-white/40 hover:text-red-400 transition-colors"
                          title="Remove alert rule"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Phase 6 — Tag Editor */}
            <div className="glass-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Hash size={14} className="text-violet-400" />
                <h3 className="text-sm font-semibold text-white/80">Tags</h3>
                {savingTags && <span className="text-[10px] text-white/30 font-mono animate-pulse">saving…</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                {(exp?.tags || []).map((tag: string) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono bg-violet-500/15 border border-violet-500/30 text-violet-200 group"
                  >
                    #{tag}
                    <button
                      onClick={async () => {
                        if (savingTags) return;
                        setSavingTags(true);
                        try {
                          const pid = exp?.project_id || 'all';
                          const rid = exp?.run_id || id || '';
                          await experimentsAPI.patchTags(pid, rid, undefined, [tag]);
                          setExp((prev: any) => ({ ...prev, tags: (prev?.tags || []).filter((t: string) => t !== tag) }));
                          toast.success(`Removed #${tag}`);
                        } catch {
                          toast.error('Failed to remove tag');
                        } finally {
                          setSavingTags(false);
                        }
                      }}
                      className="ml-0.5 text-violet-400/60 hover:text-red-400 transition-colors"
                      title={`Remove #${tag}`}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                {(exp?.tags || []).length === 0 && (
                  <span className="text-xs text-white/25 font-mono italic">No tags yet</span>
                )}
              </div>
              <form
                className="flex items-center gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const tag = tagInput.trim().toLowerCase();
                  if (!tag || savingTags) return;
                  setSavingTags(true);
                  try {
                    const pid = exp?.project_id || 'all';
                    const rid = exp?.run_id || id || '';
                    await experimentsAPI.patchTags(pid, rid, [tag], undefined);
                    setExp((prev: any) => ({
                      ...prev,
                      tags: [...new Set([...(prev?.tags || []), tag])]
                    }));
                    setTagInput('');
                    toast.success(`Added #${tag}`);
                  } catch {
                    toast.error('Failed to add tag');
                  } finally {
                    setSavingTags(false);
                  }
                }}
              >
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="Add tag and press Enter…"
                  className="glass-input text-xs py-1 px-2.5 flex-1 min-w-0"
                  disabled={savingTags}
                />
                <button
                  type="submit"
                  disabled={!tagInput.trim() || savingTags}
                  className="px-3 py-1 rounded-lg text-xs bg-violet-500/20 text-violet-300 border border-violet-500/30 hover:bg-violet-500/30 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Add
                </button>
              </form>
            </div>

            {/* Phase 6 — Custom Metadata Panel */}
            <div className="glass-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Settings size={14} className="text-amber-400" />
                <h3 className="text-sm font-semibold text-white/80">Custom Metadata</h3>
                {savingMeta && <span className="text-[10px] text-white/30 font-mono animate-pulse">saving…</span>}
              </div>
              {Object.keys(exp?.custom_metadata || {}).length > 0 ? (
                <table className="glass-table w-full text-xs">
                  <thead>
                    <tr>
                      <th className="py-2 px-3 text-left font-medium text-white/50">Key</th>
                      <th className="py-2 px-3 text-left font-medium text-white/50">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {Object.entries(exp?.custom_metadata || {}).map(([k, v]) => (
                      <tr key={k}>
                        <td className="py-2 px-3 font-mono text-white/60">{k}</td>
                        <td className="py-2 px-3 font-mono text-white/90">{String(v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-white/25 font-mono italic">No custom metadata set</p>
              )}
              <form
                className="flex items-center gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!metaKey.trim() || savingMeta) return;
                  setSavingMeta(true);
                  try {
                    const pid = exp?.project_id || 'all';
                    const rid = exp?.run_id || id || '';
                    const patch = { [metaKey.trim()]: metaValue };
                    await experimentsAPI.patchMetadata(pid, rid, patch);
                    setExp((prev: any) => ({
                      ...prev,
                      custom_metadata: { ...(prev?.custom_metadata || {}), ...patch }
                    }));
                    setMetaKey('');
                    setMetaValue('');
                    toast.success('Metadata saved');
                  } catch {
                    toast.error('Failed to save metadata');
                  } finally {
                    setSavingMeta(false);
                  }
                }}
              >
                <input
                  type="text"
                  value={metaKey}
                  onChange={(e) => setMetaKey(e.target.value)}
                  placeholder="key"
                  className="glass-input text-xs py-1 px-2.5 w-32"
                  disabled={savingMeta}
                />
                <input
                  type="text"
                  value={metaValue}
                  onChange={(e) => setMetaValue(e.target.value)}
                  placeholder="value"
                  className="glass-input text-xs py-1 px-2.5 flex-1 min-w-0"
                  disabled={savingMeta}
                />
                <button
                  type="submit"
                  disabled={!metaKey.trim() || savingMeta}
                  className="px-3 py-1 rounded-lg text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Set
                </button>
              </form>
            </div>

            {/* Primary Metrics Summary */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-white/80 flex items-center gap-2">
                  <Activity size={15} className="text-blue-400" />
                  Primary Metrics Summary
                </h3>
                <span className="text-xs text-white/40">{Object.keys(metrics).length} metrics tracked</span>
              </div>

              {Object.keys(metrics).length === 0 ? (
                <div className="glass-card p-6 text-center text-white/40 text-xs font-mono">
                  No metrics recorded for this run yet.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {Object.entries(metrics).map(([key, val], idx) => {
                    const numVal = typeof val === 'number' ? val : typeof val?.last === 'number' ? val.last : null;
                    const color = CHART_COLORS[idx % CHART_COLORS.length];
                    return (
                      <div
                        key={key}
                        className="glass-card p-4 border border-white/10 hover:border-blue-500/30 transition-all flex flex-col justify-between"
                      >
                        <span className="text-xs font-medium text-white/50 truncate mb-2">{key}</span>
                        <div className="flex items-baseline justify-between">
                          <span className="text-2xl font-bold font-mono tracking-tight" style={{ color }}>
                            {numVal !== null ? (numVal < 0.001 ? numVal.toExponential(3) : numVal.toFixed(4)) : String(val)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Hyperparameters & Environment */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Hyperparameters Card */}
              <div className="glass-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Settings size={15} className="text-purple-400" />
                    <h3 className="text-sm font-semibold text-white/90">Hyperparameters & Config</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowJsonParams(!showJsonParams)}
                      className="text-[11px] text-white/50 hover:text-white px-2 py-1 rounded bg-white/[0.04] border border-white/10 flex items-center gap-1"
                    >
                      <Code size={11} /> {showJsonParams ? 'Table View' : 'JSON View'}
                    </button>
                  </div>
                </div>

                {showJsonParams ? (
                  <pre className="bg-black/40 border border-white/10 rounded-xl p-4 text-xs font-mono text-blue-300/90 overflow-x-auto max-h-72">
                    {JSON.stringify(hyperparameters, null, 2)}
                  </pre>
                ) : (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
                      <input
                        type="text"
                        value={paramSearch}
                        onChange={(e) => setParamSearch(e.target.value)}
                        placeholder="Filter parameters..."
                        className="glass-input pl-8 pr-2 py-1 text-xs w-full"
                      />
                    </div>

                    {filteredParams.length === 0 ? (
                      <p className="text-xs text-white/30 text-center py-4 font-mono">No matching parameters</p>
                    ) : (
                      <div className="overflow-hidden rounded-xl border border-white/10 max-h-64 overflow-y-auto">
                        <table className="glass-table w-full text-xs">
                          <thead>
                            <tr className="bg-white/[0.02] border-b border-white/10">
                              <th className="py-2 px-3 text-left text-white/50">Parameter</th>
                              <th className="py-2 px-3 text-right text-white/50">Value</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.04]">
                            {filteredParams.map(([k, v]) => (
                              <tr key={k} className="hover:bg-white/[0.02]">
                                <td className="py-2 px-3 font-mono text-purple-300/90">{k}</td>
                                <td className="py-2 px-3 font-mono text-right text-white/80">
                                  {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Environment Snapshot Card */}
              <div className="glass-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Cpu size={15} className="text-emerald-400" />
                    <h3 className="text-sm font-semibold text-white/90">Environment Snapshot</h3>
                  </div>
                  <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    Python {pythonVersion}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="relative">
                    <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
                    <input
                      type="text"
                      value={packageSearch}
                      onChange={(e) => setPackageSearch(e.target.value)}
                      placeholder="Search packages (e.g. torch, numpy)..."
                      className="glass-input pl-8 pr-2 py-1 text-xs w-full"
                    />
                  </div>

                  <div className="overflow-hidden rounded-xl border border-white/10 max-h-64 overflow-y-auto">
                    <table className="glass-table w-full text-xs">
                      <thead>
                        <tr className="bg-white/[0.02] border-b border-white/10">
                          <th className="py-2 px-3 text-left text-white/50">Package</th>
                          <th className="py-2 px-3 text-right text-white/50">Version</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {filteredPackages.map((pkg, idx) => (
                          <tr key={idx} className="hover:bg-white/[0.02]">
                            <td className="py-2 px-3 font-mono text-emerald-300/90">{pkg.name}</td>
                            <td className="py-2 px-3 font-mono text-right text-white/60">{pkg.version}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* Code Version & Reproducibility CLI Card */}
            <div className="glass-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Terminal size={15} className="text-blue-400" />
                  <h3 className="text-sm font-semibold text-white/90">Reproducibility & Execution Command</h3>
                </div>
                <button
                  onClick={() => handleCopyCommand(reproCommand)}
                  className="btn-ghost text-xs flex items-center gap-1.5 px-2.5 py-1 text-blue-300 hover:text-white"
                >
                  {copiedCommand ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  <span>{copiedCommand ? 'Copied Command' : 'Copy CLI Command'}</span>
                </button>
              </div>

              <div className="bg-black/50 border border-white/10 rounded-xl p-3.5 flex items-center justify-between gap-4 font-mono text-xs text-emerald-400 overflow-x-auto">
                <code>{reproCommand}</code>
              </div>

              <div className="flex items-center justify-between text-xs text-white/40 pt-1">
                <span>
                  Captured from snapshot:{' '}
                  <span className="font-mono text-white/70">{codeVersion || 'Live Workspace Head'}</span>
                </span>
                {exp.project_id && (
                  <button
                    onClick={() => navigate(`/workspace?project=${exp.project_id}`)}
                    className="text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium"
                  >
                    Open Workspace Snapshot <ChevronRight size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ══════════ TAB 2: METRIC CHARTS & CURVES ══════════ */}
        {tab === 'metrics' && (
          <div className="space-y-6">
            {/* Chart Control Toolbar */}
            <div className="glass-card p-5 space-y-4">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-white/50 uppercase tracking-wider flex items-center gap-1 mr-2">
                    <Sliders size={13} className="text-blue-400" /> Chart Controls
                  </span>

                  {/* X-Axis Switcher */}
                  <div className="flex items-center bg-white/[0.04] border border-white/10 rounded-lg p-0.5 text-xs">
                    <button
                      onClick={() => setXAxisMode('step')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                        xAxisMode === 'step' ? 'bg-blue-500 text-white shadow-sm' : 'text-white/50 hover:text-white'
                      }`}
                    >
                      Step
                    </button>
                    <button
                      onClick={() => setXAxisMode('epoch')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                        xAxisMode === 'epoch' ? 'bg-blue-500 text-white shadow-sm' : 'text-white/50 hover:text-white'
                      }`}
                    >
                      Epoch
                    </button>
                    <button
                      onClick={() => setXAxisMode('rel_time')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                        xAxisMode === 'rel_time' ? 'bg-blue-500 text-white shadow-sm' : 'text-white/50 hover:text-white'
                      }`}
                    >
                      Time (s)
                    </button>
                  </div>

                  {/* Y-Axis Scale Switcher */}
                  <div className="flex items-center bg-white/[0.04] border border-white/10 rounded-lg p-0.5 text-xs">
                    <button
                      onClick={() => setYAxisScale('linear')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                        yAxisScale === 'linear' ? 'bg-purple-500 text-white shadow-sm' : 'text-white/50 hover:text-white'
                      }`}
                    >
                      Linear
                    </button>
                    <button
                      onClick={() => setYAxisScale('log')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-all ${
                        yAxisScale === 'log' ? 'bg-purple-500 text-white shadow-sm' : 'text-white/50 hover:text-white'
                      }`}
                    >
                      Log10
                    </button>
                  </div>

                  {/* Layout Switcher */}
                  <div className="flex items-center bg-white/[0.04] border border-white/10 rounded-lg p-0.5 text-xs">
                    <button
                      onClick={() => setChartLayout('overlay')}
                      title="Combined Overlay Chart"
                      className={`p-1.5 rounded-md transition-all ${
                        chartLayout === 'overlay' ? 'bg-white/20 text-white' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      <Maximize2 size={13} />
                    </button>
                    <button
                      onClick={() => setChartLayout('grid')}
                      title="Subplot Grid Cards"
                      className={`p-1.5 rounded-md transition-all ${
                        chartLayout === 'grid' ? 'bg-white/20 text-white' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      <Grid size={13} />
                    </button>
                  </div>
                </div>

                {/* EMA Smoothing Slider */}
                <div className="flex items-center gap-3 w-full md:w-auto bg-white/[0.02] border border-white/10 rounded-xl px-3.5 py-1.5">
                  <span className="text-xs text-white/50 font-medium whitespace-nowrap">
                    EMA Smoothing:
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="0.99"
                    step="0.01"
                    value={smoothingWeight}
                    onChange={(e) => setSmoothingWeight(parseFloat(e.target.value))}
                    className="w-28 accent-blue-500 cursor-pointer h-1.5 bg-white/10 rounded-lg"
                  />
                  <span className="text-xs font-mono font-bold text-blue-400 w-10 text-right">
                    {smoothingWeight.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Metric Selector Pills */}
              <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-white/[0.06]">
                <span className="text-xs text-white/40 font-medium mr-1">Series:</span>
                {Object.keys(history).length === 0 ? (
                  <span className="text-xs text-white/30 font-mono">No metric history recorded yet</span>
                ) : (
                  Object.keys(history).map((metric, idx) => {
                    const isVisible = visibleMetrics.has(metric);
                    const color = CHART_COLORS[idx % CHART_COLORS.length];
                    const stat = metricStats[metric];
                    return (
                      <button
                        key={metric}
                        onClick={() => toggleMetricVisibility(metric)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all border ${
                          isVisible
                            ? 'bg-white/[0.08] text-white border-white/20 shadow-sm'
                            : 'bg-transparent text-white/30 border-white/5 line-through'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: isVisible ? color : 'rgba(255,255,255,0.2)' }}
                        />
                        <span>{metric}</span>
                        {stat && (
                          <span className="text-[10px] text-white/50 ml-1">
                            ({stat.latest < 0.01 ? stat.latest.toExponential(2) : stat.latest.toFixed(3)})
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Layout Mode 1: Combined Overlay Chart */}
            {chartLayout === 'overlay' && (
              <div className="glass-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white/90 flex items-center gap-2">
                    <Activity size={15} className="text-blue-400" />
                    Combined Time-Series Curves
                  </h3>
                  <span className="text-xs font-mono text-white/40">
                    {combinedOverlayData.length} data steps logged
                  </span>
                </div>

                {combinedOverlayData.length === 0 ? (
                  <div className="h-80 flex flex-col items-center justify-center text-white/40 text-xs font-mono gap-2">
                    <Activity size={24} className="text-white/20 animate-pulse" />
                    <span>No active visible metric series data to render</span>
                  </div>
                ) : (
                  <div className="h-96 w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={combinedOverlayData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                        <XAxis
                          dataKey="xKey"
                          stroke="rgba(255,255,255,0.3)"
                          tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }}
                          label={{
                            value: xAxisMode === 'step' ? 'Step' : xAxisMode === 'epoch' ? 'Epoch' : 'Relative Seconds',
                            position: 'insideBottom',
                            offset: -5,
                            fill: 'rgba(255,255,255,0.3)',
                            fontSize: 10
                          }}
                        />
                        <YAxis
                          scale={yAxisScale === 'log' ? 'log' : 'auto'}
                          domain={yAxisScale === 'log' ? ['auto', 'auto'] : ['auto', 'auto']}
                          stroke="rgba(255,255,255,0.3)"
                          tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }}
                        />
                        <Tooltip
                          contentStyle={{
                            background: 'rgba(15, 23, 42, 0.95)',
                            borderColor: 'rgba(255,255,255,0.1)',
                            borderRadius: '0.75rem',
                            fontSize: '12px',
                            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
                          }}
                          formatter={(value: any, name: string) => {
                            const isSmooth = name.endsWith('_smooth');
                            const label = isSmooth ? `${name.replace('_smooth', '')} (EMA)` : name;
                            const num = typeof value === 'number' ? (value < 0.001 ? value.toExponential(3) : value.toFixed(4)) : value;
                            return [num, label];
                          }}
                        />
                        <Legend
                          wrapperStyle={{ paddingTop: 10, fontSize: 12 }}
                          formatter={(value: string) => value.endsWith('_smooth') ? '' : value}
                        />
                        {Object.keys(history).map((metric, i) => {
                          if (!visibleMetrics.has(metric)) return null;
                          const color = CHART_COLORS[i % CHART_COLORS.length];
                          return (
                            <Line
                              key={metric}
                              type="monotone"
                              dataKey={smoothingWeight > 0 ? `${metric}_smooth` : metric}
                              name={metric}
                              stroke={color}
                              strokeWidth={2.5}
                              dot={combinedOverlayData.length <= 20 ? { r: 3, fill: color } : false}
                              activeDot={{ r: 5 }}
                            />
                          );
                        })}
                        {/* Phase 7 — Chart Annotations Reference Lines */}
                        {chartAnnotations.map((ann, aIdx) => (
                          <ReferenceLine
                            key={`ann-${aIdx}`}
                            x={ann.step}
                            stroke="#f59e0b"
                            strokeDasharray="4 4"
                            label={{
                              value: `📌 ${ann.text.length > 25 ? ann.text.slice(0, 25) + '...' : ann.text}`,
                              fill: '#fbbf24',
                              fontSize: 10,
                              position: 'top',
                            }}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}

            {/* Layout Mode 2: Subplot Grid View (1 per metric) */}
            {chartLayout === 'grid' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {Object.keys(history).map((metric, idx) => {
                  if (!visibleMetrics.has(metric)) return null;
                  const color = CHART_COLORS[idx % CHART_COLORS.length];
                  const pts = processedSeries[metric] || [];
                  const stat = metricStats[metric];

                  return (
                    <div key={metric} className="glass-card p-5 space-y-3 flex flex-col justify-between">
                      {/* Metric Header & Stats */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                          <h4 className="font-mono font-semibold text-sm text-white/90">{metric}</h4>
                        </div>
                        {stat && (
                          <span className="text-base font-bold font-mono" style={{ color }}>
                            {stat.latest < 0.001 ? stat.latest.toExponential(3) : stat.latest.toFixed(4)}
                          </span>
                        )}
                      </div>

                      {/* Stat summary strip */}
                      {stat && (
                        <div className="flex items-center justify-between text-[11px] font-mono text-white/40 bg-white/[0.02] border border-white/5 rounded-lg px-3 py-1.5">
                          <span>Min: <span className="text-white/70">{stat.min < 0.01 ? stat.min.toExponential(2) : stat.min.toFixed(4)}</span></span>
                          <span>Max: <span className="text-white/70">{stat.max < 0.01 ? stat.max.toExponential(2) : stat.max.toFixed(4)}</span></span>
                          <span>Points: <span className="text-white/70">{stat.count}</span></span>
                        </div>
                      )}

                      {/* Subplot Canvas */}
                      <div className="h-56 w-full pt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={pts}>
                            <defs>
                              <linearGradient id={`grad_${idx}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                                <stop offset="95%" stopColor={color} stopOpacity={0.0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                            <XAxis dataKey="step" stroke="rgba(255,255,255,0.3)" tick={{ fontSize: 10 }} />
                            <YAxis
                              scale={yAxisScale === 'log' ? 'log' : 'auto'}
                              stroke="rgba(255,255,255,0.3)"
                              tick={{ fontSize: 10 }}
                            />
                            <Tooltip
                              contentStyle={{
                                background: 'rgba(15, 23, 42, 0.95)',
                                borderColor: 'rgba(255,255,255,0.1)',
                                borderRadius: '0.75rem',
                                fontSize: '11px'
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey={smoothingWeight > 0 ? 'smoothed' : 'value'}
                              stroke={color}
                              strokeWidth={2}
                              fillOpacity={1}
                              fill={`url(#grad_${idx})`}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Phase 7 — Chart Annotations Workbench */}
            <div className="glass-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Pin size={15} className="text-amber-400" />
                  <h3 className="text-sm font-semibold text-white/90">Chart Annotations & Step Milestones</h3>
                  <span className="text-xs font-mono text-white/40">({chartAnnotations.length} pinned)</span>
                </div>
                <button
                  onClick={() => setShowAnnForm(!showAnnForm)}
                  className="btn-gradient text-xs px-3 py-1.5 flex items-center gap-1.5"
                >
                  <Pin size={12} /> {showAnnForm ? 'Cancel' : 'Pin Annotation'}
                </button>
              </div>

              {/* Annotation creation form */}
              {showAnnForm && (
                <div className="bg-white/[0.02] border border-amber-500/30 rounded-xl p-4 space-y-3 animate-fade-in">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-mono text-white/50 block mb-1">Target Metric</label>
                      <select
                        value={newAnnMetric}
                        onChange={(e) => setNewAnnMetric(e.target.value)}
                        className="glass-select text-xs py-1.5 px-2.5 w-full font-mono"
                      >
                        {Object.keys(history).length === 0 ? (
                          <option value="loss">loss</option>
                        ) : (
                          Object.keys(history).map(m => (
                            <option key={m} value={m}>{m}</option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-mono text-white/50 block mb-1">Step Number</label>
                      <input
                        type="number"
                        min="0"
                        value={newAnnStep}
                        onChange={(e) => setNewAnnStep(parseInt(e.target.value) || 0)}
                        className="glass-input text-xs py-1.5 px-2.5 w-full font-mono"
                        placeholder="e.g. 250"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-mono text-white/50 block mb-1">Milestone / Observation Text</label>
                      <input
                        type="text"
                        value={newAnnText}
                        onChange={(e) => setNewAnnText(e.target.value)}
                        className="glass-input text-xs py-1.5 px-2.5 w-full"
                        placeholder="e.g. LR reduced by plateau scheduler"
                        onKeyDown={(e) => e.key === 'Enter' && handleAddAnnotation()}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      onClick={() => setShowAnnForm(false)}
                      className="btn-ghost text-xs px-3 py-1"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleAddAnnotation}
                      disabled={savingAnn || !newAnnText.trim()}
                      className="btn-gradient text-xs px-4 py-1 flex items-center gap-1.5"
                    >
                      {savingAnn ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                      Save Annotation
                    </button>
                  </div>
                </div>
              )}

              {/* List of Annotations */}
              {chartAnnotations.length === 0 ? (
                <div className="text-center py-6 text-xs text-white/30 font-mono">
                  No step annotations pinned yet. Pin milestones (learning rate drops, early stopping, gradient spikes) to visualize them on the metric curves.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {chartAnnotations.map((ann, idx) => (
                    <div
                      key={idx}
                      className="bg-white/[0.02] border border-white/10 rounded-xl p-3 flex flex-col justify-between space-y-2 hover:border-amber-500/30 transition-all"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 font-bold">
                            Step {ann.step}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-white/50">
                            {ann.metric_name}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDeleteAnnotation(idx)}
                          className="text-white/30 hover:text-red-400 p-1 transition-colors"
                          title="Remove annotation"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>

                      <p className="text-xs text-white/90 font-medium break-words">{ann.text}</p>

                      <div className="flex items-center justify-between text-[10px] text-white/35 pt-1 border-t border-white/[0.04] font-mono">
                        <span>{ann.author || 'system'}</span>
                        <span>{ann.created_at ? formatDate(ann.created_at) : ''}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}


        {/* ══════════ TAB 3: HYPERPARAMETERS ══════════ */}
        {tab === 'params' && (
          <div className="glass-card p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white/90">Complete Hyperparameter Configuration</h3>
            <pre className="bg-black/50 border border-white/10 rounded-xl p-4 text-xs font-mono text-purple-300 overflow-x-auto">
              {JSON.stringify(hyperparameters, null, 2)}
            </pre>
          </div>
        )}

        {/* ══════════ TAB 4: ENVIRONMENT ══════════ */}
        {tab === 'environment' && (
          <div className="glass-card p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white/90">Captured Environment Snapshot</h3>
            <div className="grid grid-cols-2 gap-4 pb-2">
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-3">
                <span className="text-xs text-white/40 block">Python Version</span>
                <span className="text-sm font-mono font-semibold text-emerald-400">{pythonVersion}</span>
              </div>
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-3">
                <span className="text-xs text-white/40 block">Compute Tier Spec</span>
                <span className="text-sm font-mono font-semibold text-purple-400">{computeTier}</span>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-white/10">
              <table className="glass-table w-full text-xs">
                <thead>
                  <tr className="bg-white/[0.02] border-b border-white/10">
                    <th className="py-2.5 px-4 text-left text-white/50">Package Name</th>
                    <th className="py-2.5 px-4 text-right text-white/50">Installed Version</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {packagesList.map((pkg, i) => (
                    <tr key={i} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-4 font-mono text-emerald-300">{pkg.name}</td>
                      <td className="py-2.5 px-4 font-mono text-right text-white/70">{pkg.version}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ══════════ TAB 5: ARTIFACTS BROWSER (PHASE 4 CORE) ══════════ */}
        {tab === 'artifacts' && (
          <div className="space-y-6">
            {/* Filter & Search Bar */}
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              {/* Category Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {[
                  { id: 'all', label: 'All Artifacts', count: artifactCounts.all },
                  { id: 'model', label: 'Models', count: artifactCounts.model },
                  { id: 'plot', label: 'Plots & Images', count: artifactCounts.plot },
                  { id: 'data', label: 'Data Tables', count: artifactCounts.data },
                  { id: 'log', label: 'Logs & Reports', count: artifactCounts.log },
                ].map((cat) => {
                  const active = artifactCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => setArtifactCategory(cat.id as ArtifactCategory)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                        active
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40 shadow-sm'
                          : 'text-white/50 hover:text-white/80 hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${active ? 'bg-blue-400/20 text-blue-200' : 'bg-white/[0.06] text-white/40'}`}>
                        {cat.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Artifact Search */}
              <div className="relative min-w-[220px]">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
                <input
                  type="text"
                  value={artifactSearch}
                  onChange={(e) => setArtifactSearch(e.target.value)}
                  placeholder="Filter artifact files..."
                  className="glass-input pl-8 pr-2 py-1.5 text-xs w-full"
                />
              </div>
            </div>

            {/* Artifact Cards Grid */}
            {filteredArtifacts.length === 0 ? (
              <div className="glass-card p-12 text-center flex flex-col items-center justify-center gap-2">
                <Package size={28} className="text-white/20" />
                <p className="text-sm font-semibold text-white/60">No artifacts matching filter</p>
                <p className="text-xs text-white/30 font-mono">Outputs saved by training scripts appear here automatically.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredArtifacts.map((art, idx) => {
                  const category = categorizeArtifact(art);
                  const isModel = category === 'model';
                  const isImage = category === 'plot';

                  return (
                    <div
                      key={idx}
                      className="glass-card p-4 border border-white/10 hover:border-blue-500/30 transition-all flex flex-col justify-between gap-4 group"
                    >
                      <div className="flex items-start gap-3">
                        <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 group-hover:scale-105 transition-transform">
                          {isModel && <Cpu size={18} className="text-purple-400" />}
                          {isImage && <ImageIcon size={18} className="text-emerald-400" />}
                          {category === 'data' && <FileSpreadsheet size={18} className="text-blue-400" />}
                          {category === 'log' && <FileText size={18} className="text-amber-400" />}
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-white/90 truncate font-mono">{art.name}</p>
                          <p className="text-[11px] text-white/35 font-mono truncate mt-0.5">{art.path}</p>
                          <div className="flex items-center gap-2 mt-2">
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.04] border border-white/5 text-white/60">
                              {art.size_formatted || (art.size_bytes ? `${(art.size_bytes / 1024).toFixed(1)} KB` : '—')}
                            </span>
                            <span className="text-[10px] uppercase font-semibold text-white/40 tracking-wider">
                              {category}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Card Action Buttons */}
                      <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                        <button
                          onClick={() => handlePreviewArtifact(art)}
                          className="btn-ghost text-xs flex-1 py-1.5 flex items-center justify-center gap-1 hover:bg-blue-500/10 hover:text-blue-300"
                        >
                          <Eye size={12} /> Preview
                        </button>
                        <button
                          onClick={() => handleDownloadArtifact(art)}
                          className="btn-ghost text-xs py-1.5 px-2.5 flex items-center justify-center gap-1 hover:bg-white/10"
                          title="Download File"
                        >
                          <Download size={12} />
                        </button>
                        {isModel && (
                          <button
                            onClick={() => handleOpenRegisterModal(art)}
                            className="btn-gradient text-xs py-1.5 px-3 flex items-center justify-center gap-1 font-semibold"
                            title="Register as Model in Model Registry"
                          >
                            <Sparkles size={12} /> Register
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ══════════ TAB 5: CONSOLE LOGS & STREAMING (PHASE 5) ══════════ */}
        {tab === 'logs' && (
          <div className="space-y-4 animate-fade-in">
            {/* Logs Control & Filter Toolbar */}
            <div className="glass-card p-4 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Left: Stream Status & Search */}
                <div className="flex items-center gap-3 flex-1 flex-wrap">
                  {isRunning ? (
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                      <span>LIVE STREAMING</span>
                      <span className="text-[10px] text-emerald-400/60 font-mono">(1.5s poll)</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/10 text-white/60 text-xs font-mono">
                      <CheckCircle size={13} className="text-blue-400" />
                      <span>Execution Logs</span>
                    </div>
                  )}

                  {/* Search Bar in Logs */}
                  <div className="relative flex-1 min-w-[200px] max-w-md">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Search logs (e.g. loss, epoch, error)..."
                      className="glass-input text-xs pl-8 pr-8 w-full font-mono"
                    />
                    {logSearch && (
                      <button
                        onClick={() => setLogSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  {logSearch && (
                    <span className="text-xs font-mono text-yellow-400/90 bg-yellow-500/10 px-2 py-1 rounded border border-yellow-500/20">
                      {logLines.length} matches found
                    </span>
                  )}
                </div>

                {/* Right: Actions Toolbar */}
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Auto-scroll toggle */}
                  <button
                    onClick={() => setAutoScroll(!autoScroll)}
                    className={`text-xs px-3 py-1.5 rounded-lg border flex items-center gap-1.5 transition-all ${
                      autoScroll
                        ? 'bg-blue-500/20 border-blue-500/40 text-blue-300 font-semibold shadow-sm'
                        : 'bg-white/[0.02] border-white/10 text-white/40 hover:text-white'
                    }`}
                    title="Toggle auto-scrolling to latest log entries"
                  >
                    <ArrowDown size={13} className={autoScroll ? 'animate-bounce' : ''} />
                    <span>Auto-Scroll: {autoScroll ? 'ON' : 'OFF'}</span>
                  </button>

                  {/* Wrap lines toggle */}
                  <button
                    onClick={() => setWrapLines(!wrapLines)}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 transition-all ${
                      wrapLines
                        ? 'bg-white/[0.06] border-white/20 text-white'
                        : 'bg-white/[0.02] border-white/10 text-white/40 hover:text-white'
                    }`}
                    title="Toggle line wrapping"
                  >
                    <WrapText size={13} />
                    <span>Wrap</span>
                  </button>

                  {/* Copy All */}
                  <button
                    onClick={handleCopyLogs}
                    className="btn-ghost text-xs px-2.5 py-1.5 flex items-center gap-1.5"
                    title="Copy full logs to clipboard"
                  >
                    {copiedLogs ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
                  </button>

                  {/* Download Raw Log */}
                  <button
                    onClick={handleDownloadLogs}
                    className="btn-ghost text-xs px-2.5 py-1.5 flex items-center gap-1.5"
                    title="Download raw log as .txt"
                  >
                    <FileDown size={13} />
                    <span>Download</span>
                  </button>

                  {/* Manual Refresh */}
                  <button
                    onClick={() => fetchLogs()}
                    disabled={logLoading}
                    className="p-1.5 rounded-lg border border-white/10 bg-white/[0.02] hover:bg-white/10 text-white/60 hover:text-white"
                    title="Refresh Logs"
                  >
                    <RefreshCw size={13} className={logLoading ? 'animate-spin text-blue-400' : ''} />
                  </button>
                </div>
              </div>

              {/* Log Level Quick Filter Tabs */}
              <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06] overflow-x-auto">
                <span className="text-[11px] font-semibold uppercase text-white/40 tracking-wider flex items-center gap-1 shrink-0 mr-1">
                  <ListFilter size={11} /> Level:
                </span>

                {(
                  [
                    { key: 'all', label: 'All Logs', count: logStats.total },
                    { key: 'error', label: 'Errors', count: logStats.errors, color: 'text-red-400 border-red-500/30' },
                    { key: 'warn', label: 'Warnings', count: logStats.warnings, color: 'text-amber-400 border-amber-500/30' },
                    { key: 'metric', label: 'Metrics & Epochs', count: logStats.metrics, color: 'text-emerald-400 border-emerald-500/30' },
                    { key: 'info', label: 'Info' },
                  ] as const
                ).map((lvl) => {
                  const active = logLevelFilter === lvl.key;
                  return (
                    <button
                      key={lvl.key}
                      onClick={() => setLogLevelFilter(lvl.key)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono transition-all flex items-center gap-1.5 shrink-0 border ${
                        active
                          ? 'bg-blue-500/20 text-blue-300 border-blue-500/40 shadow-sm font-semibold'
                          : 'bg-white/[0.02] border-white/10 text-white/50 hover:text-white/80'
                      }`}
                    >
                      <span>{lvl.label}</span>
                      {lvl.count !== undefined && lvl.count > 0 && (
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                            active
                              ? 'bg-blue-400/20 text-blue-200'
                              : lvl.key === 'error'
                              ? 'bg-red-500/20 text-red-300'
                              : lvl.key === 'warn'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-white/[0.06] text-white/40'
                          }`}
                        >
                          {lvl.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dark IDE Style Terminal Box */}
            <div className="bg-[#090d16] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
              {/* Terminal Window Header */}
              <div className="bg-[#0f172a]/90 border-b border-slate-800/80 px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 mr-2">
                    <span className="w-3 h-3 rounded-full bg-red-500/80 inline-block" />
                    <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block" />
                    <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block" />
                  </div>
                  <Terminal size={13} className="text-slate-400" />
                  <span className="text-xs font-mono text-slate-300 font-semibold truncate max-w-md">
                    run_console — {entryPoint} (ID: {id})
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-mono text-slate-500">
                    {logLines.length} lines rendered
                  </span>
                  {isRunning && (
                    <span className="flex items-center gap-1 text-[11px] font-mono text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      STREAM ACTIVE
                    </span>
                  )}
                </div>
              </div>

              {/* Scrollable Terminal Output Body */}
              <div
                ref={logContainerRef}
                className="p-4 font-mono text-xs max-h-[640px] overflow-y-auto space-y-0.5 select-text"
                style={{ scrollBehavior: autoScroll ? 'smooth' : 'auto' }}
              >
                {logLoading && logLines.length === 0 ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
                    <div className="w-6 h-6 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                    <span className="text-xs">Loading execution logs...</span>
                  </div>
                ) : logLines.length === 0 ? (
                  <div className="py-16 text-center text-slate-500 space-y-2">
                    <Terminal size={24} className="mx-auto text-slate-600" />
                    <p className="text-xs">No matching console output found.</p>
                    {logSearch && (
                      <button
                        onClick={() => setLogSearch('')}
                        className="text-xs text-blue-400 underline hover:text-blue-300"
                      >
                        Clear search query
                      </button>
                    )}
                  </div>
                ) : (
                  logLines.map((line, idx) => {
                    const isErr = line.level === 'error';
                    const isWarn = line.level === 'warn';
                    const isMetric = line.level === 'metric';

                    // Highlight matching search terms inside content
                    let renderedContent: React.ReactNode = line.content;
                    if (logSearch.trim()) {
                      const regex = new RegExp(`(${logSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
                      const parts = line.content.split(regex);
                      renderedContent = parts.map((part, pIdx) =>
                        part.toLowerCase() === logSearch.toLowerCase() ? (
                          <mark key={pIdx} className="bg-yellow-400/40 text-yellow-200 px-0.5 rounded font-bold">
                            {part}
                          </mark>
                        ) : (
                          part
                        )
                      );
                    }

                    const lineComments = logComments.filter(c => c.line_number === line.line_number);
                    const isCommenting = activeCommentLine === line.line_number;

                    return (
                      <div key={idx} className="flex flex-col space-y-1">
                        <div
                          className={`flex items-start gap-2 py-0.5 px-2 rounded transition-colors group ${
                            isErr
                              ? 'bg-red-950/30 border-l-2 border-red-500 text-red-200'
                              : isWarn
                              ? 'bg-amber-950/20 border-l-2 border-amber-500 text-amber-200'
                              : isMetric
                              ? 'bg-emerald-950/15 border-l-2 border-emerald-500/60 text-emerald-200'
                              : 'hover:bg-slate-800/40 text-slate-300'
                          }`}
                        >
                          {/* Line number */}
                          <span className="text-slate-600 select-none w-8 text-right shrink-0 text-[11px] group-hover:text-slate-400">
                            {line.line_number}
                          </span>

                          {/* Optional Level Indicator Tag */}
                          {isErr && (
                            <span className="px-1 py-0.2 rounded text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/30 shrink-0">
                              ERR
                            </span>
                          )}
                          {isWarn && (
                            <span className="px-1 py-0.2 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                              WARN
                            </span>
                          )}
                          {isMetric && (
                            <span className="px-1 py-0.2 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                              METRIC
                            </span>
                          )}

                          {/* Line Text Content */}
                          <span
                            className={`flex-1 ${
                              wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre overflow-x-auto'
                            } ${isErr ? 'font-semibold' : ''}`}
                          >
                            {renderedContent}
                          </span>

                          {/* Phase 7 — Line Comment Trigger & Indicator */}
                          <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => {
                                setActiveCommentLine(isCommenting ? null : line.line_number);
                                setNewLogCommentText('');
                              }}
                              className={`p-1 rounded text-xs transition-colors flex items-center gap-1 ${
                                lineComments.length > 0
                                  ? 'text-blue-400 bg-blue-500/10'
                                  : 'text-slate-500 hover:text-blue-300 hover:bg-slate-800'
                              }`}
                              title="Add comment to this log line"
                            >
                              <MessageSquare size={11} />
                              {lineComments.length > 0 && (
                                <span className="text-[10px] font-bold font-mono">{lineComments.length}</span>
                              )}
                            </button>
                          </div>
                          {lineComments.length > 0 && !isCommenting && (
                            <span
                              onClick={() => setActiveCommentLine(line.line_number)}
                              className="text-[10px] font-mono text-blue-400/90 bg-blue-500/10 border border-blue-500/20 px-1.5 py-0.2 rounded cursor-pointer shrink-0 ml-auto group-hover:hidden"
                            >
                              💬 {lineComments.length}
                            </span>
                          )}
                        </div>

                        {/* Inline Comments & Reply Box */}
                        {(isCommenting || lineComments.length > 0) && isCommenting && (
                          <div className="ml-10 mr-4 my-1.5 p-3 rounded-xl bg-slate-900 border border-blue-500/30 shadow-lg space-y-2 text-xs font-sans">
                            <div className="flex items-center justify-between text-[11px] text-blue-300 font-mono pb-1 border-b border-slate-800">
                              <span>💬 Comments on Line #{line.line_number}</span>
                              <button
                                onClick={() => setActiveCommentLine(null)}
                                className="text-slate-400 hover:text-white"
                              >
                                <X size={12} />
                              </button>
                            </div>

                            {/* Existing Comments on this Line */}
                            {lineComments.length > 0 && (
                              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                {lineComments.map((c, cIdx) => (
                                  <div key={cIdx} className="bg-slate-800/70 rounded-lg p-2 space-y-0.5 border border-slate-700/50">
                                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                                      <span className="text-blue-300 font-medium">{c.author || 'user'}</span>
                                      <span>{c.created_at ? formatDate(c.created_at) : ''}</span>
                                    </div>
                                    <p className="text-xs text-slate-200">{c.text}</p>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Add Comment Input */}
                            <div className="flex gap-2 pt-1">
                              <input
                                type="text"
                                value={newLogCommentText}
                                onChange={(e) => setNewLogCommentText(e.target.value)}
                                placeholder="Add an observation or question about this line..."
                                className="glass-input text-xs py-1 px-2.5 flex-1"
                                onKeyDown={(e) => e.key === 'Enter' && handleAddLogComment(line.line_number, line.content)}
                              />
                              <button
                                onClick={() => handleAddLogComment(line.line_number, line.content)}
                                disabled={savingLogComment || !newLogCommentText.trim()}
                                className="btn-gradient text-xs px-3 py-1 flex items-center gap-1 shrink-0"
                              >
                                {savingLogComment ? <RefreshCw size={11} className="animate-spin" /> : <Check size={11} />}
                                Comment
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                {/* Scroll Anchor */}
                <div ref={terminalEndRef} />
              </div>

              {/* Terminal Bottom Controls */}
              <div className="bg-[#0f172a]/90 border-t border-slate-800/80 px-4 py-2 flex items-center justify-between text-xs text-slate-400 font-mono">
                <div className="flex items-center gap-3">
                  <span>
                    Status: <strong className="text-slate-200">{exp.status}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Exit Code: <strong className={exp.exit_code === 0 ? 'text-emerald-400' : exp.exit_code ? 'text-red-400' : 'text-slate-400'}>
                      {exp.exit_code !== undefined && exp.exit_code !== null ? exp.exit_code : '—'}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      if (logContainerRef.current) logContainerRef.current.scrollTop = 0;
                    }}
                    className="hover:text-slate-200 flex items-center gap-1 text-[11px]"
                  >
                    <ArrowUp size={12} /> Top
                  </button>
                  <button
                    onClick={() => {
                      if (terminalEndRef.current) terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="hover:text-slate-200 flex items-center gap-1 text-[11px]"
                  >
                    <ArrowDown size={12} /> Bottom
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ══════════ TAB 6: NOTES & HYPOTHESES ══════════ */}
        {tab === 'notes' && (
          <div className="space-y-6">
            {/* Card 1: Structured Pre-Run Hypothesis & Target Predictions */}
            <div className="glass-card p-6 space-y-5 border border-purple-500/20 shadow-xl">
              <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <Lightbulb size={18} className="text-purple-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-white/90">Pre-Run Hypothesis &amp; Expected Targets</h3>
                    <p className="text-xs text-white/40">Record pre-training expectations and evaluate actual metric outcomes</p>
                  </div>
                </div>
                {hypothesis?.updated_at && (
                  <span className="text-[10px] font-mono text-purple-300/70 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                    Saved {formatDate(hypothesis.updated_at)}
                  </span>
                )}
              </div>

              {/* Expected vs Actual Comparison Matrix */}
              {hypMetricsList.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-white/70 uppercase tracking-wider font-mono">
                    Target vs Actual Evaluation
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-white/10">
                    <table className="glass-table w-full text-xs font-mono">
                      <thead>
                        <tr className="bg-white/[0.02] border-b border-white/10 text-white/50">
                          <th className="py-2.5 px-3 text-left">Metric</th>
                          <th className="py-2.5 px-3 text-left">Target / Expected</th>
                          <th className="py-2.5 px-3 text-left">Actual Recorded</th>
                          <th className="py-2.5 px-3 text-left">Outcome Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {hypMetricsList.map((m, mIdx) => {
                          const targetNum = parseFloat(m.val);
                          const actual = metrics[m.key];
                          const actualNum = typeof actual === 'number' ? actual : typeof actual?.last === 'number' ? actual.last : null;

                          let statusBadge = (
                            <span className="text-white/40 italic">Pending run data</span>
                          );

                          if (actualNum !== null && !isNaN(targetNum)) {
                            // If metric looks like loss or error (lower is better) vs accuracy (higher is better)
                            const isLowerBetter = m.key.toLowerCase().includes('loss') || m.key.toLowerCase().includes('err') || m.key.toLowerCase().includes('mse');
                            const isMet = isLowerBetter ? actualNum <= targetNum : actualNum >= targetNum;

                            statusBadge = isMet ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                                <Check size={11} /> Target Met ({actualNum.toFixed(4)})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-400 bg-red-500/10 border border-red-500/30 px-2 py-0.5 rounded-full">
                                <X size={11} /> Missed Target ({actualNum.toFixed(4)})
                              </span>
                            );
                          } else if (actualNum !== null) {
                            statusBadge = (
                              <span className="text-white/80">{actualNum.toFixed(4)}</span>
                            );
                          }

                          return (
                            <tr key={mIdx} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 px-3 font-semibold text-white/90">{m.key}</td>
                              <td className="py-2.5 px-3 text-purple-300 font-bold">{m.val}</td>
                              <td className="py-2.5 px-3 text-white/70">{actualNum !== null ? actualNum.toFixed(4) : '—'}</td>
                              <td className="py-2.5 px-3">{statusBadge}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Hypothesis Form */}
              <div className="space-y-4 pt-2">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-white/70 block mb-1">
                      Reasoning &amp; Theoretical Basis
                    </label>
                    <textarea
                      value={hypReasoning}
                      onChange={(e) => setHypReasoning(e.target.value)}
                      placeholder="e.g. Switching to AdamW optimizer with cosine warmup should prevent gradient explosion in transformer attention heads..."
                      rows={3}
                      className="glass-input text-xs w-full p-2.5"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-white/70 block mb-1">
                      Anticipated Outcome &amp; Milestone
                    </label>
                    <textarea
                      value={hypOutcome}
                      onChange={(e) => setHypOutcome(e.target.value)}
                      placeholder="e.g. Convergence achieved within 15 epochs; validation loss below 0.28..."
                      rows={3}
                      className="glass-input text-xs w-full p-2.5"
                    />
                  </div>
                </div>

                {/* Target Metric Key-Value Inputs */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-white/70 block">
                    Target Metric Thresholds
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newHypMetricKey}
                      onChange={(e) => setNewHypMetricKey(e.target.value)}
                      placeholder="Metric (e.g. val_loss)"
                      className="glass-input text-xs py-1 px-2.5 w-36 font-mono"
                    />
                    <input
                      type="text"
                      value={newHypMetricVal}
                      onChange={(e) => setNewHypMetricVal(e.target.value)}
                      placeholder="Target (e.g. 0.25)"
                      className="glass-input text-xs py-1 px-2.5 w-28 font-mono"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newHypMetricKey.trim() && newHypMetricVal.trim()) {
                          setHypMetricsList(prev => [...prev, { key: newHypMetricKey.trim(), val: newHypMetricVal.trim() }]);
                          setNewHypMetricKey('');
                          setNewHypMetricVal('');
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (newHypMetricKey.trim() && newHypMetricVal.trim()) {
                          setHypMetricsList(prev => [...prev, { key: newHypMetricKey.trim(), val: newHypMetricVal.trim() }]);
                          setNewHypMetricKey('');
                          setNewHypMetricVal('');
                        }
                      }}
                      className="btn-ghost text-xs px-3 py-1 flex items-center gap-1 text-purple-300 hover:text-white"
                    >
                      + Add Metric
                    </button>

                    {/* Chips for configured metric thresholds */}
                    <div className="flex flex-wrap gap-1.5 ml-2">
                      {hypMetricsList.map((m, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-mono bg-purple-500/15 border border-purple-500/30 text-purple-200"
                        >
                          <span>{m.key}: <strong>{m.val}</strong></span>
                          <button
                            onClick={() => setHypMetricsList(prev => prev.filter((_, i) => i !== idx))}
                            className="text-purple-400 hover:text-red-400"
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2 border-t border-white/[0.04]">
                  <button
                    onClick={handleSaveHypothesis}
                    disabled={savingHypothesis}
                    className="btn-gradient text-xs px-4 py-1.5 flex items-center gap-1.5 shadow-lg"
                  >
                    {savingHypothesis ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                    Save Hypothesis &amp; Target Metrics
                  </button>
                </div>
              </div>
            </div>

            {/* Card 2: Collaborative Run Notes & Hypotheses Thread */}
            <div className="glass-card p-6 space-y-5">
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <MessageSquare size={16} className="text-blue-400" />
                  <h3 className="text-sm font-semibold text-white/90">Collaborative Notes &amp; Observations</h3>
                  <span className="text-xs font-mono text-white/40">({notes.length} total)</span>
                </div>

                {/* Filter Pills */}
                <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-lg text-xs font-mono">
                  <button
                    onClick={() => setNotesFilter('all')}
                    className={`px-2.5 py-1 rounded-md transition-all ${
                      notesFilter === 'all' ? 'bg-white/20 text-white font-bold' : 'text-white/40 hover:text-white'
                    }`}
                  >
                    All ({notes.length})
                  </button>
                  <button
                    onClick={() => setNotesFilter('note')}
                    className={`px-2.5 py-1 rounded-md transition-all ${
                      notesFilter === 'note' ? 'bg-blue-500/30 text-blue-300 font-bold' : 'text-white/40 hover:text-white'
                    }`}
                  >
                    Observations ({notes.filter(n => n.type !== 'hypothesis').length})
                  </button>
                  <button
                    onClick={() => setNotesFilter('hypothesis')}
                    className={`px-2.5 py-1 rounded-md transition-all ${
                      notesFilter === 'hypothesis' ? 'bg-purple-500/30 text-purple-300 font-bold' : 'text-white/40 hover:text-white'
                    }`}
                  >
                    Hypotheses ({notes.filter(n => n.type === 'hypothesis').length})
                  </button>
                </div>
              </div>

              {/* Note Creation Form with Type Selector */}
              <div className="space-y-3 bg-white/[0.02] border border-white/10 rounded-xl p-4">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-white/50 uppercase mr-1">Note Type:</span>
                  <button
                    type="button"
                    onClick={() => setNoteType('note')}
                    className={`px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-all ${
                      noteType === 'note'
                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40 font-semibold'
                        : 'bg-white/[0.04] text-white/40 border border-transparent hover:text-white'
                    }`}
                  >
                    <MessageSquare size={12} /> Observation
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteType('hypothesis')}
                    className={`px-3 py-1 rounded-lg text-xs flex items-center gap-1.5 transition-all ${
                      noteType === 'hypothesis'
                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 font-semibold'
                        : 'bg-white/[0.04] text-white/40 border border-transparent hover:text-white'
                    }`}
                  >
                    <Lightbulb size={12} /> Working Hypothesis
                  </button>
                </div>

                <div className="flex gap-3">
                  <input
                    type="text"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder={
                      noteType === 'hypothesis'
                        ? 'State your working hypothesis (e.g. "Decreasing batch size to 16 will improve validation generalization")...'
                        : 'Add an observation, bug finding, or training checkpoint note...'
                    }
                    className="glass-input text-xs flex-1"
                    onKeyDown={(e) => e.key === 'Enter' && handleAddNote()}
                  />
                  <button
                    onClick={handleAddNote}
                    disabled={addingNote || !newNote.trim()}
                    className="btn-gradient text-xs px-4 shrink-0 flex items-center gap-1.5"
                  >
                    {addingNote ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                    Add {noteType === 'hypothesis' ? 'Hypothesis' : 'Note'}
                  </button>
                </div>
              </div>

              {/* Notes List */}
              <div className="space-y-3">
                {notes.filter(n => notesFilter === 'all' || (notesFilter === 'hypothesis' ? n.type === 'hypothesis' : n.type !== 'hypothesis')).length === 0 ? (
                  <div className="text-center py-8 text-xs text-white/30 font-mono">
                    No {notesFilter !== 'all' ? notesFilter : ''} notes recorded yet.
                  </div>
                ) : (
                  notes
                    .filter(n => notesFilter === 'all' || (notesFilter === 'hypothesis' ? n.type === 'hypothesis' : n.type !== 'hypothesis'))
                    .map((n, i) => {
                      const isHyp = n.type === 'hypothesis';
                      return (
                        <div
                          key={i}
                          className={`border rounded-xl p-4 space-y-2 transition-all hover:bg-white/[0.03] ${
                            isHyp
                              ? 'bg-purple-950/10 border-purple-500/30'
                              : 'bg-white/[0.02] border-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              {isHyp ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                                  <Lightbulb size={10} /> HYPOTHESIS
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40">
                                  <MessageSquare size={10} /> OBSERVATION
                                </span>
                              )}
                              <span className="text-[11px] font-mono text-white/60 font-semibold">{n.author || 'user'}</span>
                            </div>

                            <div className="flex items-center gap-3 text-[10px] text-white/40 font-mono">
                              <span>{formatDate(n.created_at)}</span>
                              <button
                                onClick={() => handleDeleteNote(i)}
                                className="text-white/30 hover:text-red-400 p-1 transition-colors"
                                title="Delete note"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <p className="text-xs text-white/90 leading-relaxed font-sans">{n.text}</p>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          </div>
        )}


        {/* ══════════ TAB 7: REPRODUCE ══════════ */}
        {tab === 'reproduce' && (
          <div className="glass-card p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white/90">1-Click Reproducibility</h3>
            <div className="bg-black/50 border border-white/10 rounded-xl p-4 font-mono text-xs text-emerald-400 space-y-2">
              <p className="text-white/40"># Run in workspace terminal:</p>
              <code>{reproCommand}</code>
            </div>
          </div>
        )}
      </div>

      {/* Lightbox / Preview Modal */}
      {previewArtifact && (
        <Modal
          isOpen={Boolean(previewArtifact)}
          onClose={() => setPreviewArtifact(null)}
          title={`Preview: ${previewArtifact.name}`}
        >
          <div className="space-y-4 max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between text-xs text-white/40 font-mono border-b border-white/10 pb-2">
              <span>Path: {previewArtifact.path}</span>
              <span>{previewArtifact.size_formatted}</span>
            </div>

            {previewLoading ? (
              <div className="h-64 flex flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
                <p className="text-xs text-white/40 font-mono">Loading preview content...</p>
              </div>
            ) : previewData?.type === 'image' ? (
              <div className="flex items-center justify-center p-4 bg-black/40 rounded-xl border border-white/10">
                <img
                  src={previewData.content}
                  alt={previewArtifact.name}
                  className="max-h-[60vh] max-w-full object-contain rounded-lg shadow-2xl"
                />
              </div>
            ) : previewData?.type === 'csv' ? (
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="glass-table w-full text-xs font-mono">
                  <tbody>
                    {previewData.content.split('\n').map((line: string, i: number) => (
                      <tr key={i} className={i === 0 ? 'bg-white/[0.04] font-semibold text-white/90' : 'hover:bg-white/[0.02]'}>
                        {line.split(',').map((cell: string, ci: number) => (
                          <td key={ci} className="py-1.5 px-3 border-r border-white/5 last:border-0 truncate max-w-xs">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <pre className="bg-black/50 border border-white/10 rounded-xl p-4 text-xs font-mono text-white/80 overflow-x-auto max-h-96">
                {previewData?.content || 'No preview available.'}
              </pre>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => handleDownloadArtifact(previewArtifact)}
                className="btn-gradient text-xs flex items-center gap-1.5"
              >
                <Download size={13} /> Download File
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Register as Model Modal */}
      {showRegisterModal && registerTargetArtifact && (
        <Modal
          isOpen={showRegisterModal}
          onClose={() => setShowRegisterModal(false)}
          title={`Register as Model: ${registerTargetArtifact.name}`}
        >
          <form onSubmit={handleSubmitRegisterModel} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                Model Name in Registry *
              </label>
              <input
                type="text"
                value={registerModelName}
                onChange={(e) => setRegisterModelName(e.target.value)}
                placeholder="e.g. resnet50-classifier"
                className="glass-input text-sm w-full font-mono"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Framework
                </label>
                <select
                  value={registerFramework}
                  onChange={(e) => setRegisterFramework(e.target.value)}
                  className="glass-select text-sm w-full font-mono"
                >
                  <option value="pytorch">PyTorch</option>
                  <option value="onnx">ONNX</option>
                  <option value="tensorflow">TensorFlow</option>
                  <option value="sklearn">Scikit-Learn</option>
                  <option value="xgboost">XGBoost</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                  Source Artifact
                </label>
                <input
                  type="text"
                  disabled
                  value={registerTargetArtifact.name}
                  className="glass-input text-sm w-full font-mono text-white/40 cursor-not-allowed"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/60 mb-2 uppercase tracking-wider">
                Description
              </label>
              <textarea
                value={registerDescription}
                onChange={(e) => setRegisterDescription(e.target.value)}
                className="glass-input text-sm w-full min-h-[70px] resize-none"
                placeholder="Model version release notes or description..."
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="btn-ghost text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={registering}
                className="btn-gradient text-sm flex items-center gap-1.5 shadow-lg shadow-blue-500/20"
              >
                <Sparkles size={14} />
                {registering ? 'Promoting to Registry...' : 'Register Version'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <SdkQuickstartModal
        isOpen={showSdkModal}
        onClose={() => setShowSdkModal(false)}
        projectId={exp?.project_id || ''}
        runId={id}
      />
    </div>
  );
}
