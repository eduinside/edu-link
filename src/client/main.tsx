// src/client/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { warmDashboard } from './components/api-cache';

// 대시보드(편집기 제외)로 바로 들어오면 첫 화면 자료를 코드 조각과 함께 받기 시작한다
if (/^\/dashboard(\/(?!sites\/)|$)/.test(window.location.pathname)) warmDashboard();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
