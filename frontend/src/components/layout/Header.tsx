import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, Bell, Check, ArrowRight, X, Sparkles,
  Zap, Rocket, RotateCcw, Box, CheckCircle, AlertTriangle,
  Flame, ExternalLink,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { notificationsAPI } from '../../services/api';

interface HeaderProps {
  title: string;
  subtitle?: string;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  severity: string;
  read: boolean;
  link?: string;
  action_label?: string;
  created_at: string;
}

export default function Header({ title, subtitle }: HeaderProps) {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const [listRes, countRes] = await Promise.all([
        notificationsAPI.getAll({ limit: 5 }),
        notificationsAPI.getUnreadCount(),
      ]);
      setNotifications(listRes.data);
      setUnreadCount(countRes.data.unread_count);
    } catch {}
  }, []);

  useEffect(() => {
    loadNotifications();
    const interval = setInterval(loadNotifications, 15000); // 15s polling
    return () => clearInterval(interval);
  }, [loadNotifications]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    try {
      await notificationsAPI.markAllAsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {}
  };

  const handleItemClick = async (item: NotificationItem) => {
    if (!item.read) {
      try {
        await notificationsAPI.markAsRead(item.id);
        setUnreadCount((c) => Math.max(0, c - 1));
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, read: true } : n))
        );
      } catch {}
    }
    setIsOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'training':
        return <Sparkles size={13} className="text-blue-400" />;
      case 'deployment':
        return <Rocket size={13} className="text-purple-400" />;
      case 'drift':
        return <Zap size={13} className="text-amber-400" />;
      case 'retraining':
        return <RotateCcw size={13} className="text-emerald-400" />;
      case 'registry':
        return <Box size={13} className="text-indigo-400" />;
      default:
        return <Bell size={13} className="text-white/40" />;
    }
  };

  return (
    <header className="flex items-center justify-between px-8 h-16 border-b border-white/[0.06] bg-navy-900/50 backdrop-blur-lg sticky top-0 z-30">
      <div>
        <h1 className="text-lg font-semibold text-white/90">{title}</h1>
        {subtitle && <p className="text-xs text-white/40 mt-0.5">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-4">
        {/* Search */}
        <div className="relative hidden md:block">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
          <input
            type="text"
            placeholder="Search..."
            className="glass-input pl-10 w-64 py-2 text-sm"
          />
        </div>

        {/* Notifications Bell with Popover */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="relative p-2.5 rounded-xl hover:bg-white/[0.05] transition-colors"
            title="Notifications"
          >
            <Bell size={18} className={unreadCount > 0 ? 'text-white/90' : 'text-white/40'} />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 px-1.5 py-0.2 min-w-[16px] h-4 bg-gradient-to-r from-blue-500 to-purple-500 text-[10px] font-bold text-white rounded-full flex items-center justify-center shadow-lg shadow-blue-500/30 animate-pulse">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* Dropdown Popover */}
          {isOpen && (
            <div className="absolute right-0 mt-2 w-84 sm:w-96 glass-card border border-white/10 shadow-2xl z-50 overflow-hidden animate-fade-in divide-y divide-white/[0.06]">
              {/* Popover Header */}
              <div className="px-4 py-3 flex items-center justify-between bg-white/[0.02]">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white/90">Notifications</span>
                  {unreadCount > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-[11px] text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1 transition-colors"
                  >
                    <Check size={11} /> Mark all read
                  </button>
                )}
              </div>

              {/* Notification Items List */}
              <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.04]">
                {notifications.length === 0 ? (
                  <div className="text-center py-8 text-white/30 text-xs">
                    No recent notifications
                  </div>
                ) : (
                  notifications.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => handleItemClick(item)}
                      className={`p-3.5 hover:bg-white/[0.03] transition-colors cursor-pointer flex items-start gap-3 ${
                        !item.read ? 'bg-blue-500/[0.04]' : ''
                      }`}
                    >
                      <div className="mt-0.5 p-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] flex-shrink-0">
                        {getCategoryIcon(item.category)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <p className={`text-xs font-semibold truncate ${!item.read ? 'text-white/95' : 'text-white/70'}`}>
                            {item.title}
                          </p>
                          {!item.read && (
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 flex-shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-white/40 line-clamp-2 leading-relaxed">
                          {item.message}
                        </p>
                        <div className="flex items-center justify-between mt-1.5 text-[10px] text-white/25">
                          <span>{item.created_at ? new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                          {item.action_label && (
                            <span className="text-blue-400 font-medium flex items-center gap-0.5 hover:underline">
                              {item.action_label} <ArrowRight size={9} />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Popover Footer */}
              <div className="p-2.5 bg-black/20 text-center">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/notifications');
                  }}
                  className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center justify-center gap-1.5 w-full py-1"
                >
                  Open Notification Center <ExternalLink size={11} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User avatar */}
        {user && (
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white cursor-pointer hover:shadow-lg hover:shadow-blue-500/20 transition-shadow">
            {user.full_name.charAt(0).toUpperCase()}
          </div>
        )}
      </div>
    </header>
  );
}
