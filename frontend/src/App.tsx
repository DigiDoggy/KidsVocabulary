import { useRef, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Spinner } from './components/ui';
import { LoginPage, RegisterPage } from './features/auth/AuthPages';
import { ChildHome } from './features/child/ChildHome';
import { ChildLayout } from './features/child/ChildLayout';
import { GamePage } from './features/child/GamePage';
import { GardenPage } from './features/child/GardenPage';
import { TrainingPage } from './features/child/TrainingPage';
import { ColouringGame } from './features/little/ColouringGame';
import { CountingGame } from './features/little/CountingGame';
import { FindLetter } from './features/little/FindLetter';
import { FindNumber } from './features/little/FindNumber';
import { FirstSound } from './features/little/FirstSound';
import { LetterIntro } from './features/little/LetterIntro';
import { LittleHome } from './features/little/LittleHome';
import { LittleLayout } from './features/little/LittleLayout';
import { MemoryGame } from './features/little/MemoryGame';
import { NumbersGame } from './features/little/NumbersGame';
import { PuzzleGame } from './features/little/PuzzleGame';
import { ShadowsGame } from './features/little/ShadowsGame';
import { SortingGame } from './features/little/SortingGame';
import { StickerAlbum } from './features/little/StickerAlbum';
import { TracingGame } from './features/little/TracingGame';
import { ChildFormPage } from './features/parent/ChildFormPage';
import { ChildPage } from './features/parent/ChildPage';
import { GameTaskPage } from './features/parent/GameTaskPage';
import { ChildrenPage } from './features/parent/ChildrenPage';
import { MonthPage } from './features/parent/MonthPage';
import { ParentLayout } from './features/parent/ParentLayout';
import { ProfilePicker } from './features/parent/ProfilePicker';
import { SettingsPage } from './features/parent/SettingsPage';
import { WeekPage } from './features/parent/WeekPage';
import { I18nProvider, type UiLanguage } from './i18n/I18nProvider';

/** Sends each mode to its own area: anonymous → login, child mode → child screens, parent → parent screens. */
function Guard({ need, children }: { need: 'anonymous' | 'PARENT' | 'CHILD'; children: ReactNode }) {
  const auth = useAuth();
  // remembered so that returning from child mode opens that child's page
  const lastChildId = useRef<number | null>(null);
  if (auth.status === 'signed-in' && auth.childId !== null) {
    lastChildId.current = auth.childId;
  }
  if (auth.status === 'loading') {
    return (
      <main className="content">
        <Spinner />
      </main>
    );
  }
  const current = auth.status === 'anonymous' ? 'anonymous' : auth.mode;
  if (current === need) {
    return <>{children}</>;
  }
  const parentHome = need === 'CHILD' && lastChildId.current !== null ? `/children/${lastChildId.current}` : '/';
  const home = current === 'anonymous' ? '/login' : current === 'CHILD' ? '/child' : parentHome;
  return <Navigate to={home} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Guard need="anonymous"><LoginPage /></Guard>} />
      <Route path="/register" element={<Guard need="anonymous"><RegisterPage /></Guard>} />
      <Route path="/child" element={<Guard need="CHILD"><ChildLayout /></Guard>}>
        <Route index element={<ChildHome />} />
        <Route path="train" element={<TrainingPage key="week" />} />
        <Route path="garden" element={<GardenPage />} />
        <Route path="garden/water" element={<TrainingPage key="garden" source="garden" />} />
        <Route path="play/week/:mode" element={<GamePage key="week" source="week" />} />
        <Route path="play/task/:taskId" element={<GamePage key="task" source="task" />} />
        <Route path="little" element={<LittleLayout />}>
          <Route index element={<LittleHome />} />
          <Route path="letters" element={<LetterIntro />} />
          <Route path="find" element={<FindLetter />} />
          <Route path="numbers" element={<NumbersGame />} />
          <Route path="find-number" element={<FindNumber />} />
          <Route path="trace" element={<TracingGame />} />
          <Route path="first-sound" element={<FirstSound />} />
          <Route path="colouring" element={<ColouringGame />} />
          <Route path="sorting" element={<SortingGame />} />
          <Route path="counting" element={<CountingGame />} />
          <Route path="memory" element={<MemoryGame />} />
          <Route path="puzzle" element={<PuzzleGame />} />
          <Route path="shadows" element={<ShadowsGame />} />
          <Route path="stickers" element={<StickerAlbum />} />
        </Route>
      </Route>
      <Route element={<Guard need="PARENT"><ParentLayout /></Guard>}>
        <Route index element={<ChildrenPage />} />
        <Route path="children/new" element={<ChildFormPage />} />
        <Route path="children/:id" element={<ChildPage />} />
        <Route path="children/:id/edit" element={<ChildFormPage />} />
        <Route path="weeks/:weekId" element={<WeekPage />} />
        <Route path="months/:monthId" element={<MonthPage />} />
        <Route path="game-tasks/:taskId" element={<GameTaskPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="pick" element={<ProfilePicker />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App({ initialLang }: { initialLang?: UiLanguage }) {
  return (
    <I18nProvider initialLang={initialLang}>
      <ErrorBoundary>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ErrorBoundary>
    </I18nProvider>
  );
}
