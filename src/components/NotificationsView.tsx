import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, Trash2 } from 'lucide-react';
import type { AppRoute, NotificationItem } from '../types';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';

export function NotificationsView({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { setUnreadNotifications, toast } = useAuth();
  const { isDemoMode } = useDemo();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    if (isDemoMode) {
      setItems([
        {
          id: 9951,
          userId: 9999,
          type: 'certificate_issued',
          title: 'Sample Certificate Verified (DEMO)',
          message: 'Sample notification showing how certificate and volunteer alerts appear in your inbox.',
          link: '/certificates',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        {
          id: 9952,
          userId: 9999,
          type: 'volunteer_shift',
          title: 'Volunteer Shift Assigned (DEMO)',
          message: 'Check-In Coordinator duty for Sample CivicTech & AI Sprint (DEMO).',
          link: '/volunteers',
          isRead: true,
          createdAt: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/api/notifications');
      if (res.ok) {
        const d = await res.json();
        setItems(d.notifications || []);
        setUnreadNotifications(d.unreadCount ?? 0);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load notifications', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, setUnreadNotifications, toast]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: number) => {
    if (isDemoMode) {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      return;
    }
    try {
      await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    if (isDemoMode) {
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      return;
    }
    try {
      await authFetch('/api/notifications/read-all', { method: 'POST' });
      toast('All notifications marked as read.', 'info');
      await loadNotifications();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (isDemoMode) {
      setItems((prev) => prev.filter((n) => n.id !== id));
      return;
    }
    try {
      await authFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      await loadNotifications();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Activity & Alerts</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">Notifications</h1>
          <p className="text-sm text-[#CBBCE3] mt-1 font-mono tabular-nums">
            {unreadCount} unread · {items.length} total alerts
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl aurora-glass hover:border-[#B69CFF]/45 text-xs font-semibold text-[#F8F3FF] whitespace-nowrap self-start sm:self-auto min-h-[42px]"
          >
            <CheckCheck className="w-4 h-4 text-[#B69CFF]" />
            <span>Mark All as Read</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl aurora-glass animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl aurora-glass p-10 text-center">
          <Bell className="w-6 h-6 text-[#B69CFF] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#F8F3FF]">No notifications yet</p>
          <p className="text-xs text-[#CBBCE3] mt-1">
            Event registrations, volunteer assignments, certificate issuances, and team invites appear here.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl aurora-glass divide-y divide-[#B69CFF]/15 overflow-hidden">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                n.isRead ? 'bg-transparent' : 'bg-[#49264D]/45'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#CBBCE3]">
                  <span className="font-semibold text-[#FFB477] capitalize">{n.type.replace(/_/g, ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {new Date(n.createdAt).toLocaleDateString()}
                  </span>
                  {!n.isRead && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#B69CFF]">Unread</span>
                    </>
                  )}
                </div>
                <h3 className="text-sm font-bold text-[#F8F3FF] mt-1">{n.title}</h3>
                <p className="text-xs sm:text-sm text-[#CBBCE3] mt-0.5">{n.message}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {n.link && (
                  <button
                    type="button"
                    onClick={() => navigate(n.link as AppRoute)}
                    className="px-3 py-1.5 rounded-lg bg-[#49264D] hover:bg-[#49264D]/90 border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF] min-h-[36px]"
                  >
                    Open
                  </button>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    aria-label="Mark as read"
                    onClick={() => handleMarkRead(n.id)}
                    className="p-2 rounded-lg border border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/15"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Delete notification"
                  onClick={() => handleDelete(n.id)}
                  className="p-2 rounded-lg border border-[#B69CFF]/20 text-[#CBBCE3] hover:text-[#FF7867] hover:border-[#FF7867]/35"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
