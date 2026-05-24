import { useState } from 'react';
import { motion } from 'motion/react';
import { 
  Play, 
  Pause, 
  SkipForward, 
  CheckCircle2, 
  XCircle,
  Clock,
  Users,
  AlertCircle
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { mockTokens, mockDoctors } from '../../data/mockData';
import { toast } from 'sonner';

export function QueueManagement() {
  const [selectedDoctor, setSelectedDoctor] = useState('doc-1');
  const [queuePaused, setQueuePaused] = useState(false);
  const [tokens, setTokens] = useState(mockTokens);

  const doctor = mockDoctors.find(d => d.id === selectedDoctor);
  const doctorTokens = tokens.filter(t => t.doctorId === selectedDoctor);
  const activeToken = doctorTokens.find(t => t.status === 'In Progress');
  const pendingTokens = doctorTokens.filter(t => t.status === 'Pending' || t.status === 'Checked-In');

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
    'Cancelled': 'bg-red-100 text-red-700 border-red-200',
    'Skipped': 'bg-gray-100 text-gray-700 border-gray-200',
    'Rescheduled': 'bg-orange-100 text-orange-700 border-orange-200'
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl text-gray-900 mb-2">Queue Management</h2>
        <p className="text-gray-500">Manage patient queues in real-time</p>
      </div>

      {/* Doctor Selection */}
      <Card className="p-6">
        <Label className="mb-2 block">Select Doctor</Label>
        <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
          <SelectTrigger className="w-full h-12">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {mockDoctors.map((doc) => (
              <SelectItem key={doc.id} value={doc.id}>
                {doc.name} - {doc.specialization}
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
              <p className="text-sm text-blue-700 mb-1">Total Today</p>
              <p className="text-3xl text-blue-900">{doctorTokens.length}</p>
            </div>
            <Users className="w-10 h-10 text-blue-600" />
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-yellow-50 to-yellow-100 border-yellow-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-yellow-700 mb-1">Pending</p>
              <p className="text-3xl text-yellow-900">{pendingTokens.length}</p>
            </div>
            <Clock className="w-10 h-10 text-yellow-600" />
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-green-50 to-green-100 border-green-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-green-700 mb-1">Completed</p>
              <p className="text-3xl text-green-900">
                {doctorTokens.filter(t => t.status === 'Completed').length}
              </p>
            </div>
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-purple-50 to-purple-100 border-purple-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-purple-700 mb-1">In Progress</p>
              <p className="text-3xl text-purple-900">{activeToken ? 1 : 0}</p>
            </div>
            <AlertCircle className="w-10 h-10 text-purple-600" />
          </div>
        </Card>
      </div>

      {/* Active Token */}
      {activeToken && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Card className="p-6 bg-gradient-to-br from-purple-50 to-blue-50 border-purple-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg text-gray-900">Currently Serving</h3>
              <Badge className="bg-purple-600 text-white animate-pulse">
                In Progress
              </Badge>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-4xl text-purple-900 mb-2">
                  Token #{activeToken.tokenNumber}
                </div>
                <p className="text-lg text-gray-900">{activeToken.patientName}</p>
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
            <h3 className="text-lg text-gray-900 mb-1">Queue Controls</h3>
            <p className="text-sm text-gray-600">
              {queuePaused ? 'Queue is currently paused' : 'Queue is running'}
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
        <h3 className="text-lg text-gray-900 mb-4">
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
                  <div className="text-2xl text-gray-900">#{token.tokenNumber}</div>
                  <div>
                    <p className="text-gray-900">{token.patientName}</p>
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
              No pending tokens in queue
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
