'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { ClinicSetupForm } from '@/components/admin/ClinicSetupForm';

interface AdminDashboardClientProps {
  isInitiallySetup: boolean;
  initialClinicData: any;
}

export function AdminDashboardClient({ isInitiallySetup, initialClinicData }: AdminDashboardClientProps) {
  const router = useRouter();
  const supabase = createClient();
  
  const [isSetupComplete, setIsSetupComplete] = useState(isInitiallySetup);
  const [clinicData, setClinicData] = useState(initialClinicData);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/');
  };

  const handleSetupComplete = (data: any) => {
    setClinicData(data);
    setIsSetupComplete(true);
  };

  if (!isSetupComplete) {
    return <ClinicSetupForm onComplete={handleSetupComplete} onLogout={handleLogout} />;
  }

  return <AdminDashboard onLogout={handleLogout} clinicData={clinicData} />;
}
