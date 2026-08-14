'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'motion/react';
import { createClient } from '@/lib/supabase/client';
import { useEffect } from 'react';
import { 
  LayoutDashboard, 
  Users, 
  Calendar, 
  UserCog, 
  Settings, 
  LogOut,
  Menu,
  X,
  Monitor
} from 'lucide-react';
import { DashboardOverview } from './DashboardOverview';
import { DoctorManagement } from './DoctorManagement';
import { QueueManagement } from './QueueManagement';
import { ClinicSettings } from './ClinicSettings';
import { LiveQueueDisplay } from './LiveQueueDisplay';

interface AdminDashboardProps {
  onLogout: () => void;
  clinicData: any;
}

type TabType = 'dashboard' | 'doctors' | 'queue' | 'live-display' | 'settings';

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
    const validTabs: TabType[] = ['dashboard', 'live-display', 'doctors', 'queue', 'settings'];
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
    { id: 'dashboard' as TabType, icon: LayoutDashboard, label: 'Dashboard' },
    { id: 'live-display' as TabType, icon: Monitor, label: 'Live Display' },
    { id: 'doctors' as TabType, icon: UserCog, label: 'Doctors' },
    { id: 'queue' as TabType, icon: Calendar, label: 'Queue Management' },
    { id: 'settings' as TabType, icon: Settings, label: 'Settings' },
  ];

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <motion.aside
        initial={{ x: 0 }}
        animate={{ x: sidebarOpen ? 0 : -280 }}
        className="w-72 bg-white border-r border-gray-200 fixed inset-y-0 left-0 h-screen z-20 flex flex-col shadow-lg"
      >
        {/* Logo */}
        <div className="p-5 border-b border-gray-200 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-blue-600 rounded-xl flex items-center justify-center shrink-0">
              <Calendar className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold text-gray-900 truncate">{clinicData?.clinicName || 'Smart Clinic'}</h1>
              <p className="text-xs text-gray-500 truncate">Admin Portal</p>
            </div>
          </div>
        </div>

        {/* Clinic Info */}
        <div className="p-3.5 bg-gradient-to-br from-teal-50 to-blue-50 mx-4 mt-3 rounded-xl shrink-0">
          <div className="text-xs font-semibold text-teal-700 uppercase tracking-wider mb-0.5">Current Clinic</div>
          <div className="text-gray-900 font-medium text-sm truncate">{clinicData?.clinicName || 'HealthCare Plus'}</div>
          <div className="text-xs text-gray-500 truncate">{clinicData?.city || 'Blue Area'}, {clinicData?.state || 'Islamabad'}</div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto min-h-0">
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
                    ? 'bg-gradient-to-r from-teal-500 to-teal-600 text-white shadow-sm hover:text-white font-medium'
                    : 'text-gray-700 hover:bg-gray-100 font-normal'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Button>
            );
          })}
        </nav>

        {/* Logout */}
        <div className="p-4 border-t border-gray-200 mt-auto shrink-0 bg-white">
          <Button
            variant="ghost"
            onClick={onLogout}
            className="w-full flex items-center justify-start gap-3 px-3.5 py-2.5 rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700 transition-all h-11 font-medium"
          >
            <LogOut className="w-5 h-5 shrink-0" />
            <span>Logout</span>
          </Button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <div className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-72' : 'ml-0'}`}>
        {/* Header */}
        <header className="bg-white border-b border-gray-200 p-4 sticky top-0 z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="hover:bg-gray-100 rounded-xl transition-colors"
              >
                {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </Button>
              <div>
                <h2 className="text-xl text-gray-900">
                  {menuItems.find(m => m.id === activeTab)?.label}
                </h2>
                <p className="text-sm text-gray-500">Welcome back, Admin</p>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-sm text-gray-900">{fullName}</div>
                <div className="text-xs text-gray-500">Administrator</div>
              </div>
              <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-blue-600 rounded-full flex items-center justify-center text-white">
                {initials}
              </div>
            </div>
          </div>
        </header>

        {/* Content Area */}
        <main className="p-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.2 }}
            >
              {activeTab === 'dashboard' && <DashboardOverview />}
              {activeTab === 'doctors' && <DoctorManagement />}
              {activeTab === 'queue' && <QueueManagement />}
              {activeTab === 'live-display' && <LiveQueueDisplay />}
              {activeTab === 'settings' && <ClinicSettings clinicData={clinicData} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
