import { AppState, Platform } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { resolvePrimaryApiUrl } from '@/config/api';
import { tokenStorage } from '@/lib/storage/secureStorage';
import { envConfig } from '@/config/env.config';

let socket: Socket | null = null;
let currentSocketToken: string | null = null;
let lastAuthRefreshAttempt = 0;

export function getSocketUrl(): string {
  const envSocket = envConfig.socketUrl;
  if (envSocket) {
    if (!envSocket.includes('localhost') && !envSocket.includes('127.0.0.1')) {
      return envSocket;
    }
    const apiUrl = resolvePrimaryApiUrl();
    const hostMatch = apiUrl.match(/^https?:\/\/([^/:]+)/);
    if (hostMatch && hostMatch[1] && hostMatch[1] !== 'localhost') {
      return envSocket.replace(/localhost|127\.0\.0\.1/, hostMatch[1]);
    }
    return envSocket;
  }
  const apiUrl = resolvePrimaryApiUrl();
  return apiUrl.replace(/\/api\/v1\/?$/, '');
}

async function tryRefreshTokenForSocket(): Promise<boolean> {
  const now = Date.now();
  if (now - lastAuthRefreshAttempt < 5000) return false;
  lastAuthRefreshAttempt = now;

  const refreshToken = tokenStorage.getRefreshToken();
  const baseUrl = resolvePrimaryApiUrl().replace(/\/+$/, '');
  if (!refreshToken || !baseUrl) return false;

  try {
    const res = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const json = await res.json();
    const newAccess = json?.data?.accessToken || json?.accessToken;
    const newRefresh = json?.data?.refreshToken || json?.refreshToken;
    if (!newAccess) return false;

    tokenStorage.setAccessToken(newAccess);
    if (newRefresh) {
      tokenStorage.setRefreshToken(newRefresh);
    }
    refreshAppSocketAuth();
    return true;
  } catch {
    return false;
  }
}

export function refreshAppSocketAuth(): void {
  const token = tokenStorage.getAccessToken();
  if (!socket || !token) return;
  currentSocketToken = token;
  socket.io.opts.extraHeaders = {
    authorization: `Bearer ${token}`,
  };
  if (Platform.OS === 'web' || AppState.currentState !== 'background') {
    if (socket.connected) {
      socket.disconnect();
    }
    socket.connect();
  }
}

export function initAppSocket(): Socket | null {
  const token = tokenStorage.getAccessToken();
  if (!token) {
    if (socket) {
      socket.disconnect();
      socket = null;
      currentSocketToken = null;
    }
    return null;
  }

  // Reuse existing socket instance (preserve attached listeners across screens)
  if (socket) {
    if (currentSocketToken !== token) {
      currentSocketToken = token;
      socket.io.opts.extraHeaders = {
        authorization: `Bearer ${token}`,
      };
      if (Platform.OS === 'web' || AppState.currentState !== 'background') {
        if (socket.connected) {
          socket.disconnect();
        }
        socket.connect();
      }
    } else if (
      socket.disconnected &&
      (Platform.OS === 'web' || AppState.currentState !== 'background')
    ) {
      socket.connect();
    }
    return socket;
  }

  currentSocketToken = token;
  const socketUrl = getSocketUrl();

  try {
    socket = io(socketUrl, {
      path: '/socket.io',
      auth: (cb) => {
        cb({ token: tokenStorage.getAccessToken() || '' });
      },
      extraHeaders: {
        authorization: `Bearer ${token}`,
      },
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 5000,
      autoConnect: true,
      timeout: 10000,
    });

    socket.on('connect', () => {
      // Connected to real-time gateway
    });

    socket.on('connect_error', (err) => {
      console.warn('Real-time socket connect notice:', err.message);
      if (
        err?.message &&
        (err.message.includes('Authentication error') ||
          err.message.toLowerCase().includes('expired') ||
          err.message.toLowerCase().includes('invalid'))
      ) {
        void tryRefreshTokenForSocket();
      }
    });

    return socket;
  } catch (err: any) {
    console.warn('Failed to initialize socket:', err.message);
    return null;
  }
}

export function getAppSocket(): Socket | null {
  if (
    socket &&
    socket.disconnected &&
    tokenStorage.getAccessToken() &&
    (Platform.OS === 'web' || AppState.currentState !== 'background')
  ) {
    socket.connect();
  }
  return socket;
}

export function pauseAppSocket(): void {
  if (socket?.connected) {
    socket.disconnect();
  }
}

export function disconnectAppSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
    currentSocketToken = null;
  }
}
