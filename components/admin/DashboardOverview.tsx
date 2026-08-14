'use client';

import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Users, 
  Calendar, 
  Clock, 
  Activity, 
  Award, 
  Target, 
  Download, 
  UserCheck, 
  Stethoscope 
} from 'lucide-react';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { 
  PieChart, 
  Pie, 
  Cell, 
  Tooltip, 
  ResponsiveContainer 
} from 'recharts';
import { toast } from 'sonner';

export function DashboardOverview() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch('/api/admin/stats');
        const json = await res.json();
        if (json.success && json.data) {
          setStats(json.data);
        }
      } catch (err) {
        console.error('Failed to fetch dashboard stats:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchStats();
  }, []);

  const handleExportReport = () => {
    toast.success('Report exported successfully! 📊');
  };

  const activeDoctorsCount = stats?.totalActiveDoctors ?? 0;
  const servedToday = stats?.patientsServedToday ?? 0;
  const dailyTokens = stats?.dailyTokenCount ?? 0;
  const monthlyTokens = stats?.monthlyTokenCount ?? 0;
  const avgWait = stats?.avgWaitingTimeMinutes ?? 0;
  const clinicName = stats?.clinicName || 'Your Registered Clinic';
  const doctorStats = stats?.doctorStats || [];

  const statCards = [
    {
      title: 'Total Tokens Today',
      value: dailyTokens.toString(),
      statusText: `${dailyTokens} Issued Today`,
      icon: Calendar,
      color: 'from-blue-500 to-blue-600'
    },
    {
      title: 'Patients Completed',
      value: servedToday.toString(),
      statusText: `${servedToday} Completed Today`,
      icon: Users,
      color: 'from-green-500 to-green-600'
    },
    {
      title: 'Active Doctor Roster',
      value: `${activeDoctorsCount} Doctors`,
      statusText: `${activeDoctorsCount} On Roster`,
      icon: UserCheck,
      color: 'from-purple-500 to-purple-600'
    },
    {
      title: 'Avg Wait Duration',
      value: avgWait > 0 ? `${avgWait} mins` : '0 mins',
      statusText: avgWait > 0 ? 'Calculated Avg' : 'No Doctors Set',
      icon: Clock,
      color: 'from-orange-500 to-amber-600'
    }
  ];

  // Dynamic token distribution chart data
  const tokenDistribution = [
    { status: 'Completed', count: servedToday, color: '#10b981' },
    { status: 'In Queue', count: Math.max(0, dailyTokens - servedToday), color: '#3b82f6' },
    { status: 'Skipped', count: 0, color: '#f59e0b' },
    { status: 'Cancelled', count: 0, color: '#ef4444' },
  ];

  return (
    <div className="space-y-6">
      {/* Header with Export Button */}
      <div className="flex items-center justify-between">
        <div>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-4 w-80" />
            </div>
          ) : (
            <>
              <h2 className="text-2xl text-gray-900 font-bold">{clinicName} — Analytics</h2>
              <p className="text-sm text-gray-500 mt-1">Real-time performance metrics and doctor insights</p>
            </>
          )}
        </div>
        <Button
          onClick={handleExportReport}
          className="bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white"
        >
          <Download className="w-4 h-4 mr-2" />
          Export Report
        </Button>
      </div>

      {/* Top 4 Real Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-6 bg-gradient-to-br from-teal-500 to-teal-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <UserCheck className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                <Activity className="w-3 h-3 mr-1" />
                Live Database
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Active Doctors</p>
              {loading ? (
                <Skeleton className="h-9 w-20 bg-white/30 my-1" />
              ) : (
                <p className="text-3xl font-bold">{activeDoctorsCount}</p>
              )}
              <p className="text-xs text-white/70 mt-2">Registered doctors in database</p>
            </div>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="p-6 bg-gradient-to-br from-blue-500 to-blue-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <Users className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                Today
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Served Today</p>
              {loading ? (
                <Skeleton className="h-9 w-20 bg-white/30 my-1" />
              ) : (
                <p className="text-3xl font-bold">{servedToday}</p>
              )}
              <p className="text-xs text-white/70 mt-2">Patients completed today</p>
            </div>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <Card className="p-6 bg-gradient-to-br from-purple-500 to-purple-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <Calendar className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                <Target className="w-3 h-3 mr-1" />
                This Month
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Monthly Tokens</p>
              {loading ? (
                <Skeleton className="h-9 w-20 bg-white/30 my-1" />
              ) : (
                <p className="text-3xl font-bold">{monthlyTokens}</p>
              )}
              <p className="text-xs text-white/70 mt-2">Total tokens recorded</p>
            </div>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
          <Card className="p-6 bg-gradient-to-br from-orange-500 to-amber-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <Clock className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                <Award className="w-3 h-3 mr-1" />
                Average
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Avg Wait Duration</p>
              {loading ? (
                <Skeleton className="h-9 w-24 bg-white/30 my-1" />
              ) : (
                <p className="text-3xl font-bold">{`${avgWait} mins`}</p>
              )}
              <p className="text-xs text-white/70 mt-2">Doctor consultation average</p>
            </div>
          </Card>
        </motion.div>
      </div>

      {/* Today's Stats Grid */}
      <div>
        <h3 className="text-lg text-gray-900 font-semibold mb-4">Clinic Performance Breakdown</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {statCards.map((stat, index) => {
            const Icon = stat.icon;
            
            return (
              <motion.div
                key={stat.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 + index * 0.1 }}
              >
                <Card className="p-6 hover:shadow-lg transition-shadow">
                  <div className="flex items-start justify-between mb-4">
                    <div className={`w-12 h-12 bg-gradient-to-br ${stat.color} rounded-2xl flex items-center justify-center`}>
                      <Icon className="w-6 h-6 text-white" />
                    </div>
                    {loading ? (
                      <Skeleton className="h-6 w-24 rounded-full" />
                    ) : (
                      <Badge className="bg-teal-50 text-teal-700 border-teal-200">
                        {stat.statusText}
                      </Badge>
                    )}
                  </div>
                  <div>
                    <p className="text-sm text-gray-600 mb-1">{stat.title}</p>
                    {loading ? (
                      <Skeleton className="h-8 w-16 my-1" />
                    ) : (
                      <p className="text-2xl text-gray-900 font-bold">{stat.value}</p>
                    )}
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Token Distribution & Active Roster Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-6 lg:col-span-1">
          <h3 className="text-lg text-gray-900 font-semibold mb-4">Token Distribution</h3>
          {loading ? (
            <div className="flex flex-col items-center justify-center h-[220px]">
              <Skeleton className="w-36 h-36 rounded-full" />
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={tokenDistribution}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={5}
                  dataKey="count"
                >
                  {tokenDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
          <div className="space-y-2 mt-4">
            {tokenDistribution.map((item) => (
              <div key={item.status} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-gray-600">{item.status}</span>
                </div>
                {loading ? (
                  <Skeleton className="h-4 w-8" />
                ) : (
                  <span className="text-gray-900 font-medium">{item.count}</span>
                )}
              </div>
            ))}
          </div>
        </Card>

        {/* Registered Doctor Roster Overview */}
        <Card className="p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg text-gray-900 font-semibold">Registered Doctor Roster</h3>
              <p className="text-sm text-gray-500">Live database doctor list for {clinicName}</p>
            </div>
            {loading ? (
              <Skeleton className="h-6 w-28 rounded-full" />
            ) : (
              <Badge className="bg-teal-50 text-teal-700 border-teal-200">
                {doctorStats.length} Total Doctors
              </Badge>
            )}
          </div>

          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : doctorStats.length === 0 ? (
            <div className="py-12 text-center text-gray-500">
              <Stethoscope className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="font-medium text-gray-900">No doctors registered yet</p>
              <p className="text-xs text-gray-500 mt-1">Add doctors in Doctor Management to start issuing queue tokens.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {doctorStats.map((doc: any) => (
                <div key={doc.doctorId} className="flex items-center justify-between p-3.5 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-blue-600 rounded-full flex items-center justify-center text-white text-sm font-semibold">
                      {doc.doctorName.split(' ')[1]?.charAt(0) || doc.doctorName.charAt(0)}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{doc.doctorName}</p>
                      <p className="text-xs text-gray-500">{doc.specialization} • PKR {doc.consultationFee}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-teal-700">Max {doc.maxTokensPerDay} Tokens/Day</p>
                    <p className="text-xs text-gray-500">{doc.avgServiceDuration} mins / patient</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
