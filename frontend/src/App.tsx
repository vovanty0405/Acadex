import { useCallback, useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { LoginModal } from './components/LoginModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AcademicsAdminView } from './features/admin/AcademicsAdminView';
import { UsersRbacView } from './features/admin/UsersRbacView';
import { AdmissionsView } from './features/admissions/AdmissionsView';
import { AnalyticsView } from './features/analytics/AnalyticsView';
import { ChatView } from './features/chat/ChatView';
import { DocumentsView } from './features/documents/DocumentsView';
import { SlidesView } from './features/slides/SlidesView';
import { apiRequest } from './lib/api';
import type { ChatMode, ChatSession, ListResponse, NavTab } from './types/api';

const VALID_TABS: NavTab[] = [
  'chat',
  'admissions',
  'slides',
  'documents',
  'academics-admin',
  'users-rbac',
  'analytics',
];

function getTabFromHash(): NavTab {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (VALID_TABS.includes(raw as NavTab)) {
    return raw as NavTab;
  }
  return 'chat';
}

function AcadexShell() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>(getTabFromHash);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [courseFilter, setCourseFilter] = useState<string | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<{
    text: string;
    mode?: ChatMode;
    courseCode?: string;
    nonce: number;
  } | null>(null);

  const [loginOpen, setLoginOpen] = useState(false);
  const [loginReason, setLoginReason] = useState<string | null>(null);

  // Sync hash routing
  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(getTabFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    window.location.hash = `#/${tab}`;
  }, []);

  const fetchSessions = useCallback(async () => {
    if (!user) {
      setSessions([]);
      return;
    }
    try {
      const res = await apiRequest<ListResponse<ChatSession>>('/api/v1/chat/sessions');
      setSessions(res.data);
    } catch {
      // Ignore transient errors
    }
  }, [user]);

  useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

  // Reset active session on logout
  useEffect(() => {
    if (!user) {
      setActiveSessionId(null);
      setCourseFilter(null);
    }
  }, [user]);

  const handleOpenLogin = useCallback((reason?: string) => {
    setLoginReason(reason ?? null);
    setLoginOpen(true);
  }, []);

  const handleNewChat = useCallback(() => {
    setActiveSessionId(null);
    setCourseFilter(null);
    navigate('chat');
  }, [navigate]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      setActiveSessionId(sessionId);
      navigate('chat');
    },
    [navigate],
  );

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      try {
        await apiRequest(`/api/v1/chat/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
        });
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        if (activeSessionId === sessionId) {
          setActiveSessionId(null);
        }
      } catch {
        // Ignore delete failure silently
      }
    },
    [activeSessionId],
  );

  const handleAskFromAdmissions = useCallback(
    (prompt: string) => {
      setCourseFilter(null);
      setActiveSessionId(null);
      setPendingPrompt({ text: prompt, mode: 'ADMISSION', nonce: Date.now() });
      navigate('chat');
    },
    [navigate],
  );

  const handleAskAboutCourse = useCallback(
    (courseCode: string, courseName: string) => {
      setCourseFilter(courseCode);
      setActiveSessionId(null);
      setPendingPrompt({
        text: `Tóm tắt các nội dung trọng tâm trong slide bài giảng môn ${courseName} (${courseCode})`,
        mode: 'ACADEMIC',
        courseCode,
        nonce: Date.now(),
      });
      navigate('chat');
    },
    [navigate],
  );

  return (
    <>
      <Layout
        activeTab={activeTab}
        onSelectTab={navigate}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onDeleteSession={(id) => void handleDeleteSession(id)}
        onOpenLogin={handleOpenLogin}
      >
        {activeTab === 'chat' && (
          <ChatView
            activeSessionId={activeSessionId}
            onSessionCreated={setActiveSessionId}
            pendingPrompt={pendingPrompt}
            onClearPendingPrompt={() => setPendingPrompt(null)}
            courseFilter={courseFilter}
            onClearCourseFilter={() => setCourseFilter(null)}
            onSessionsChanged={() => void fetchSessions()}
          />
        )}
        {activeTab === 'admissions' && <AdmissionsView onAskAi={handleAskFromAdmissions} />}
        {activeTab === 'slides' && (
          <SlidesView
            onAskAboutCourse={handleAskAboutCourse}
            onOpenLogin={handleOpenLogin}
          />
        )}
        {activeTab === 'documents' && (
          <DocumentsView onOpenLogin={handleOpenLogin} onNavigateTab={navigate} />
        )}
        {activeTab === 'academics-admin' && (
          <AcademicsAdminView onOpenLogin={handleOpenLogin} />
        )}
        {activeTab === 'users-rbac' && <UsersRbacView onOpenLogin={handleOpenLogin} />}
        {activeTab === 'analytics' && <AnalyticsView onOpenLogin={handleOpenLogin} />}
      </Layout>

      <LoginModal
        isOpen={loginOpen}
        onClose={() => {
          setLoginOpen(false);
          setLoginReason(null);
        }}
        reason={loginReason}
      />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AcadexShell />
      </AuthProvider>
    </ThemeProvider>
  );
}
