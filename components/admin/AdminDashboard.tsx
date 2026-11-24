'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'motion/react';
import { createClient } from '@/lib/supabase/client';
import { useEffect } from 'react';
import { 
  LayoutDashboard, 
  Calendar, 
  UserCog, 
  Settings, 
  LogOut,
  Menu,
  X,
  Bell,
} from 'lucide-react';
import { DashboardOverview } from './DashboardOverview';
import { DoctorManagement } from './DoctorManagement';
import { ClinicSettings } from './ClinicSettings';
import { LiveQueueDisplay } from './LiveQueueDisplay';
import { PaymentAlerts } from './PaymentAlerts';

interface AdminDashboardProps {
  onLogout: () => void;
  clinicData: any;
}

type TabType = 'dashboard' | 'doctors' | 'queue' | 'live-display' | 'settings' | 'alerts';

export function AdminDashboard({ onLogout, clinicData }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [user, setUser] = useState<any>(null);
  const supabase = createClient();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
    });

    // Read active tab from URL hash (e.g. #doctors) or localStorage on page load
    const validTabs: TabType[] = ['dashboard', 'live-display', 'doctors', 'queue', 'settings', 'alerts'];
    const hash = window.location.hash.replace('#', '') as TabType;
    const storedTab = localStorage.getItem('admin_active_tab') as TabType;

    if (validTabs.includes(hash)) {
      setActiveTab(hash);
    } else if (validTabs.includes(storedTab)) {
      setActiveTab(storedTab);
    }
  }, [supabase]);

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    localStorage.setItem('admin_active_tab', tab);
    window.location.hash = tab;
  };

  const fullName = user?.user_metadata?.name || 'Administrator';
  const initials = fullName.substring(0, 2).toUpperCase();

  const menuItems = [
    { id: 'dashboard' as TabType, icon: LayoutDashboard, label: 'Overview' },
    { id: 'doctors' as TabType, icon: UserCog, label: 'Doctors' },
    { id: 'queue' as TabType, icon: Calendar, label: 'Live Queue' },
    { id: 'settings' as TabType, icon: Settings, label: 'Settings' },
    { id: 'alerts' as TabType, icon: Bell, label: 'Payment alerts' },
  ];

  return (
    <div className="min-h-screen bg-[#f5f7fa] flex">
      {/* Sidebar */}
      <motion.aside
        initial={{ x: 0 }}
        animate={{ x: sidebarOpen ? 0 : -280 }}
        className="w-56 bg-white border-r border-slate-100 fixed inset-y-0 left-0 h-screen z-20 flex flex-col"
      >
        {/* Logo */}
        <div className="p-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2">
            <img
              src="/clinicq-logo.jpg"
              alt="ClinicQ"
              className="w-10 h-10 rounded-xl object-cover shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold text-[#183b37] truncate">ClinicQ</h1>
              <p className="text-xs text-slate-500 truncate">Reception Desk</p>
            </div>
            <Button variant="ghost" size="icon" aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'} onClick={() => setSidebarOpen(!sidebarOpen)} className="size-8 shrink-0 text-slate-500 hover:bg-slate-100">
              {sidebarOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </Button>
          </div>
        </div>

        {/* Clinic Info */}
        <div className="p-3.5 bg-[#e8f7f3] mx-3 mt-3 rounded-xl shrink-0">
          <div className="text-[10px] font-semibold text-teal-700 uppercase tracking-wider mb-0.5">Current clinic</div>
          <div className="text-[#183b37] font-semibold text-sm truncate">{clinicData?.clinicName || 'HealthCare Plus'}</div>
          <div className="text-xs text-slate-500 truncate">{clinicData?.city || 'Blue Area'}, {clinicData?.state || 'Islamabad'}</div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto min-h-0">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <Button
                key={item.id}
                variant="ghost"
                onClick={() => handleTabChange(item.id)}
                className={`w-full flex items-center justify-start gap-3 px-3.5 py-2.5 rounded-xl transition-all h-11 ${
                  isActive
                    ? 'bg-[#e5f5f1] text-[#167b6e] hover:bg-[#e5f5f1] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 font-normal'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Button>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-slate-100 p-3">
          <div className="flex items-center gap-2 rounded-xl px-1 py-2">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#147f71] text-xs font-semibold text-white">{initials}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#183b37]">{fullName}</p>
              <p className="flex items-center gap-1 text-[10px] text-slate-500">Administrator · On duty <span className="size-1.5 rounded-full bg-emerald-500" /></p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Log out" onClick={onLogout} className="size-8 shrink-0 text-slate-500 hover:bg-slate-100 hover:text-[#167b6e]">
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </motion.aside>

      {/* Main Content */}
      <div className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-56' : 'ml-0'}`}>
        {/* Header */}
        {(!sidebarOpen || activeTab !== 'dashboard') && <header className="bg-[#f5f7fa] px-4 pt-4 sm:px-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              {!sidebarOpen && <Button variant="ghost" size="icon" aria-label="Expand sidebar" onClick={() => setSidebarOpen(true)} className="hover:bg-white rounded-xl transition-colors"><Menu className="w-5 h-5" /></Button>}
              {activeTab !== 'queue' && (
                <div>
                  <h2 className="text-xl font-semibold text-[#183b37]">
                    {menuItems.find(m => m.id === activeTab)?.label}
                  </h2>
                  <p className="text-sm text-slate-500">Welcome back, Admin</p>
                </div>
              )}
            </div>
            
          </div>
        </header>}

        {/* Content Area */}
        <main className="px-4 pb-6 pt-3 sm:px-6">
          <PaymentAlerts clinicId={clinicData?.id} open={activeTab === 'alerts'} onOpen={() => handleTabChange('alerts')} />
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.2 }}
            >
              {activeTab === 'dashboard' && <DashboardOverview clinicId={clinicData?.id} />}
              {activeTab === 'doctors' && <DoctorManagement />}
              {activeTab === 'queue' && <LiveQueueDisplay />}
              {activeTab === 'settings' && <ClinicSettings clinicData={clinicData} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
