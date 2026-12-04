import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell, Check, Trash2, Filter, Sparkles, Rocket,
  Zap, RotateCcw, Box, CheckCircle, AlertTriangle,
  Flame, ExternalLink, ArrowRight, Settings, Send,
  Sliders, Shield, Mail, MessageSquare, CheckSquare,
} from 'lucide-react';
import Header from '../components/layout/Header';
import { notificationsAPI } from '../services/api';
import toast from 'react-hot-toast';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'training' | 'deployment' | 'drift' | 'retraining' | 'registry' | 'system';
  severity: 'info' | 'success' | 'warning' | 'critical';
  read: boolean;
  link?: string;
  action_label?: string;
  created_at: string;
}

const CATEGORY_TABS = [
  { id: 'all', label: 'All Events', icon: Bell },
  { id: 'unread', label: 'Unread Only', icon: CheckSquare },
  { id: 'training', label: 'Training Finished', icon: Sparkles },
  { id: 'deployment', label: 'Deployments', icon: Rocket },
  { id: 'drift', label: 'Data Drift', icon: Zap },
  { id: 'retraining', label: 'Retraining', icon: RotateCcw },
  { id: 'registry', label: 'Model Registry', icon: Box },
];

export default function Notifications() {
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeSeverity, setActiveSeverity] = useState('all');
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  // Settings
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<any>({
    in_app_enabled: true,
    email_enabled: true,
    slack_webhook_enabled: false,
    slack_webhook_url: '',
    notify_training_finished: true,
    notify_deployment_failed: true,
    notify_drift_detected: true,
    notify_retraining_completed: true,
    notify_model_promoted: true,
  });

  // ── Load notifications ───────────────────────────────────────────────────
  const loadNotifications = useCallback(async () => {
    try {
      const params: any = {};
      if (activeCategory === 'unread') {
        params.unread_only = true;
      } else if (activeCategory !== 'all') {
        params.category = activeCategory;
      }
      if (activeSeverity !== 'all') {
        params.severity = activeSeverity;
      }

      const [listRes, countRes, setRes] = await Promise.all([
        notificationsAPI.getAll(params),
        notificationsAPI.getUnreadCount(),
        notificationsAPI.getSettings(),
      ]);

      setNotifications(listRes.data);
      setUnreadCount(countRes.data.unread_count);
      setSettings(setRes.data);
    } catch {
      toast.error('Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [activeCategory, activeSeverity]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  // ── Actions ──────────────────────────────────────────────────────────────
  const handleMarkAsRead = async (id: string) => {
    try {
      await notificationsAPI.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      toast.success('Marked as read');
    } catch {}
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsAPI.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
      toast.success('All notifications marked as read');
    } catch {}
  };

  const handleDelete = async (id: string) => {
    try {
      await notificationsAPI.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      toast.success('Notification removed');
    } catch {}
  };

  const handleClearAll = async () => {
    try {
      await notificationsAPI.clearAll();
      setNotifications([]);
      setUnreadCount(0);
      toast.success('Cleared all notifications');
    } catch {}
  };

  const handleTriggerTest = async (eventType: string) => {
    try {
      const { data } = await notificationsAPI.triggerTest(eventType);
      toast.success(data.message || 'Notification fired!');
      await loadNotifications();
    } catch {
      toast.error('Failed to fire test notification');
    }
  };

  const handleSaveSettings = async () => {
    try {
      await notificationsAPI.updateSettings(settings);
      toast.success('Notification preferences saved');
      setShowSettings(false);
    } catch {
      toast.error('Failed to save settings');
    }
  };

  const getCategoryBadge = (category: string) => {
    switch (category) {
      case 'training':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-300 border border-blue-500/30 flex items-center gap-1">
            <Sparkles size={10} /> Training
          </span>
        );
      case 'deployment':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-purple-500/15 text-purple-300 border border-purple-500/30 flex items-center gap-1">
            <Rocket size={10} /> Deployment
          </span>
        );
      case 'drift':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1">
            <Zap size={10} /> Data Drift
          </span>
        );
      case 'retraining':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
            <RotateCcw size={10} /> Retraining
          </span>
        );
      case 'registry':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
            <Box size={10} /> Registry
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-white/10 text-white/60">
            System
          </span>
        );
    }
  };

  const getSeverityPill = (severity: string) => {
    switch (severity) {
      case 'critical':
        return <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase font-mono bg-red-500/20 text-red-300">Critical</span>;
      case 'warning':
        return <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase font-mono bg-amber-500/20 text-amber-300">Warning</span>;
      case 'success':
        return <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase font-mono bg-emerald-500/20 text-emerald-300">Success</span>;
      default:
        return <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase font-mono bg-blue-500/20 text-blue-300">Info</span>;
    }
  };

  if (loading) {
    return (
      <div>
        <Header title="Notification Center" />
        <div className="flex items-center justify-center h-96">
          <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="pb-16">
      <Header
        title="Notification Center"
        subtitle="Real-time alerts and activity stream across training, deployments, data drift & model promotions"
      />

      <div className="p-8 space-y-6 animate-fade-in max-w-[1500px] mx-auto">

        {/* ── Test Notification Emitter Banner ── */}
        <div className="glass-card p-5 border border-blue-500/20 bg-gradient-to-r from-blue-500/[0.04] via-purple-500/[0.03] to-transparent">
          <div className="flex items-center justify-between flex-wrap gap-4 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/25 text-blue-400">
                <Send size={15} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white/90">Event Notification Emitter Simulator</h3>
                <p className="text-[11px] text-white/40">Test trigger any of the 5 canonical MLOps lifecycle notification events on demand</p>
              </div>
            </div>

            <button
              onClick={() => setShowSettings(!showSettings)}
              className="btn-ghost text-xs flex items-center gap-1.5 text-white/60 hover:text-white"
            >
              <Settings size={13} />
              Channel Routing Preferences
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {[
              { id: 'training_finished', label: '🎓 Training Finished', desc: 'Accuracy & duration metric report', color: 'hover:border-blue-500/40' },
              { id: 'deployment_failed', label: '🚨 Deployment Failed', desc: 'Liveness check failure & exit code', color: 'hover:border-red-500/40' },
              { id: 'drift_detected', label: '⚠️ Drift Detected', desc: 'High PSI covariate shift warning', color: 'hover:border-amber-500/40' },
              { id: 'retraining_completed', label: '🔄 Retraining Done', desc: 'Challenger accuracy delta boost', color: 'hover:border-emerald-500/40' },
              { id: 'model_promoted', label: '🏆 Model Promoted', desc: 'Production release & rollback enabled', color: 'hover:border-purple-500/40' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => handleTriggerTest(t.id)}
                className={`p-3 rounded-xl text-left bg-black/20 border border-white/[0.06] hover:bg-white/[0.04] transition-all ${t.color}`}
              >
                <span className="text-xs font-bold text-white/90 block mb-0.5">{t.label}</span>
                <span className="text-[10px] text-white/30 block leading-tight">{t.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Settings Drawer / Panel ── */}
        {showSettings && (
          <div className="glass-card p-6 border border-white/10 space-y-5 animate-fade-in max-w-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Sliders size={16} className="text-blue-400" />
                <h3 className="text-sm font-bold text-white/90">Notification Routing &amp; Channels</h3>
              </div>
              <button onClick={() => setShowSettings(false)} className="text-white/40 hover:text-white">
                <Check size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { key: 'in_app_enabled', label: 'In-App Bell', icon: Bell },
                  { key: 'email_enabled', label: 'Email Alerts', icon: Mail },
                  { key: 'slack_webhook_enabled', label: 'Slack Webhook', icon: MessageSquare },
                ].map((ch) => (
                  <div key={ch.key} className="p-3 rounded-xl bg-black/20 border border-white/[0.05] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ch.icon size={14} className="text-white/40" />
                      <span className="text-xs font-medium text-white/80">{ch.label}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings[ch.key]}
                      onChange={(e) => setSettings({ ...settings, [ch.key]: e.target.checked })}
                      className="w-4 h-4 accent-blue-500 cursor-pointer"
                    />
                  </div>
                ))}
              </div>

              {settings.slack_webhook_enabled && (
                <div>
                  <label className="text-xs text-white/50 block mb-1">Slack Incoming Webhook URL</label>
                  <input
                    type="text"
                    placeholder="https://hooks.slack.com/services/..."
                    value={settings.slack_webhook_url || ''}
                    onChange={(e) => setSettings({ ...settings, slack_webhook_url: e.target.value })}
                    className="glass-input w-full text-xs font-mono"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-white/[0.06]">
              <button onClick={() => setShowSettings(false)} className="btn-ghost text-xs">Cancel</button>
              <button onClick={handleSaveSettings} className="btn-gradient text-xs px-5 py-2 font-bold">
                Save Preferences
              </button>
            </div>
          </div>
        )}

        {/* ── Category Filter Bar & Bulk Actions ── */}
        <div className="flex items-center justify-between flex-wrap gap-4 border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {CATEGORY_TABS.map((tab) => {
              const isSel = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveCategory(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all border ${
                    isSel
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/40 shadow-md shadow-blue-500/10'
                      : 'bg-white/[0.02] text-white/45 border-white/[0.05] hover:bg-white/[0.05] hover:text-white/70'
                  }`}
                >
                  <tab.icon size={12} />
                  {tab.label}
                  {tab.id === 'unread' && unreadCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-blue-500 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="btn-ghost text-xs flex items-center gap-1.5 text-blue-300 border-blue-500/20 hover:bg-blue-500/10"
              >
                <Check size={12} /> Mark All Read
              </button>
            )}
            {notifications.length > 0 && (
              <button
                onClick={handleClearAll}
                className="btn-ghost text-xs flex items-center gap-1.5 text-red-300/80 border-red-500/20 hover:bg-red-500/10"
              >
                <Trash2 size={12} /> Clear All
              </button>
            )}
          </div>
        </div>

        {/* ── Notification Items Stream ── */}
        <div className="space-y-3">
          {notifications.length === 0 ? (
            <div className="glass-card p-16 text-center space-y-3">
              <Bell size={32} className="text-white/15 mx-auto" />
              <p className="text-sm font-semibold text-white/40">No notifications in this view</p>
              <p className="text-xs text-white/20">Click any of the simulator presets above to trigger real-time events</p>
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`glass-card p-5 border transition-all flex items-start justify-between flex-wrap gap-4 ${
                  !n.read
                    ? 'border-blue-500/30 bg-gradient-to-r from-blue-500/[0.04] to-transparent shadow-lg shadow-blue-500/5'
                    : 'border-white/[0.06] opacity-80 hover:opacity-100'
                }`}
              >
                <div className="flex items-start gap-3.5 flex-1 min-w-[280px]">
                  <div className="mt-1">
                    {!n.read ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-400 block shadow-md shadow-blue-400/50" />
                    ) : (
                      <span className="w-2.5 h-2.5 rounded-full bg-white/20 block" />
                    )}
                  </div>

                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h4 className="text-sm font-bold text-white/95">{n.title}</h4>
                      {getCategoryBadge(n.category)}
                      {getSeverityPill(n.severity)}
                    </div>

                    <p className="text-xs text-white/60 leading-relaxed max-w-4xl">
                      {n.message}
                    </p>

                    <div className="flex items-center gap-4 text-[11px] text-white/30 pt-1">
                      <span>{n.created_at ? new Date(n.created_at).toLocaleString() : ''}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-shrink-0">
                  {n.link && (
                    <button
                      onClick={() => navigate(n.link!)}
                      className="px-3 py-1.5 rounded-xl bg-blue-500/15 text-blue-300 hover:bg-blue-500/25 text-xs font-semibold border border-blue-500/30 flex items-center gap-1.5 transition-all"
                    >
                      {n.action_label || 'View Details'} <ArrowRight size={11} />
                    </button>
                  )}

                  {!n.read && (
                    <button
                      onClick={() => handleMarkAsRead(n.id)}
                      className="p-2 rounded-xl bg-white/[0.04] text-white/40 hover:bg-white/[0.08] hover:text-white/80 transition-all"
                      title="Mark as Read"
                    >
                      <Check size={14} />
                    </button>
                  )}

                  <button
                    onClick={() => handleDelete(n.id)}
                    className="p-2 rounded-xl bg-white/[0.04] text-white/30 hover:bg-red-500/15 hover:text-red-400 transition-all"
                    title="Delete Notification"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

      </div>
    </div>
  );
}
