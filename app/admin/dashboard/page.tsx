import { getClinicSetupStatus, getClinicDetails } from '@/lib/actions/clinic.actions';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';
import { currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import connectDB from "@/lib/mongodb";
import userModel from "@/lib/models/userModel";

export default async function AdminDashboardPage() {
  const clerkUser = await currentUser();
  if (!clerkUser) redirect("/");

  await connectDB();
  const dbUser = await userModel.findOne({ clerkId: clerkUser.id });

  if (!dbUser || dbUser.role !== "admin") {
    redirect("/patient/home");
  }

  const isSetupComplete = await getClinicSetupStatus();
  const clinicData = isSetupComplete ? await getClinicDetails() : null;

  return <AdminDashboardClient isInitiallySetup={isSetupComplete} initialClinicData={clinicData} />;
}
