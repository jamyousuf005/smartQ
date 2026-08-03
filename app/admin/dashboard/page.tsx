import { getClinicSetupStatus, getClinicDetails } from '@/lib/actions/clinic.actions';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function AdminDashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: dbUser } = await supabase.from('profiles').select('*').eq('id', user.id).single();

  if (!dbUser) {
    await supabase.auth.signOut();
    redirect("/?error=sync_failed");
  }

  if (dbUser.role !== "admin") {
    redirect("/patient/home");
  }

  // NOTE: getClinicSetupStatus and getClinicDetails still use MongoDB in lib/actions.
  // We'll need to migrate those next if they fail.
  const isSetupComplete = await getClinicSetupStatus();
  const clinicData = isSetupComplete ? await getClinicDetails() : null;

  return <AdminDashboardClient isInitiallySetup={isSetupComplete} initialClinicData={clinicData} />;
}
