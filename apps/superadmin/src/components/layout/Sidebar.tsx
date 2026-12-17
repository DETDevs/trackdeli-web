import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  SquaresFour,
  Storefront,
  Buildings,
  Users,
  Motorcycle,
  ClockCounterClockwise,
  SignOut,
  ShieldCheck,
  X,
  Tag,
  Sparkle,
} from '@phosphor-icons/react';
import { useAuthStore } from '../../lib/auth';
import { useAppTheme } from '../../lib/theme';
import { ThemeSelector } from '../../../../../packages/ui/src/ThemeSelector';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: SquaresFour },
  { to: '/businesses', label: 'Negocios', icon: Storefront },
  { to: '/organizations', label: 'Grupos', icon: Buildings },
  { to: '/industries', label: 'Tipos de negocio', icon: Tag },
  { to: '/users', label: 'Usuarios', icon: Users },
  { to: '/riders', label: 'Repartidores', icon: Motorcycle },
  { to: '/ai-usage', label: 'Uso de IA', icon: Sparkle },
  { to: '/logs', label: 'Logs', icon: ClockCounterClockwise },
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen = false, onClose }) => {
  const { user, logout } = useAuthStore();
  const { theme, setTheme } = useAppTheme();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 w-64 bg-nx-surface border-r border-nx-border flex flex-col h-dvh shrink-0 select-none transform transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:z-auto ${
        isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
      }`}
    >
      <div className="h-16 px-6 flex items-center justify-between border-b border-nx-border">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center font-bold text-xs">
            TD
          </div>
          <div>
            <h1 className="text-sm font-semibold text-nx-ink leading-tight">TrackDeli</h1>
            <p className="text-xs text-nx-accent font-medium flex items-center gap-1">
              <ShieldCheck size={12} weight="fill" />
              SuperAdmin
            </p>
          </div>
        </div>

        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 lg:hidden transition-colors"
            aria-label="Cerrar menú"
          >
            <X size={18} />
          </button>
        )}
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                    : 'text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2'
                }`
              }
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-nx-border space-y-2.5">
        <ThemeSelector
          value={theme}
          onChange={setTheme}
          className="w-full [&>button]:flex-1 [&>button]:px-1.5 [&>button]:gap-1"
        />

        <div className="px-3 py-1.5 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-nx-accent-soft text-nx-accent-ink border border-nx-accent-border flex items-center justify-center text-xs font-semibold">
            SA
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-nx-ink truncate">
              {user?.name || 'Super Admin'}
            </p>
            <p className="text-xs text-nx-ink-3 truncate">{user?.email}</p>
          </div>
        </div>

        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-danger hover:bg-red-50/50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
        >
          <SignOut size={16} />
          <span>Cerrar sesión</span>
        </button>
      </div>
    </aside>
  );
};
