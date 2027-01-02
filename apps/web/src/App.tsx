import { useEffect } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { ThemeProvider } from './lib/theme';
import { Layout } from './components/Layout';
import { ArchiveLayout } from './components/ArchiveLayout';
import { HomePage } from './pages/HomePage';
import { ArchiveCatalogView } from './pages/ArchiveCatalogView';
import { FiguresDirectoryView } from './pages/FiguresDirectoryView';
import { FigureDetailView } from './pages/FigureDetailView';
import { ChronicleView } from './pages/ChronicleView';
import { EventPage } from './pages/EventPage';
import { MethodologyPage } from './pages/MethodologyPage';

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.has('entry')) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, search]);
  return null;
}

export function App() {
  return (
    <ThemeProvider>
      <HashRouter>
        <ScrollToTop />
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/archive" element={<ArchiveLayout />}>
              <Route index element={<ArchiveCatalogView />} />
              <Route path="figures" element={<FiguresDirectoryView />} />
              <Route path="figures/:figureId" element={<FigureDetailView />} />
              <Route path="chronicle" element={<ChronicleView />} />
              <Route path="chronicle/:year" element={<ChronicleView />} />
            </Route>
            <Route path="/event/:id" element={<EventPage />} />
            <Route path="/event/:id/*" element={<EventPage />} />
            <Route path="/events/:id" element={<EventPage />} />
            <Route path="/events/:id/*" element={<EventPage />} />
            <Route path="/methodology" element={<MethodologyPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </ThemeProvider>
  );
}

export default App;
