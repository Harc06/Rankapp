/** Enrutador mínimo basado en hash (funciona en cualquier hosting estático y en la PWA). */
import { create } from 'zustand';

export type RouteName =
  | 'home'
  | 'create'
  | 'quick'
  | 'editor'
  | 'projects'
  | 'batch'
  | 'templates'
  | 'library'
  | 'channels'
  | 'exports'
  | 'queue'
  | 'stats'
  | 'settings'
  | 'diagnostics'
  | 'docs';

export interface Route {
  name: RouteName;
  id?: string;
}

function parse(hash: string): Route {
  const [name, id] = hash.replace(/^#\/?/, '').split('/');
  const valid: RouteName[] = ['home', 'create', 'quick', 'editor', 'projects', 'batch', 'templates', 'library', 'channels', 'exports', 'queue', 'stats', 'settings', 'diagnostics', 'docs'];
  return { name: valid.includes(name as RouteName) ? (name as RouteName) : 'home', id: id ? decodeURIComponent(id) : undefined };
}

interface RouterState {
  route: Route;
  go: (name: RouteName, id?: string) => void;
}

export const useRouter = create<RouterState>((set) => ({
  route: parse(typeof location !== 'undefined' ? location.hash : ''),
  go: (name, id) => {
    const h = `#/${name}${id ? '/' + encodeURIComponent(id) : ''}`;
    if (location.hash !== h) location.hash = h;
    set({ route: { name, id } });
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => useRouter.setState({ route: parse(location.hash) }));
}

export const navigate = (name: RouteName, id?: string) => useRouter.getState().go(name, id);
