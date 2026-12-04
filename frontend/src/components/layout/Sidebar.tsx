import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, FolderKanban, FlaskConical, Box,
  Rocket, Activity, GitBranch, LogOut, ChevronLeft, Cpu, Play, GitCompareArrows, Beaker, History, Terminal, Sliders, RotateCcw, Bell,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/projects', icon: FolderKanban, label: 'Projects' },
  { to: '/experiments', icon: FlaskConical, label: 'Experiments' },
  { to: '/experiments/history', icon: History, label: 'History' },
  { to: '/workspace',  icon: Beaker,          label: 'Workspace' },
  { to: '/training',   icon: Play,             label: 'Training Jobs' },
  { to: '/compare',    icon: GitCompareArrows, label: 'Comparison' },
  { to: '/models',       icon: Box,              label: 'Model Registry' },
  { to: '/deployments',  icon: Rocket,           label: 'Deployments' },
  { to: '/playground',   icon: Terminal,         label: 'API Playground' },
  { to: '/monitoring',   icon: Activity,         label: 'Monitoring' },
  { to: '/drift',        icon: Sliders,          label: 'Data Drift' },
  { to: '/retraining',   icon: RotateCcw,        label: 'Retraining' },
  { to: '/notifications',icon: Bell,             label: 'Notifications' },
  { to: '/pipelines',    icon: GitBranch,        label: 'Pipelines',  disabled: true },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside
      className={`fixed left-0 top-0 h-screen z-40 flex flex-col transition-all duration-300 ease-in-out
        ${collapsed ? 'w-[72px]' : 'w-[260px]'}
        bg-navy-900/80 backdrop-blur-xl border-r border-white/[0.06]`}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-5 h-16 border-b border-white/[0.06]">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center flex-shrink-0">
          <Cpu size={20} className="text-white" />
        </div>
        {!collapsed && (
          <span className="text-lg font-bold gradient-text tracking-tight">MLOps</span>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.disabled ? '#' : item.to}
            onClick={(e) => item.disabled && e.preventDefault()}
            className={({ isActive }) => {
              if (item.disabled) {
                return `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm cursor-not-allowed
                  text-white/20 transition-all duration-200`;
              }
              return `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-200
                ${isActive
                  ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.1)]'
                  : 'text-white/50 hover:text-white/80 hover:bg-white/[0.04]'
                }`;
            }}
            end={item.to === '/'}
          >
            <item.icon size={20} className="flex-shrink-0" />
            {!collapsed && <span className="font-medium">{item.label}</span>}
            {item.disabled && !collapsed && (
              <span className="ml-auto text-[10px] bg-white/5 text-white/20 px-1.5 py-0.5 rounded-md">Soon</span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* User section & collapse */}
      <div className="border-t border-white/[0.06] p-3 space-y-2">
        {!collapsed && user && (
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
              {user.full_name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white/80 truncate">{user.full_name}</p>
              <p className="text-xs text-white/30 truncate">{user.email}</p>
            </div>
          </div>
        )}

        <button
          onClick={handleLogout}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm
            text-red-400/60 hover:text-red-400 hover:bg-red-500/10 transition-all duration-200"
        >
          <LogOut size={20} className="flex-shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>

        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center justify-center w-full py-2 rounded-xl
            text-white/30 hover:text-white/60 hover:bg-white/[0.04] transition-all duration-200"
        >
          <ChevronLeft
            size={18}
            className={`transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`}
          />
        </button>
      </div>
    </aside>
  );
}
