import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Briefcase,
  Building2,
  Check,
  Compass,
  Handshake,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ActiveDashboardRole, NotificationItem, UserProfile, UserRole } from '../types/index.ts';
import { markAllNotificationsRead, markNotificationRead, saveUserProfile } from '../services/firestoreService.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from './MotionPrimitives.tsx';

const ROLE_META: Record<ActiveDashboardRole, { label: string; icon: React.ReactNode }> = {
  business_owner: { label: 'Business Owner', icon: <Building2 className="w-4 h-4" /> },
  customer: { label: 'Customer', icon: <Compass className="w-4 h-4" /> },
  investor: { label: 'Investor / Partner', icon: <Handshake className="w-4 h-4" /> },
  job_seeker: { label: 'Job Seeker', icon: <Briefcase className="w-4 h-4" /> },
  admin: { label: 'Administrator', icon: <ShieldCheck className="w-4 h-4" /> },
};

const ALL_USER_ROLES: { id: UserRole; label: string }[] = [
  { id: 'business_owner', label: 'Business Owner' },
  { id: 'customer', label: 'Customer' },
  { id: 'investor', label: 'Investor / Partner' },
  { id: 'job_seeker', label: 'Job Seeker' },
];

interface WorkspaceShellProps {
  user: UserProfile;
  isAdminUser: boolean;
  activeRole: ActiveDashboardRole;
  onSelectRole: (role: ActiveDashboardRole) => void;
  notifications: NotificationItem[];
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
  onBackToHome: () => void;
  onNotificationNavigate?: (notification: NotificationItem) => void;
  children: React.ReactNode;
}

export function WorkspaceShell({
  user,
  isAdminUser,
  activeRole,
  onSelectRole,
  notifications,
  onRefresh,
  onLogout,
  onBackToHome,
  onNotificationNavigate,
  children,
}: WorkspaceShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [editProfile, setEditProfile] = useState({
    fullName: user.fullName,
    mobile: user.mobile || '',
    location: user.location || '',
    bio: user.bio || '',
    roles: user.roles,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const availableRoles: ActiveDashboardRole[] = [
    ...user.roles,
    ...(isAdminUser ? (['admin'] as ActiveDashboardRole[]) : []),
  ];

  const toggleRoleInSettings = (role: UserRole) => {
    setEditProfile((prev) => {
      if (prev.roles.includes(role)) {
        return prev.roles.length > 1 ? { ...prev, roles: prev.roles.filter((r) => r !== role) } : prev;
      }
      return { ...prev, roles: [...prev.roles, role] };
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const nextActive = editProfile.roles.includes(activeRole as UserRole)
        ? activeRole
        : editProfile.roles[0];
      await saveUserProfile(
        {
          uid: user.uid,
          fullName: editProfile.fullName.trim() || user.fullName,
          email: user.email,
          mobile: editProfile.mobile.trim(),
          location: editProfile.location.trim(),
          roles: editProfile.roles,
          activeRole: nextActive,
          status: user.status,
          bio: editProfile.bio.trim(),
        },
        false,
      );
      onSelectRole(nextActive);
      await onRefresh();
      setSettingsOpen(false);
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0F172A] text-white flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="p-5 border-b border-slate-800 flex items-center justify-between">
            <button onClick={onBackToHome} className="cursor-pointer">
              <BrandLogo dark />
            </button>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4">
            <p className="text-[11px] font-medium text-slate-400 px-3 mb-2">Role Dashboards</p>
            <nav className="space-y-1">
              {availableRoles.map((role) => {
                const meta = ROLE_META[role];
                const isActive = activeRole === role;
                return (
                  <button
                    key={role}
                    onClick={() => {
                      onSelectRole(role);
                      setMobileMenuOpen(false);
                    }}
                    className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isActive ? 'text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="workspace-active-role"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 bg-[#4F46E5] rounded-lg"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3">
                      {meta.icon}
                      <span>{meta.label}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <div className="px-3 py-2">
            <p className="text-sm font-semibold text-white truncate">{user.fullName}</p>
            <p className="text-xs text-slate-400 truncate">{user.location || user.email}</p>
          </div>
          <button
            onClick={() => setSettingsOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            Profile &amp; Roles
          </button>
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
          <div className="px-6 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div>
                <p className="text-xs text-slate-500">Workspace / {ROLE_META[activeRole].label}</p>
                <h1 className="font-display font-bold text-lg text-[#0F172A]">
                  {ROLE_META[activeRole].label} Dashboard
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative p-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#4F46E5] text-white rounded-full">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                    className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden origin-top-right"
                  >
                    <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-xs text-[#0F172A]">
                        Notifications ({unreadCount} unread)
                      </span>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              await markAllNotificationsRead(notifications);
                            }}
                            className="text-[11px] font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                          >
                            Mark all read
                          </button>
                        )}
                        <button onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 text-center">No notifications yet.</p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            onClick={async () => {
                              if (!n.read) {
                                await markNotificationRead(n.id);
                              }
                              if (onNotificationNavigate) {
                                onNotificationNavigate(n);
                                setNotifOpen(false);
                              }
                            }}
                            className={`p-3.5 text-xs transition-colors cursor-pointer hover:bg-slate-50 ${n.read ? 'bg-white' : 'bg-indigo-50/50'}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-[#0F172A]">{n.title}</p>
                              {!n.read && (
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    await markNotificationRead(n.id);
                                  }}
                                  className="text-[#4F46E5] hover:underline shrink-0 cursor-pointer"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                            <p className="text-slate-600 mt-0.5">{n.body}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
                </AnimatePresence>
              </div>

              <button
                onClick={() => setSettingsOpen(true)}
                className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Edit Roles &amp; Profile
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeRole}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Profile & Role Settings Modal */}
      <AnimatePresence>
      {settingsOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING_SNAPPY}
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 relative shadow-xl"
          >
            <button
              onClick={() => setSettingsOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="font-display font-bold text-xl text-[#0F172A] mb-1">Update Profile &amp; Roles</h3>
            <p className="text-xs text-slate-500 mb-5">
              Enable multiple roles to test and operate cross-role workflows seamlessly.
            </p>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={editProfile.fullName}
                  onChange={(e) => setEditProfile({ ...editProfile, fullName: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
                  <input
                    type="text"
                    value={editProfile.mobile}
                    onChange={(e) => setEditProfile({ ...editProfile, mobile: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={editProfile.location}
                    onChange={(e) => setEditProfile({ ...editProfile, location: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">Active User Roles</label>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_USER_ROLES.map((r) => {
                    const checked = editProfile.roles.includes(r.id);
                    return (
                      <button
                        type="button"
                        key={r.id}
                        onClick={() => toggleRoleInSettings(r.id)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between cursor-pointer ${
                          checked ? 'border-[#4F46E5] bg-indigo-50 text-[#1E1B4B]' : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        <span>{r.label}</span>
                        {checked && <Check className="w-3.5 h-3.5 text-[#4F46E5]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2.5 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
              >
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
