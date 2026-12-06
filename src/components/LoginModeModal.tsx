import React from 'react';
import { LogOut, ShieldCheck, User as UserIcon } from 'lucide-react';

interface LoginModeModalProps {
  open: boolean;
  email: string;
  displayName: string;
  verifying: boolean;
  error: string;
  onSelectUser: () => void;
  onSelectAdmin: () => void;
  onSignOut: () => void;
}

export const LoginModeModal: React.FC<LoginModeModalProps> = ({
  open,
  email,
  displayName,
  verifying,
  error,
  onSelectUser,
  onSelectAdmin,
  onSignOut,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl bg-[#0b1128] border border-cyan-500/40 p-6 sm:p-8 space-y-6 my-8 shadow-2xl">
        <div className="space-y-2 border-b border-slate-800 pb-4">
          <p className="text-xs uppercase tracking-[0.2em] text-amber-300 font-medium">
            Dual-Role Account Verification
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Choose Login Mode
          </h2>
          <p className="text-xs sm:text-sm text-slate-300">
            Signed in as <span className="font-semibold text-cyan-300">{displayName}</span> (
            <span className="font-mono text-slate-200">{email}</span>). Select whether to enter
            this session as a standard User or as an Administrator.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={verifying}
            onClick={onSelectUser}
            className="text-left p-5 rounded-xl bg-[#050816] border border-slate-700 hover:border-cyan-400 transition-colors space-y-3 disabled:opacity-50 group"
          >
            <div className="w-10 h-10 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
              <UserIcon className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="space-y-1">
              <p className="font-display text-xl font-semibold text-white group-hover:text-cyan-300">
                User Login
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                Enter with standard member permissions. Browse wings, upload photos/videos/files, chat with friends, and keep Admin controls locked.
              </p>
            </div>
            <span className="inline-block text-xs font-semibold text-cyan-300">
              Continue as User →
            </span>
          </button>

          <button
            type="button"
            disabled={verifying}
            onClick={onSelectAdmin}
            className="text-left p-5 rounded-xl bg-[#050816] border border-amber-500/40 hover:border-amber-300 transition-colors space-y-3 disabled:opacity-50 group"
          >
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-amber-300" />
            </div>
            <div className="space-y-1">
              <p className="font-display text-xl font-semibold text-white group-hover:text-amber-300">
                Admin Login
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                Verify server admin token for this session to unlock the Admin Control Center, moderation queue, verification badges, and storage monitor.
              </p>
            </div>
            <span className="inline-block text-xs font-semibold text-amber-300">
              {verifying ? 'Verifying Admin Session...' : 'Continue as Admin →'}
            </span>
          </button>
        </div>

        {error && (
          <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400">
          <span>You will be asked to choose User or Admin on every login.</span>
          <button
            type="button"
            disabled={verifying}
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
