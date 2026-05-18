import { UserButton } from "@clerk/nextjs";

export default function AdminDashboard() {
  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
            <p className="text-gray-500">Manage clinic and appointments</p>
          </div>
          <UserButton afterSignOutUrl="/" />
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm">
            <h3 className="font-semibold text-gray-700">Total Patients</h3>
            <p className="text-3xl font-bold text-teal-600 mt-2">0</p>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm">
            <h3 className="font-semibold text-gray-700">Today's Appointments</h3>
            <p className="text-3xl font-bold text-blue-600 mt-2">0</p>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm">
            <h3 className="font-semibold text-gray-700">Revenue</h3>
            <p className="text-3xl font-bold text-purple-600 mt-2">$0</p>
          </div>
        </div>
      </div>
    </div>
  );
}
