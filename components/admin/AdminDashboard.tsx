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
  }, [supabase]);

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
        className="w-72 bg-white border-r border-gray-200 fixed h-full z-20 flex flex-col shadow-lg"
      >
        {/* Logo */}
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-blue-600 rounded-xl flex items-center justify-center">
              <Calendar className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg text-gray-900 truncate max-w-[150px]">{clinicData?.clinicName || 'Smart Clinic'}</h1>
              <p className="text-xs text-gray-500">Admin Portal</p>
            </div>
          </div>
        </div>

        {/* Clinic Info */}
        <div className="p-4 bg-gradient-to-br from-teal-50 to-blue-50 mx-4 mt-4 rounded-2xl">
          <div className="text-sm text-gray-600 mb-1">Current Clinic</div>
          <div className="text-gray-900 font-medium truncate">{clinicData?.clinicName || 'HealthCare Plus'}</div>
          <div className="text-xs text-gray-500 mt-1 truncate">{clinicData?.city || 'Blue Area'}, {clinicData?.state || 'Islamabad'}</div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-2">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <Button
                key={item.id}
                variant="ghost"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-start gap-3 px-4 py-6 rounded-xl transition-all h-auto ${
                  isActive
                    ? 'bg-gradient-to-r from-teal-500 to-teal-600 text-white shadow-md hover:text-white'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </Button>
            );
          })}
        </nav>

        {/* Logout */}
        <div className="p-4 border-t border-gray-200">
          <Button
            variant="ghost"
            onClick={onLogout}
            className="w-full flex items-center justify-start gap-3 px-4 py-6 rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700 transition-all h-auto"
          >
            <LogOut className="w-5 h-5" />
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
