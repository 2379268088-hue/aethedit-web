import { useLayoutEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import HomePage from './pages/HomePage';
import ProjectsPage from './pages/ProjectsPage';
import CodePage from './pages/CodePage';
import PhotosPage from './pages/PhotosPage';
import ReminderPage from './pages/ReminderPage';
import AboutPage from './pages/AboutPage';
import VisitPage from './pages/VisitPage';
import MorePage from './pages/MorePage';

function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    if (!('scrollRestoration' in window.history)) return;

    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';

    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

export function App() {
  return (
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <AuthProvider>
            <ScrollToTop />

            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/code" element={<CodePage />} />
              <Route path="/photos" element={<PhotosPage />} />
              <Route path="/reminder" element={<ReminderPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/visit" element={<VisitPage />} />
              <Route path="/more" element={<MorePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MotionConfig>
    </BrowserRouter>
  );
}

export default App;
