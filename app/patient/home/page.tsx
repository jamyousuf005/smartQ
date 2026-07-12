import { UserButton } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import connectDB from "@/lib/mongodb";
import userModel from "@/lib/models/userModel";

export default async function PatientHome() {
  const clerkUser = await currentUser();
  if (!clerkUser) redirect("/");

  await connectDB();
  const dbUser = await userModel.findOne({ clerkId: clerkUser.id });

  if (!dbUser || dbUser.role !== "patient") {
    redirect("/admin/dashboard");
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Patient Dashboard</h1>
            <p className="text-gray-500">Welcome to ClinicQ</p>
          </div>
          <UserButton afterSignOutUrl="/" />
        </header>

        <div className="bg-white p-8 rounded-2xl shadow-sm text-center space-y-4">
          <div className="w-16 h-16 bg-teal-100 text-teal-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-gray-800">No upcoming appointments</h2>
          <p className="text-gray-500">You don't have any appointments scheduled yet.</p>
          <button className="px-6 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors mt-4">
            Book Appointment
          </button>
        </div>
      </div>
    </div>
  );
}
