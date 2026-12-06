import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  Cpu,
  Film,
  FolderKanban,
  Home,
  LayoutTemplate,
  ListOrdered,
  Menu,
  Plus,
  Radio,
  Settings,
  Library,
  Zap,
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
  BookOpen,
} from 'lucide-react';
import { useRouter, type RouteName } from '@/state/router';
import { useToasts } from '@/state/toast';
import { useQueue } from '@/queue/queue';
import { Button, cn, Progress } from '@/components/ui';
import { STAGE_LABEL } from '@/components/exportLabels';
import { Logo } from '@/components/Logo';
import { PwaPrompt } from '@/components/PwaPrompt';

const Dashboard = lazy(() => import('@/pages/Dashboard'));
const CreatePage = lazy(() => import('@/pages/CreatePage'));
const QuickCreate = lazy(() => import('@/pages/QuickCreate'));
const EditorPage = lazy(() => import('@/editor/EditorPage'));
const ProjectsPage = lazy(() => import('@/pages/ProjectsPage'));
const BatchPage = lazy(() => import('@/batch/BatchPage'));
const TemplatesPage = lazy(() => import('@/pages/TemplatesPage'));
const LibraryPage = lazy(() => import('@/pages/LibraryPage'));
const ChannelsPage = lazy(() => import('@/pages/ChannelsPage'));
const ExportsPage = lazy(() => import('@/pages/ExportsPage'));
const QueuePage = lazy(() => import('@/pages/QueuePage'));
const StatsPage = lazy(() => import('@/pages/StatsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const DiagnosticsPage = lazy(() => import('@/pages/DiagnosticsPage'));
const DocsPage = lazy(() => import('@/pages/DocsPage'));

interface NavItem {
  name: RouteName;
  label: string;
  icon: ReactNode;
}

const NAV: NavItem[][] = [
  [
    { name: 'home', label: 'Inicio', icon: <Home size={18} /> },
    { name: 'create', label: 'Crear ranking', icon: <Plus size={18} /> },
    { name: 'quick', label: 'Creación rápida', icon: <Zap size={18} /> },
    { name: 'projects', label: 'Mis proyectos', icon: <FolderKanban size={18} /> },
    { name: 'batch', label: 'Producción masiva', icon: <Boxes size={18} /> },
  ],
  [
    { name: 'templates', label: 'Plantillas', icon: <LayoutTemplate size={18} /> },
    { name: 'library', label: 'Biblioteca', icon: <Library size={18} /> },
    { name: 'channels', label: 'Canales', icon: <Radio size={18} /> },
  ],
  [
    { name: 'exports', label: 'Exportaciones', icon: <Film size={18} /> },
    { name: 'queue', label: 'Cola', icon: <ListOrdered size={18} /> },
    { name: 'stats', label: 'Estadísticas', icon: <BarChart3 size={18} /> },
    { name: 'settings', label: 'Configuración', icon: <Settings size={18} /> },
    { name: 'diagnostics', label: 'Diagnóstico', icon: <Cpu size={18} /> },
    { name: 'docs', label: 'Ayuda y API', icon: <BookOpen size={18} /> },
  ],
];

const MOBILE: NavItem[] = [
  { name: 'home', label: 'Inicio', icon: <Home size={21} /> },
  { name: 'quick', label: 'Rápido', icon: <Zap size={21} /> },
  { name: 'projects', label: 'Proyectos', icon: <FolderKanban size={21} /> },
  { name: 'queue', label: 'Cola', icon: <ListOrdered size={21} /> },
];

function Page({ name }: { name: RouteName }) {
  switch (name) {
    case 'home':
      return <Dashboard />;
    case 'create':
      return <CreatePage />;
    case 'quick':
      return <QuickCreate />;
    case 'editor':
      return <EditorPage />;
    case 'projects':
      return <ProjectsPage />;
    case 'batch':
      return <BatchPage />;
    case 'templates':
      return <TemplatesPage />;
    case 'library':
      return <LibraryPage />;
    case 'channels':
      return <ChannelsPage />;
    case 'exports':
      return <ExportsPage />;
    case 'queue':
      return <QueuePage />;
    case 'stats':
      return <StatsPage />;
    case 'settings':
      return <SettingsPage />;
    case 'diagnostics':
      return <DiagnosticsPage />;
    case 'docs':
      return <DocsPage />;
  }
}

export default function App() {
  const { route, go } = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const fullBleed = route.name === 'editor';
  useEffect(() => {
    setMoreOpen(false);
    if (!fullBleed) document.querySelector('main')?.scrollTo({ top: 0 });
  }, [route.name, route.id, fullBleed]);

  return (
    <div className="flex h-full overflow-hidden">
      {/* Barra lateral (escritorio / tablet horizontal) */}
      <aside className="safe-top hidden w-60 shrink-0 flex-col border-r border-line bg-panel lg:flex">
        <button onClick={() => go('home')} className="flex items-center gap-2.5 px-5 py-5 text-left">
          <Logo />
        </button>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          {NAV.map((group, gi) => (
            <div key={gi} className="space-y-0.5">
              {group.map((item) => (
                <NavButton key={item.name} item={item} active={route.name === item.name || (item.name === 'create' && route.name === 'editor')} onClick={() => go(item.name)} />
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-3 text-[11px] leading-snug text-faint">
          Procesamiento 100% local en tu navegador. Tus videos no se suben a ningún servidor.
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Cabecera móvil */}
        {!fullBleed && (
          <header className="safe-top flex items-center justify-between border-b border-line bg-panel/90 px-4 py-2.5 backdrop-blur lg:hidden">
            <button onClick={() => go('home')}>
              <Logo compact />
            </button>
            <Button variant="primary" size="sm" onClick={() => go('quick')}>
              <Zap size={14} /> Crear
            </Button>
          </header>
        )}
        <main className={cn('min-h-0 flex-1', fullBleed ? 'overflow-hidden' : 'pb-nav overflow-y-auto overscroll-contain')}>
          <Suspense fallback={<div className="p-8 text-sm text-muted">Cargando…</div>}>
            <div className={cn(fullBleed ? 'h-full' : 'mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8')}>
              <Page name={route.name} />
            </div>
          </Suspense>
        </main>
      </div>

      {/* Navegación inferior móvil */}
      {!fullBleed && (
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 backdrop-blur lg:hidden">
          <div className="grid grid-cols-5">
            {MOBILE.map((item) => (
              <button key={item.name} onClick={() => go(item.name)} className={cn('flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold', route.name === item.name ? 'text-accent' : 'text-muted')}>
                {item.icon}
                {item.label}
              </button>
            ))}
            <button onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold text-muted">
              <Menu size={21} />
              Más
            </button>
          </div>
        </nav>
      )}

      {moreOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="animate-in safe-bottom absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-panel p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <Logo compact />
              <Button variant="ghost" size="icon" onClick={() => setMoreOpen(false)} aria-label="Cerrar">
                <X size={18} />
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {NAV.flat()
                .filter((i) => !MOBILE.some((m) => m.name === i.name))
                .map((item) => (
                  <button key={item.name} onClick={() => go(item.name)} className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-panel-2 px-2 py-3 text-[11px] font-semibold text-text">
                    <span className="text-accent">{item.icon}</span>
                    {item.label}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <ActiveJobDock />
      <Toasts />
      <PwaPrompt />
    </div>
  );
}

function NavButton({ item, active, onClick }: { item: NavItem; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors', active ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-panel-3 hover:text-text')}
    >
      {item.icon}
      {item.label}
    </button>
  );
}

function ActiveJobDock() {
  const active = useQueue((s) => s.active);
  const { route, go } = useRouter();
  if (!active || route.name === 'queue') return null;
  const p = active.progress;
  return (
    <button
      onClick={() => go('queue')}
      className="animate-in fixed right-4 bottom-[calc(84px+env(safe-area-inset-bottom))] z-40 w-72 rounded-xl border border-line bg-panel-2/95 p-3 text-left shadow-2xl backdrop-blur lg:bottom-4"
    >
      <div className="mb-1.5 flex items-center gap-2 text-xs font-bold">
        <Activity size={14} className="text-accent" />
        <span className="truncate">{active.projectName}</span>
        <span className="ml-auto tabular-nums text-accent">{Math.round(p.progress * 100)}%</span>
      </div>
      <Progress value={p.progress} />
      <div className="mt-1.5 text-[11px] text-muted">
        {STAGE_LABEL[p.stage]} · {p.frame}/{p.totalFrames} fotogramas
      </div>
    </button>
  );
}

function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed top-[calc(12px+env(safe-area-inset-top))] right-3 left-3 z-[60] flex flex-col items-center gap-2 sm:left-auto sm:w-96">
      {toasts.map((t) => (
        <div key={t.id} className="animate-in pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-line bg-panel-2/95 p-3 shadow-2xl backdrop-blur" onClick={() => dismiss(t.id)}>
          <span className={cn('mt-0.5', t.tone === 'success' ? 'text-accent' : t.tone === 'error' ? 'text-danger' : t.tone === 'warn' ? 'text-warn' : 'text-info')}>
            {t.tone === 'success' ? <CheckCircle2 size={18} /> : t.tone === 'info' ? <Info size={18} /> : <AlertTriangle size={18} />}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold">{t.title}</div>
            {t.text && <div className="mt-0.5 text-xs text-muted">{t.text}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

