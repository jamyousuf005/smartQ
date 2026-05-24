import { getClinicSetupStatus, getClinicDetails } from '@/lib/actions/clinic.actions';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';

export default async function AdminDashboardPage() {
  const isSetupComplete = await getClinicSetupStatus();
  const clinicData = isSetupComplete ? await getClinicDetails() : null;

  return <AdminDashboardClient isInitiallySetup={isSetupComplete} initialClinicData={clinicData} />;
}
