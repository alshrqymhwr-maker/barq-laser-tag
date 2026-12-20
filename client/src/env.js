// Real build: Socket.IO to the LAN server + the device camera.
import { io } from 'socket.io-client';
import { startCamera } from './camera.js';
import { VideoSampler } from './detector.js';

export const DEMO = false;
export const connect = () => io({ transports: ['websocket', 'polling'] });
export const makeSampler = video => new VideoSampler(video);
export const openCamera = video => startCamera(video);
