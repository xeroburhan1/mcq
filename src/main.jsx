import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { Router, AppProvider, useRouter, useApp, match, Link } from './lib/app.jsx';
import { Spinner } from './ui/kit.jsx';
import Home from './student/Home.jsx';
import { AuthPage } from './student/Auth.jsx';
import ExamDetail from './student/Exam.jsx';
import Run from './student/Run.jsx';
import { Done, Result } from './student/Result.jsx';
import Review from './student/Review.jsx';
import Profile from './student/Profile.jsx';
import Shell from './student/Shell.jsx';

const Admin = lazy(() => import('./admin/Admin.jsx'));

function NotFound() {
  return <Shell><div className="empty" style={{ padding: '80px 16px' }}><b>Page not found</b><Link to="/" className="btn pri" style={{ marginTop: 14 }}>Go home</Link></div></Shell>;
}

function Routes() {
  const { path } = useRouter();
  const { user } = useApp();
  if (user === undefined) return <div className="wrap center" style={{ paddingTop: 90 }}><Spinner /></div>;
  if (path === '/admin' || path.startsWith('/admin/')) return <Suspense fallback={<div className="wrap center" style={{ paddingTop: 90 }}><Spinner /></div>}><Admin /></Suspense>;
  let p;
  if (path === '/') return <Home />;
  if (path === '/login') return <AuthPage mode="login" />;
  if (path === '/register') return <AuthPage mode="register" />;
  if (path === '/me') return <Profile />;
  if ((p = match('/e/:slug', path))) return <ExamDetail slug={p.slug} />;
  if ((p = match('/e/:slug/run', path))) return <Run slug={p.slug} />;
  if ((p = match('/e/:slug/done', path))) return <Done slug={p.slug} />;
  if ((p = match('/e/:slug/result', path))) return <Result slug={p.slug} />;
  if ((p = match('/e/:slug/review', path))) return <Review slug={p.slug} />;
  return <NotFound />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode><Router><AppProvider><Routes /></AppProvider></Router></StrictMode>
);
