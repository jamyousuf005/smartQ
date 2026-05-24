import { motion } from 'motion/react';
import { 
  Users, 
  Calendar, 
  DollarSign, 
  Clock, 
  TrendingUp, 
  TrendingDown,
  Activity,
  Award,
  Target,
  CheckCircle2,
  Download
} from 'lucide-react';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { 
  LineChart, 
  Line, 
  BarChart, 
  Bar, 
  PieChart, 
  Pie, 
  Cell,
  AreaChart,
  Area,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer 
} from 'recharts';
import { mockAnalytics } from '../../data/mockData';
import { toast } from 'sonner';

const statCards = [
  {
    title: 'Total Tokens Today',
    value: '87',
    change: '+12%',
    trend: 'up',
    icon: Calendar,
    color: 'from-blue-500 to-blue-600'
  },
  {
    title: 'Completed',
    value: '45',
    change: '+8%',
    trend: 'up',
    icon: Users,
    color: 'from-green-500 to-green-600'
  },
  {
    title: 'Revenue Today',
    value: 'PKR 125K',
    change: '+15%',
    trend: 'up',
    icon: DollarSign,
    color: 'from-purple-500 to-purple-600'
  },
  {
    title: 'Avg Wait Time',
    value: '18 mins',
    change: '-5%',
    trend: 'down',
    icon: Clock,
    color: 'from-orange-500 to-orange-600'
  }
];

// Format currency to PKR
const formatCurrency = (amount: number) => {
  if (amount >= 1000000) {
    return `PKR ${(amount / 1000000).toFixed(2)}M`;
  } else if (amount >= 1000) {
    return `PKR ${(amount / 1000).toFixed(0)}K`;
  }
  return `PKR ${amount}`;
};

export function DashboardOverview() {
  const { currentMonth } = mockAnalytics;

  const handleExportReport = () => {
    toast.success('Report exported successfully! 📊');
  };

  return (
    <div className="space-y-6">
      {/* Header with Export Button */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl text-gray-900">Analytics Overview</h2>
          <p className="text-sm text-gray-500 mt-1">Complete performance metrics and insights</p>
        </div>
        <Button
          onClick={handleExportReport}
          className="bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white"
        >
          <Download className="w-4 h-4 mr-2" />
          Export Report
        </Button>
      </div>

      {/* Monthly Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Card className="p-6 bg-gradient-to-br from-teal-500 to-teal-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <DollarSign className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                <TrendingUp className="w-3 h-3 mr-1" />
                {currentMonth.revenueGrowth > 0 ? '+' : ''}{currentMonth.revenueGrowth}%
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Monthly Revenue</p>
              <p className="text-3xl">{formatCurrency(currentMonth.revenue)}</p>
              <p className="text-xs text-white/70 mt-2">February 2026</p>
            </div>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <Card className="p-6 bg-gradient-to-br from-blue-500 to-blue-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <Users className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                <TrendingUp className="w-3 h-3 mr-1" />
                {currentMonth.patientGrowth > 0 ? '+' : ''}{currentMonth.patientGrowth}%
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Patients This Month</p>
              <p className="text-3xl">{currentMonth.patients.toLocaleString()}</p>
              <p className="text-xs text-white/70 mt-2">Checked up this month</p>
            </div>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <Card className="p-6 bg-gradient-to-br from-purple-500 to-purple-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <Calendar className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                <Target className="w-3 h-3 mr-1" />
                Active
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Total Appointments</p>
              <p className="text-3xl">{currentMonth.appointments.toLocaleString()}</p>
              <p className="text-xs text-white/70 mt-2">Including follow-ups</p>
            </div>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <Card className="p-6 bg-gradient-to-br from-green-500 to-green-600 text-white hover:shadow-xl transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6 text-white" />
              </div>
              <Badge className="bg-white/20 text-white border-0">
                <Award className="w-3 h-3 mr-1" />
                Excellent
              </Badge>
            </div>
            <div>
              <p className="text-sm text-white/80 mb-1">Completion Rate</p>
              <p className="text-3xl">{currentMonth.completionRate}%</p>
              <p className="text-xs text-white/70 mt-2">Above target (85%)</p>
            </div>
          </Card>
        </motion.div>
      </div>

      {/* Today's Stats Grid */}
      <div>
        <h3 className="text-lg text-gray-900 mb-4">Today's Performance</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {statCards.map((stat, index) => {
            const Icon = stat.icon;
            const TrendIcon = stat.trend === 'up' ? TrendingUp : TrendingDown;
            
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
                    <div className={`flex items-center gap-1 text-sm ${
                      stat.trend === 'up' ? 'text-green-600' : 'text-red-600'
                    }`}>
                      <TrendIcon className="w-4 h-4" />
                      <span>{stat.change}</span>
                    </div>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600 mb-1">{stat.title}</p>
                    <p className="text-2xl text-gray-900">{stat.value}</p>
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Monthly Revenue & Patients Trend */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-4">Monthly Revenue & Patients Trend</h3>
        <ResponsiveContainer width="100%" height={350}>
          <AreaChart data={mockAnalytics.monthly}>
            <defs>
              <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.8}/>
                <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.1}/>
              </linearGradient>
              <linearGradient id="colorPatients" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8}/>
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.1}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="month" stroke="#666" />
            <YAxis yAxisId="left" stroke="#666" />
            <YAxis yAxisId="right" orientation="right" stroke="#666" />
            <Tooltip 
              contentStyle={{ 
                background: 'white', 
                border: '1px solid #e5e5e5',
                borderRadius: '8px'
              }}
              formatter={(value: any, name: string | number | undefined) => {
                if (String(name) === 'revenue') {
                  return [formatCurrency(value as number), 'Revenue'];
                }
                return [value, 'Patients'];
              }}
            />
            <Legend />
            <Area 
              yAxisId="left"
              type="monotone" 
              dataKey="revenue" 
              stroke="#14b8a6" 
              fillOpacity={1}
              fill="url(#colorRevenue)" 
            />
            <Area 
              yAxisId="right"
              type="monotone" 
              dataKey="patients" 
              stroke="#3b82f6" 
              fillOpacity={1}
              fill="url(#colorPatients)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </Card>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Weekly Revenue */}
        <Card className="p-6">
          <h3 className="text-lg text-gray-900 mb-4">Weekly Revenue</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={mockAnalytics.weekly}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="day" stroke="#666" />
              <YAxis stroke="#666" />
              <Tooltip 
                contentStyle={{ 
                  background: 'white', 
                  border: '1px solid #e5e5e5',
                  borderRadius: '8px'
                }} 
              />
              <Bar dataKey="revenue" fill="url(#colorRevenue)" radius={[8, 8, 0, 0]} />
              <defs>
                <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14b8a6" />
                  <stop offset="100%" stopColor="#0891b2" />
                </linearGradient>
              </defs>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        {/* Peak Hours */}
        <Card className="p-6">
          <h3 className="text-lg text-gray-900 mb-4">Peak Hours</h3>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={mockAnalytics.peakHours}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="hour" stroke="#666" />
              <YAxis stroke="#666" />
              <Tooltip 
                contentStyle={{ 
                  background: 'white', 
                  border: '1px solid #e5e5e5',
                  borderRadius: '8px'
                }} 
              />
              <Line 
                type="monotone" 
                dataKey="count" 
                stroke="#3b82f6" 
                strokeWidth={3}
                dot={{ fill: '#3b82f6', r: 4 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Token Status Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-6 lg:col-span-1">
          <h3 className="text-lg text-gray-900 mb-4">Token Status</h3>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={mockAnalytics.tokensByStatus}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={90}
                paddingAngle={5}
                dataKey="count"
              >
                {mockAnalytics.tokensByStatus.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="space-y-2 mt-4">
            {mockAnalytics.tokensByStatus.map((item) => (
              <div key={item.status} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-gray-600">{item.status}</span>
                </div>
                <span className="text-gray-900">{item.count}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-6 lg:col-span-2">
          <h3 className="text-lg text-gray-900 mb-4">Recent Activity</h3>
          <div className="space-y-4">
            {[
              { 
                action: 'Token #45 completed',
                doctor: 'Dr. Ahmed Khan',
                time: '2 mins ago',
                icon: Users,
                color: 'bg-green-100 text-green-600'
              },
              {
                action: 'New appointment booked',
                doctor: 'Dr. Fatima Malik',
                time: '5 mins ago',
                icon: Calendar,
                color: 'bg-blue-100 text-blue-600'
              },
              {
                action: 'Queue paused temporarily',
                doctor: 'Dr. Sana Zaidi',
                time: '12 mins ago',
                icon: Clock,
                color: 'bg-orange-100 text-orange-600'
              },
              {
                action: 'Token #42 marked as completed',
                doctor: 'Dr. Ahmed Khan',
                time: '18 mins ago',
                icon: Activity,
                color: 'bg-purple-100 text-purple-600'
              }
            ].map((activity, index) => {
              const Icon = activity.icon;
              return (
                <div key={index} className="flex items-center gap-4 p-3 hover:bg-gray-50 rounded-xl transition-colors">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${activity.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-gray-900">{activity.action}</p>
                    <p className="text-xs text-gray-500">{activity.doctor}</p>
                  </div>
                  <span className="text-xs text-gray-500">{activity.time}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Doctor Performance This Month */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-lg text-gray-900">Doctor Performance - February 2026</h3>
            <p className="text-sm text-gray-500 mt-1">Comprehensive analytics for each doctor</p>
          </div>
          <Badge className="bg-gradient-to-r from-teal-500 to-blue-600 text-white border-0">
            <Award className="w-3 h-3 mr-1" />
            Top Performers
          </Badge>
        </div>

        {/* Performance Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-3 px-4 text-sm text-gray-600">Doctor</th>
                <th className="text-right py-3 px-4 text-sm text-gray-600">Patients</th>
                <th className="text-right py-3 px-4 text-sm text-gray-600">Revenue</th>
                <th className="text-right py-3 px-4 text-sm text-gray-600">Rating</th>
                <th className="text-right py-3 px-4 text-sm text-gray-600">Completion</th>
                <th className="text-center py-3 px-4 text-sm text-gray-600">Status</th>
              </tr>
            </thead>
            <tbody>
              {mockAnalytics.doctorPerformance.map((doctor, index) => (
                <motion.tr
                  key={doctor.doctorId}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="border-b border-gray-100 hover:bg-gray-50 transition-colors"
                >
                  <td className="py-4 px-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-blue-600 rounded-full flex items-center justify-center text-white text-sm">
                        {doctor.name.split(' ')[1].charAt(0)}{doctor.name.split(' ')[2]?.charAt(0)}
                      </div>
                      <div>
                        <p className="text-sm text-gray-900">{doctor.name}</p>
                        <p className="text-xs text-gray-500">
                          {index === 0 ? '🏆 Top Revenue' : index === 1 ? '⭐ Best Rated' : 'Active'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-4 text-right">
                    <p className="text-sm text-gray-900">{doctor.patientsServed}</p>
                    <p className="text-xs text-gray-500">patients</p>
                  </td>
                  <td className="py-4 px-4 text-right">
                    <p className="text-sm text-gray-900">{formatCurrency(doctor.revenue)}</p>
                    <p className="text-xs text-green-600">
                      {((doctor.revenue / currentMonth.revenue) * 100).toFixed(1)}%
                    </p>
                  </td>
                  <td className="py-4 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <div className="text-yellow-500">★</div>
                      <p className="text-sm text-gray-900">{doctor.avgRating}</p>
                    </div>
                  </td>
                  <td className="py-4 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="flex-1 max-w-[60px] h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-gradient-to-r from-teal-500 to-blue-600 rounded-full"
                          style={{ width: `${doctor.completionRate}%` }}
                        />
                      </div>
                      <p className="text-sm text-gray-900 min-w-[40px]">{doctor.completionRate}%</p>
                    </div>
                  </td>
                  <td className="py-4 px-4 text-center">
                    <Badge 
                      className={`${
                        doctor.completionRate >= 94 
                          ? 'bg-green-100 text-green-700'
                          : doctor.completionRate >= 90 
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-orange-100 text-orange-700'
                      } border-0`}
                    >
                      {doctor.completionRate >= 94 ? 'Excellent' : doctor.completionRate >= 90 ? 'Good' : 'Average'}
                    </Badge>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-3 gap-4 mt-6 pt-6 border-t border-gray-200">
          <div className="text-center">
            <p className="text-sm text-gray-600 mb-1">Total Patients Served</p>
            <p className="text-2xl text-gray-900">
              {mockAnalytics.doctorPerformance.reduce((sum, doc) => sum + doc.patientsServed, 0).toLocaleString()}
            </p>
          </div>
          <div className="text-center">
            <p className="text-sm text-gray-600 mb-1">Average Rating</p>
            <p className="text-2xl text-gray-900">
              {(mockAnalytics.doctorPerformance.reduce((sum, doc) => sum + doc.avgRating, 0) / 
                mockAnalytics.doctorPerformance.length).toFixed(1)} ★
            </p>
          </div>
          <div className="text-center">
            <p className="text-sm text-gray-600 mb-1">Avg Completion Rate</p>
            <p className="text-2xl text-gray-900">
              {(mockAnalytics.doctorPerformance.reduce((sum, doc) => sum + doc.completionRate, 0) / 
                mockAnalytics.doctorPerformance.length).toFixed(1)}%
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
