import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '../data/auth';
import { isFirebaseConfigured } from '../data/firebase';
import { DataProvider } from '../data/store';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { Dashboard } from '../features/dashboard/Dashboard';
import { EditorProvider } from '../features/editor/TaskEditor';
import { GcalProvider } from '../features/gcal/GcalSync';
import { SettingsPage } from '../features/settings/SettingsPage';
import { NotesPage } from '../features/notes/NotesPage';
import { ShiftsPage } from '../features/shifts/ShiftsPage';
import { CompletionProvider } from '../features/tasks/completion';
import { TasksPage } from '../features/tasks/TasksPage';
import { ToastProvider } from '../ui/toast';
import { LoginScreen, SetupScreen } from './LoginScreen';
import { Shell } from './Shell';
import { UpdateBanner } from './UpdateBanner';

// Diagramm-Bibliothek nur laden, wenn die Statistik geöffnet wird
const StatsPage = lazy(() => import('../features/stats/StatsPage').then((m) => ({ default: m.StatsPage })));

export function App() {
  return (
    <ToastProvider>
      <UpdateBanner />
      {isFirebaseConfigured ? (
        <AuthProvider>
          <Gate />
        </AuthProvider>
      ) : (
        <SetupScreen />
      )}
    </ToastProvider>
  );
}

function Gate() {
  const { state } = useAuth();
  if (state.status === 'loading') {
    return (
      <div className="grid h-full place-items-center">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-14 animate-pulse" />
      </div>
    );
  }
  if (state.status === 'signedOut') return <LoginScreen />;
  return (
    <DataProvider key={state.user.uid} uid={state.user.uid}>
      <GcalProvider>
      <HashRouter>
        <CompletionProvider>
          <EditorProvider>
            <Shell>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/aufgaben" element={<TasksPage />} />
                <Route path="/kalender" element={<CalendarPage />} />
                <Route path="/dienstplan" element={<ShiftsPage />} />
                <Route path="/notizen" element={<NotesPage />} />
                <Route path="/statistik" element={<Suspense fallback={null}><StatsPage /></Suspense>} />
                <Route path="/einstellungen" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Shell>
          </EditorProvider>
        </CompletionProvider>
      </HashRouter>
      </GcalProvider>
    </DataProvider>
  );
}
