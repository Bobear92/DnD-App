import { useState } from 'react';
import { useAuth } from '../../../auth/AuthContext';
import { useContentScope } from '@/shared/contentScope';
import { LogOut, ChevronDown, Menu } from 'lucide-react';

// onOpenMenu opens MainLayout's phone drawer; its button shows only below md, where the sidebar is hidden.
const Header = ({ onLogout, onOpenMenu }) => {
  const { user } = useAuth();
  const { name } = useContentScope(); // the campaign's name, or the world's on /worlds/:worldId pages
  const [showMenu, setShowMenu] = useState(false);

  return (
    <header className="flex items-center justify-between gap-2 h-14 px-2 md:px-6 border-b border-border bg-card shrink-0">
      <div className="flex items-center gap-1 min-w-0">
        {onOpenMenu && (
          <button
            onClick={onOpenMenu}
            className="md:hidden flex items-center justify-center w-10 h-10 rounded-md hover:bg-muted transition-colors shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5 text-muted-foreground" />
          </button>
        )}
        <h1 className="text-base font-semibold text-foreground truncate">{name}</h1>
      </div>

      <div className="relative shrink-0">
        <button
          onClick={() => setShowMenu(v => !v)}
          className="flex items-center gap-2 h-10 px-2 sm:px-3 rounded-md hover:bg-muted transition-colors text-sm"
          aria-label="Account menu"
        >
          <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-semibold shrink-0">
            {user?.username?.charAt(0).toUpperCase()}
          </span>
          <span className="hidden sm:inline text-foreground">{user?.username}</span>
          <ChevronDown className={`w-3 h-3 text-muted-foreground transition-transform ${showMenu ? 'rotate-180' : ''}`} />
        </button>

        {showMenu && (
          <>
            <div className="absolute right-0 top-full mt-1 w-52 rounded-md border border-border bg-card shadow-md z-50 py-1">
              <div className="px-3 py-2 border-b border-border">
                <p className="text-sm font-medium">{user?.username}</p>
                <p className="text-xs text-muted-foreground">{user?.email}</p>
                {user?.is_admin && (
                  <span className="text-xs text-primary font-medium">Admin</span>
                )}
              </div>
              <button
                onClick={() => { setShowMenu(false); onLogout(); }}
                className="flex items-center gap-2 w-full px-3 py-2 min-h-10 text-sm text-destructive hover:bg-muted transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </div>
            <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
          </>
        )}
      </div>
    </header>
  );
};

export default Header;
