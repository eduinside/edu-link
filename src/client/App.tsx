import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import NotFound from './pages/NotFound';

// 화면마다 따로 받는다: 편집기 주소로 바로 들어오면 대시보드·첫 화면 코드는 받지 않음
// (docs/editor-perf-research.md §3 F)
const Landing = lazy(() => import('./pages/Landing'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SiteEditor = lazy(() => import('./pages/SiteEditor'));

function EditorFallback() {
  return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>편집기를 불러오는 중…</div>;
}

function PageFallback() {
  return <div style={{ minHeight: '100vh', background: '#f8fafc' }} />;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Suspense fallback={<PageFallback />}><Landing /></Suspense>} />
        <Route path="/dashboard" element={<Suspense fallback={<PageFallback />}><Dashboard /></Suspense>} />
        <Route path="/dashboard/sites/:id" element={<Suspense fallback={<EditorFallback />}><SiteEditor /></Suspense>} />
        <Route path="/dashboard/:tab" element={<Suspense fallback={<PageFallback />}><Dashboard /></Suspense>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
