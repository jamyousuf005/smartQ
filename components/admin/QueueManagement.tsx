'use client';

import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Play, 
  Pause, 
  SkipForward, 
  CheckCircle2, 
  Clock,
  Users,
  AlertCircle,
  Stethoscope,
  RefreshCw
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Skeleton } from '../ui/skeleton';
import { toast } from 'sonner';

interface DoctorItem {
  id: string;
  name: string;
  specialization: string;
  consultationFee: number;
  avgServiceDuration: number;
  maxTokensPerDay: number;
  workingDays: string[];
  startTime: string;
  endTime: string;
}

interface TokenItem {
  id: string;
  tokenNumber: number;
  patientName: string;
  appointmentTime: string;
  status: 'Pending' | 'Checked-In' | 'In Progress' | 'Completed' | 'Skipped';
  eta: string;
}

export function QueueManagement() {
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<string>('');
  const [queuePaused, setQueuePaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tokens, setTokens] = useState<TokenItem[]>([]);

  // Fetch real doctor roster for this clinic
  useEffect(() => {
    async function fetchDoctors() {
      try {
        const res = await fetch('/api/admin/doctors');
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setDoctors(json.data);
          if (json.data.length > 0) {
            setSelectedDoctor(json.data[0].id);
          }
        }
      } catch (err) {
        console.error('Failed to fetch doctor roster for queue management:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchDoctors();
  }, []);

  const doctor = doctors.find(d => d.id === selectedDoctor);
  const activeToken = tokens.find(t => t.status === 'In Progress');
  const pendingTokens = tokens.filter(t => t.status === 'Pending' || t.status === 'Checked-In');

  const handleNextPatient = () => {
    if (activeToken) {
      setTokens(tokens.map(t => 
        t.id === activeToken.id ? { ...t, status: 'Completed' as const } : t
      ));
    }
    
    const nextToken = pendingTokens[0];
    if (nextToken) {
      setTokens(tokens.map(t => 
        t.id === nextToken.id ? { ...t, status: 'In Progress' as const } : t
      ));
      toast.success(`Token #${nextToken.tokenNumber} is now in progress`);
    } else {
      toast.info('No more pending tokens in queue');
    }
  };

  const handleSkipPatient = () => {
    if (activeToken) {
      setTokens(tokens.map(t => 
        t.id === activeToken.id ? { ...t, status: 'Skipped' as const } : t
      ));
      toast.info(`Token #${activeToken.tokenNumber} has been skipped`);
    }
  };

  const handleTogglePause = () => {
    setQueuePaused(!queuePaused);
    toast.info(queuePaused ? 'Queue resumed' : 'Queue paused');
  };

  const handleMarkCompleted = (tokenId: string) => {
    setTokens(tokens.map(t => 
      t.id === tokenId ? { ...t, status: 'Completed' as const } : t
    ));
    const token = tokens.find(t => t.id === tokenId);
    toast.success(`Token #${token?.tokenNumber} marked as completed`);
  };

  const statusColors: Record<string, string> = {
    'Pending': 'bg-yellow-100 text-yellow-700 border-yellow-200',
    'Checked-In': 'bg-blue-100 text-blue-700 border-blue-200',
    'In Progress': 'bg-purple-100 text-purple-700 border-purple-200',
    'Completed': 'bg-green-100 text-green-700 border-green-200',
    'Skipped': 'bg-gray-100 text-gray-700 border-gray-200',
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <Skeleton className="h-8 w-64 mb-2" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Card className="p-6">
          <Skeleton className="h-4 w-40 mb-3" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <Card key={n} className="p-4">
              <Skeleton className="h-16 w-full" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (doctors.length === 0) {
    return (
      <Card className="p-12 text-center">
        <Stethoscope className="w-16 h-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-gray-900 mb-2">No Doctors Registered Yet</h3>
        <p className="text-sm text-gray-500 max-w-md mx-auto mb-6">
          Please add your clinic's doctors in the Doctor Management tab before managing live patient queues.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl text-gray-900 font-bold mb-1">Queue Management</h2>
        <p className="text-sm text-gray-500">Manage live patient queue operations and status in real-time</p>
      </div>

      {/* Doctor Selection */}
      <Card className="p-6">
        <Label className="mb-2 block font-semibold text-gray-900">Select Registered Doctor</Label>
        <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
          <SelectTrigger className="w-full h-12 text-base">
            <SelectValue placeholder="Select a doctor" />
          </SelectTrigger>
          <SelectContent>
            {doctors.map((doc) => (
              <SelectItem key={doc.id} value={doc.id}>
                {doc.name} — {doc.specialization} (Fee: PKR {doc.consultationFee})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Card>

      {/* Queue Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-blue-700 mb-1 font-medium">Total Today</p>
              <p className="text-3xl font-bold text-blue-900">{tokens.length}</p>
            </div>
            <Users className="w-10 h-10 text-blue-600" />
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-yellow-50 to-yellow-100 border-yellow-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-yellow-700 mb-1 font-medium">Pending</p>
              <p className="text-3xl font-bold text-yellow-900">{pendingTokens.length}</p>
            </div>
            <Clock className="w-10 h-10 text-yellow-600" />
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-green-50 to-green-100 border-green-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-green-700 mb-1 font-medium">Completed</p>
              <p className="text-3xl font-bold text-green-900">
                {tokens.filter(t => t.status === 'Completed').length}
              </p>
            </div>
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-purple-50 to-purple-100 border-purple-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-purple-700 mb-1 font-medium">In Progress</p>
              <p className="text-3xl font-bold text-purple-900">{activeToken ? 1 : 0}</p>
            </div>
            <AlertCircle className="w-10 h-10 text-purple-600" />
          </div>
        </Card>
      </div>

      {/* Active Token */}
      {activeToken && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-6 bg-gradient-to-br from-purple-50 to-blue-50 border-purple-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">Currently Serving</h3>
              <Badge className="bg-purple-600 text-white animate-pulse">
                In Progress
              </Badge>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-4xl font-bold text-purple-900 mb-1">
                  Token #{activeToken.tokenNumber}
                </div>
                <p className="text-lg font-semibold text-gray-900">{activeToken.patientName}</p>
                <p className="text-sm text-gray-600">{activeToken.appointmentTime}</p>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={handleSkipPatient}
                  variant="outline"
                  className="border-orange-600 text-orange-600 hover:bg-orange-50"
                >
                  <SkipForward className="w-5 h-5 mr-2" />
                  Skip
                </Button>
                <Button
                  onClick={handleNextPatient}
                  className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white"
                >
                  <CheckCircle2 className="w-5 h-5 mr-2" />
                  Complete & Next
                </Button>
              </div>
            </div>
          </Card>
        </motion.div>
      )}

      {/* Queue Controls */}
      <Card className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">Queue Controls</h3>
            <p className="text-sm text-gray-600">
              {queuePaused ? 'Queue is currently paused' : 'Queue is running normally'}
            </p>
          </div>
          <Button
            onClick={handleTogglePause}
            variant={queuePaused ? 'default' : 'outline'}
            className={queuePaused 
              ? 'bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white'
              : 'border-orange-600 text-orange-600 hover:bg-orange-50'
            }
          >
            {queuePaused ? (
              <>
                <Play className="w-5 h-5 mr-2" />
                Resume Queue
              </>
            ) : (
              <>
                <Pause className="w-5 h-5 mr-2" />
                Pause Queue
              </>
            )}
          </Button>
        </div>
      </Card>

      {/* Pending Queue */}
      <Card className="p-6">
        <h3 className="text-lg font-bold text-gray-900 mb-4">
          Pending Queue ({pendingTokens.length})
        </h3>
        
        <div className="space-y-3">
          {pendingTokens.length > 0 ? (
            pendingTokens.map((token, index) => (
              <motion.div
                key={token.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05 }}
                className={`flex items-center justify-between p-4 rounded-xl border-2 ${statusColors[token.status]}`}
              >
                <div className="flex items-center gap-4">
                  <div className="text-2xl font-bold text-gray-900">#{token.tokenNumber}</div>
                  <div>
                    <p className="font-semibold text-gray-900">{token.patientName}</p>
                    <p className="text-sm text-gray-600">{token.appointmentTime}</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  <Badge className={statusColors[token.status]}>
                    {token.status}
                  </Badge>
                  <span className="text-sm text-gray-600">{token.eta}</span>
                  <Button
                    onClick={() => handleMarkCompleted(token.id)}
                    variant="outline"
                    size="sm"
                    className="border-green-600 text-green-600 hover:bg-green-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </Button>
                </div>
              </motion.div>
            ))
          ) : (
            <div className="text-center py-12 text-gray-500">
              No pending tokens in queue for {doctor?.name || 'selected doctor'}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return <label className={`text-sm text-gray-700 ${className || ''}`}>{children}</label>;
}
