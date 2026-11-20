import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { createClient } from '@/lib/supabase/client';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001';

// Global singleton socket instance to prevent multiple connections
let globalSocket: Socket | null = null;

export function useSocket(roomId?: string, roomType?: 'clinic' | 'doctor') {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!globalSocket) {
      const supabase = createClient();
      globalSocket = io(API_URL, {
        transports: ['websocket'],
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        auth: (callback) => {
          void supabase.auth.getSession().then(({ data: { session } }) => {
            callback({ token: session?.access_token });
          });
        },
      });
    }

    const socketInstance = globalSocket;
    queueMicrotask(() => setSocket(socketInstance));

    const onConnect = () => setIsConnected(true);
    const onDisconnect = () => setIsConnected(false);

    socketInstance.on('connect', onConnect);
    socketInstance.on('disconnect', onDisconnect);
    if (socketInstance.connected) queueMicrotask(onConnect);

    return () => {
      socketInstance.off('connect', onConnect);
      socketInstance.off('disconnect', onDisconnect);
    };
  }, []);

  useEffect(() => {
    if (socket && isConnected && roomId && roomType) {
      const joinEvent = `join:${roomType}`;
      socket.emit(joinEvent, roomId);
      console.log(`[WebSocket] Joined ${roomType} room: ${roomId}`);
    }
  }, [socket, isConnected, roomId, roomType]);

  return { socket, isConnected };
}
