import { LogOut, User, Flame } from "lucide-react";
import { Link } from "react-router";
import logo from "../../assets/logo.png";
import { useState, useRef } from "react";
import { logoutSession } from "../utils/api";

interface NavbarProps {
  userName?: string;
  onLogout?: () => void;
  streakDays?: number;
}

export function Navbar({ userName, onLogout, streakDays }: NavbarProps) {
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutLock = useRef(false);
  const handleLogout = async () => {
    if (logoutLock.current) return;
    logoutLock.current = true;
    setLoggingOut(true);
    setLogoutError("");
    try {
      if (await logoutSession()) onLogout?.();
    } catch (error) {
      setLogoutError((error as Error).message);
    } finally {
      logoutLock.current = false;
      setLoggingOut(false);
    }
  };
  return (
    <nav className="bg-white/90 backdrop-blur-sm sticky top-0 z-50 shadow-sm relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <Link to="/dashboard" className="flex items-center gap-2 group">
            <img
              src={logo}
              alt="FinEdu logo"
              className="h-14 w-14 object-contain transition-all duration-300 group-hover:scale-105 group-hover:rotate-2"
            />
          </Link>

          {userName && (
            <div className="flex items-center gap-3">
              {/* Streak badge */}
              {streakDays !== undefined && streakDays > 0 && (
                <div className="hidden sm:flex items-center gap-1.5 bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200 text-orange-600 px-3 py-1.5 rounded-full text-sm font-bold shadow-sm">
                  <Flame className="size-4 text-orange-500" />
                  {streakDays} gün seri
                </div>
              )}

              {/* Profile link */}
              <Link
                to="/profile"
                aria-label={`Profil${userName ? `: ${userName}` : ""}`}
                className="flex items-center gap-2 px-3 py-2 bg-primary/8 hover:bg-primary/15 text-primary rounded-xl transition-all duration-200 font-semibold text-sm"
              >
                <User className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{userName}</span>
              </Link>

              <button
                onClick={handleLogout}
                disabled={loggingOut}
                aria-label="Çıkış Yap"
                className="flex items-center gap-2 px-4 py-2 bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground rounded-xl transition-all duration-200 font-semibold"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline" aria-hidden="true">{loggingOut ? "Çıkış yapılıyor..." : "Çıkış Yap"}</span>
              </button>
            </div>
          )}
        </div>
      </div>
      {logoutError && <p role="alert" className="px-4 py-2 text-sm text-destructive">{logoutError}</p>}
      <div className="h-1 w-full bg-gradient-to-r from-primary via-info to-primary" />
    </nav>
  );
}
