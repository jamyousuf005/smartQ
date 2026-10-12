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
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '../ui/card';

interface DoctorStat {
  doctorId: string;
  doctorName: string;
  specialization: string;
  consultationFee: number;
  avgServiceDuration: number;
  maxTokensPerDay: number;
  rating: number;
  image?: string;
}
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { ImageWithFallback } from '../figma/ImageWithFallback';
import dynamic from 'next/dynamic';

const RevenueChart = dynamic(() => import('./RevenueChart').then(mod => mod.RevenueChart), { 
  ssr: false, 
  loading: () => <Skeleton className="h-[350px] w-full rounded-xl" /> 
});
import { 
  PieChart, 
  Pie, 
  Cell, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid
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
  const monthlyServed = stats?.monthlyServedCount ?? 0;
  const avgWait = stats?.avgWaitingTimeMinutes ?? 0;
  const clinicName = stats?.clinicName || 'Your Registered Clinic';
  const doctorStats = stats?.doctorStats || [];

  const waitingToday = stats?.patientsWaitingToday ?? 0;
  const skippedToday = stats?.patientsSkippedToday ?? 0;
  const cancelledToday = stats?.patientsCancelledToday ?? 0;

  const statCards = [
    {
      title: "Today's Total Tokens",
      value: dailyTokens.toString(),
      statusText: `Total Issued Today`,
      icon: Calendar,
      color: 'from-blue-500 to-blue-600'
    },
    {
      title: 'Completed Today',
      value: servedToday.toString(),
      statusText: `${servedToday} Successfully Served`,
      icon: Users,
      color: 'from-green-500 to-green-600'
    },
    {
      title: 'Currently Waiting',
      value: waitingToday.toString(),
      statusText: `${waitingToday} In Queue`,
      icon: Clock,
      color: 'from-yellow-500 to-yellow-600'
    },
    {
      title: 'Avg Est. Wait',
      value: avgWait > 0 ? `${avgWait} mins` : '0 mins',
      statusText: 'Per Patient',
      icon: Activity,
      color: 'from-orange-500 to-amber-600'
    }
  ];

  // Dynamic token distribution chart data
  const tokenDistribution = [
    { status: 'Completed', count: servedToday, color: '#10b981' },
    { status: 'In Queue', count: waitingToday, color: '#3b82f6' },
    { status: 'Skipped', count: skippedToday, color: '#f59e0b' },
    { status: 'Cancelled', count: cancelledToday, color: '#ef4444' },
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
          <Card className="bg-gradient-to-br from-teal-500 to-teal-600 text-white hover:shadow-xl transition-shadow border-0">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-white/80">Active Doctors</CardTitle>
              <div className="p-2 bg-white/20 backdrop-blur-sm rounded-md">
                <UserCheck className="h-4 w-4 text-white" />
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-8 w-20 bg-white/30 my-1" />
              ) : (
                <div className="text-2xl font-bold text-white">{activeDoctorsCount}</div>
              )}
              <p className="text-xs text-white/70 mt-1 flex items-center">
                <Activity className="h-3 w-3 mr-1" />
                Live Database
              </p>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="bg-gradient-to-br from-blue-500 to-blue-600 text-white hover:shadow-xl transition-shadow border-0">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-white/80">Monthly Tokens</CardTitle>
              <div className="p-2 bg-white/20 backdrop-blur-sm rounded-md">
                <Calendar className="h-4 w-4 text-white" />
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-8 w-20 bg-white/30 my-1" />
              ) : (
                <div className="text-2xl font-bold text-white">{monthlyTokens}</div>
              )}
              <p className="text-xs text-white/70 mt-1 flex items-center">
                <Target className="h-3 w-3 mr-1" />
                This Month
              </p>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <Card className="bg-gradient-to-br from-green-500 to-green-600 text-white hover:shadow-xl transition-shadow border-0">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-white/80">Monthly Served</CardTitle>
              <div className="p-2 bg-white/20 backdrop-blur-sm rounded-md">
                <Users className="h-4 w-4 text-white" />
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-8 w-20 bg-white/30 my-1" />
              ) : (
                <div className="text-2xl font-bold text-white">{monthlyServed}</div>
              )}
              <p className="text-xs text-white/70 mt-1 flex items-center">
                <Target className="h-3 w-3 mr-1" />
                This Month
              </p>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
          <Card className="bg-gradient-to-br from-purple-500 to-purple-600 text-white hover:shadow-xl transition-shadow border-0">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-white/80">Completion Rate</CardTitle>
              <div className="p-2 bg-white/20 backdrop-blur-sm rounded-md">
                <Award className="h-4 w-4 text-white" />
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-8 w-24 bg-white/30 my-1" />
              ) : (
                <div className="text-2xl font-bold text-white">{monthlyTokens > 0 ? Math.round((monthlyServed / monthlyTokens) * 100) : 0}%</div>
              )}
              <p className="text-xs text-white/70 mt-1 flex items-center">
                <Target className="h-3 w-3 mr-1" />
                All Time
              </p>
            </CardContent>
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
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    {loading ? (
                      <Skeleton className="h-8 w-16 my-1" />
                    ) : (
                      <div className="text-2xl font-bold">{stat.value}</div>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      {stat.statusText}
                    </p>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Token Distribution & Active Roster Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Token Distribution</CardTitle>
            <CardDescription>Daily breakdown</CardDescription>
          </CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>

        {/* Registered Doctor Roster Overview */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-lg font-semibold">Registered Doctor Roster</CardTitle>
              <CardDescription>Live database doctor list for {clinicName}</CardDescription>
            </div>
            {loading ? (
              <Skeleton className="h-6 w-28 rounded-full" />
            ) : (
              <Badge className="bg-teal-50 text-teal-700 border-teal-200">
                {doctorStats.length} Total Doctors
              </Badge>
            )}
          </CardHeader>
          <CardContent>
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
                {doctorStats.map((doc: DoctorStat) => (
                  <div key={doc.doctorId} className="flex items-center justify-between p-3.5 border rounded-xl hover:bg-gray-50/50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 bg-teal-50 border border-slate-100 flex items-center justify-center">
                        {doc.image ? (
                          <ImageWithFallback
                            src={doc.image}
                            alt={doc.doctorName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-teal-700 text-sm font-semibold">
                            {doc.doctorName.split(' ')[1]?.charAt(0) || doc.doctorName.charAt(0)}
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-gray-900">{doc.doctorName}</p>
                        <p className="text-xs text-muted-foreground">{doc.specialization} • PKR {doc.consultationFee}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-teal-700">Max {doc.maxTokensPerDay} Tokens/Day</p>
                      <p className="text-xs text-muted-foreground">{doc.avgServiceDuration} mins / patient</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Revenue Trend Graph */}
      <RevenueChart 
        data={stats?.revenueTrend || []} 
        loading={loading} 
        totalMonthlyRevenue={stats?.totalMonthlyRevenue || 0} 
      />
    </div>
  );
}
