import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001';

// Global singleton socket instance to prevent multiple connections
let globalSocket: Socket | null = null;

export function useSocket(roomId?: string, roomType?: 'clinic' | 'doctor') {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!globalSocket) {
      globalSocket = io(API_URL, {
        transports: ['websocket'],
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
      });
    }

    setSocket(globalSocket);

    const onConnect = () => setIsConnected(true);
    const onDisconnect = () => setIsConnected(false);

    if (globalSocket.connected) {
      setIsConnected(true);
    }

    globalSocket.on('connect', onConnect);
    globalSocket.on('disconnect', onDisconnect);

    return () => {
      if (globalSocket) {
        globalSocket.off('connect', onConnect);
        globalSocket.off('disconnect', onDisconnect);
      }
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
