import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  User, 
  Clock, 
  Users, 
  Pause, 
  Play,
  CheckCircle2,
  AlertCircle,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { mockDoctors, mockTokens } from '../../data/mockData';

interface DoctorQueueCard {
  doctorId: string;
  doctorName: string;
  specialization: string;
  currentToken: number | null;
  currentPatient: string | null;
  upcomingTokens: Array<{ tokenNumber: number; patientName: string; eta: string }>;
  totalWaiting: number;
  status: 'active' | 'paused' | 'completed';
  avgWaitTime: string;
}

export function LiveQueueDisplay() {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Update time every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Prepare doctor queue data
  const doctorQueues: DoctorQueueCard[] = mockDoctors.slice(0, 6).map(doctor => {
    const doctorTokens = mockTokens.filter(t => t.doctorId === doctor.id);
    const activeToken = doctorTokens.find(t => t.status === 'In Progress');
    const pendingTokens = doctorTokens
      .filter(t => t.status === 'Pending' || t.status === 'Checked-In')
      .slice(0, 3);
    
    return {
      doctorId: doctor.id,
      doctorName: doctor.name,
      specialization: doctor.specialization,
      currentToken: activeToken?.tokenNumber || null,
      currentPatient: activeToken?.patientName || null,
      upcomingTokens: pendingTokens.map(t => ({
        tokenNumber: t.tokenNumber,
        patientName: t.patientName,
        eta: t.eta
      })),
      totalWaiting: pendingTokens.length,
      status: activeToken ? 'active' : pendingTokens.length > 0 ? 'paused' : 'completed',
      avgWaitTime: doctor.avgServiceDuration + ' mins'
    };
  });

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', { 
      hour: '2-digit', 
      minute: '2-digit',
      second: '2-digit',
      hour12: true 
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-teal-500 to-blue-600 rounded-3xl p-6 text-white shadow-lg">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl mb-2">Live Queue Display</h1>
            <p className="text-white/80">Real-time token monitoring for all doctors</p>
          </div>
          <div className="text-right">
            <div className="text-4xl mb-1">{formatTime(currentTime)}</div>
            <div className="flex items-center gap-2 justify-end">
              <div className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-green-400 animate-pulse' : 'bg-gray-400'}`} />
              <span className="text-sm text-white/80">
                {autoRefresh ? 'Auto-refreshing' : 'Paused'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Doctor Queue Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        {doctorQueues.map((queue, index) => (
          <motion.div
            key={queue.doctorId}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
          >
            <Card className={`p-6 relative overflow-hidden ${
              queue.status === 'active' 
                ? 'ring-2 ring-green-500 shadow-lg' 
                : queue.status === 'paused'
                ? 'ring-2 ring-orange-400'
                : 'ring-2 ring-gray-300'
            }`}>
              {/* Status Indicator */}
              <div className="absolute top-0 right-0 w-24 h-24 -mr-12 -mt-12 rotate-45">
                <div className={`w-full h-full ${
                  queue.status === 'active' 
                    ? 'bg-gradient-to-br from-green-400 to-green-600' 
                    : queue.status === 'paused'
                    ? 'bg-gradient-to-br from-orange-400 to-orange-600'
                    : 'bg-gradient-to-br from-gray-400 to-gray-600'
                }`} />
              </div>

              {/* Doctor Info */}
              <div className="mb-4 pb-4 border-b border-gray-200">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl flex items-center justify-center text-white">
                      <User className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-lg text-gray-900">{queue.doctorName}</h3>
                      <p className="text-sm text-gray-600">{queue.specialization}</p>
                    </div>
                  </div>
                  <Badge 
                    className={`${
                      queue.status === 'active' 
                        ? 'bg-green-100 text-green-700' 
                        : queue.status === 'paused'
                        ? 'bg-orange-100 text-orange-700'
                        : 'bg-gray-100 text-gray-700'
                    } border-0`}
                  >
                    {queue.status === 'active' && <Play className="w-3 h-3 mr-1" />}
                    {queue.status === 'paused' && <Pause className="w-3 h-3 mr-1" />}
                    {queue.status === 'completed' && <CheckCircle2 className="w-3 h-3 mr-1" />}
                    {queue.status.charAt(0).toUpperCase() + queue.status.slice(1)}
                  </Badge>
                </div>
              </div>

              {/* Current Token - Large Display */}
              <AnimatePresence mode="wait">
                {queue.currentToken ? (
                  <motion.div
                    key={`current-${queue.currentToken}`}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }}
                    className="bg-gradient-to-br from-teal-500 to-blue-600 rounded-2xl p-6 mb-4"
                  >
                    <div className="text-center text-white">
                      <div className="text-sm mb-2 text-white/80">Now Serving</div>
                      <motion.div 
                        className="text-6xl mb-3"
                        animate={{ scale: [1, 1.05, 1] }}
                        transition={{ duration: 2, repeat: Infinity }}
                      >
                        {queue.currentToken}
                      </motion.div>
                      <div className="text-lg">{queue.currentPatient}</div>
                      <div className="flex items-center justify-center gap-2 mt-3 text-white/80">
                        <Clock className="w-4 h-4" />
                        <span className="text-sm">Avg: {queue.avgWaitTime}</span>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="no-current"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="bg-gray-100 rounded-2xl p-6 mb-4 text-center"
                  >
                    <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                    <div className="text-gray-600">No Active Token</div>
                    <div className="text-sm text-gray-500 mt-1">
                      {queue.totalWaiting > 0 ? 'Ready to serve next' : 'All patients served'}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Upcoming Tokens */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <Users className="w-4 h-4" />
                    <span>Next in Queue</span>
                  </div>
                  <Badge className="bg-blue-100 text-blue-700 border-0">
                    {queue.totalWaiting} waiting
                  </Badge>
                </div>

                <div className="space-y-2">
                  {queue.upcomingTokens.length > 0 ? (
                    queue.upcomingTokens.map((token, idx) => (
                      <motion.div
                        key={token.tokenNumber}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.1 }}
                        className="flex items-center justify-between p-3 bg-blue-50 rounded-xl"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-blue-200 rounded-xl flex items-center justify-center text-blue-900">
                            {token.tokenNumber}
                          </div>
                          <div>
                            <div className="text-sm text-gray-900">{token.patientName}</div>
                            <div className="text-xs text-gray-500">ETA: {token.eta}</div>
                          </div>
                        </div>
                        <Badge className="bg-blue-200 text-blue-800 border-0 text-xs">
                          #{idx + 1}
                        </Badge>
                      </motion.div>
                    ))
                  ) : (
                    <div className="text-center py-4 text-sm text-gray-500">
                      No patients waiting
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Stats */}
              <div className="mt-4 pt-4 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500">
                <div className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>Avg: {queue.avgWaitTime}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  <span>{queue.totalWaiting} in queue</span>
                </div>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Summary Footer */}
      <Card className="p-6 bg-gradient-to-br from-gray-50 to-gray-100">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-center">
          <div>
            <div className="text-sm text-gray-600 mb-1">Active Doctors</div>
            <div className="text-3xl text-gray-900">
              {doctorQueues.filter(q => q.status === 'active').length}
            </div>
          </div>
          <div>
            <div className="text-sm text-gray-600 mb-1">Total Waiting</div>
            <div className="text-3xl text-gray-900">
              {doctorQueues.reduce((sum, q) => sum + q.totalWaiting, 0)}
            </div>
          </div>
          <div>
            <div className="text-sm text-gray-600 mb-1">Tokens Served Today</div>
            <div className="text-3xl text-gray-900">
              {mockTokens.filter(t => t.status === 'Completed').length}
            </div>
          </div>
          <div>
            <div className="text-sm text-gray-600 mb-1">Avg Wait Time</div>
            <div className="text-3xl text-gray-900">18 min</div>
          </div>
        </div>
      </Card>
    </div>
  );
}
