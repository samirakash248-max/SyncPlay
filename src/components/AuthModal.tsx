import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Link2,
  LogIn,
  UserPlus,
  X,
} from 'lucide-react';
import { signInWithEmail, signUpWithEmail } from '../services/authService';
import type { AuthProfile } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'signin' | 'signup';
  pendingInviteCode?: string | null;
  onClose: () => void;
  onAuthenticated: (profile: AuthProfile) => void;
}

export function AuthModal({
  open,
  initialMode = 'signin',
  pendingInviteCode,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setMode(initialMode);
      setErrorMessage(null);
      setInfoMessage(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialMode]);

  // Safari fallback for closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog || isSubmitting) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', handleClick);
    return () => dialog.removeEventListener('click', handleClick);
  }, [isSubmitting]);

  const handleClose = () => {
    if (isSubmitting) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setPassword('');
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    setInfoMessage(null);

    if (mode === 'signup' && !displayName.trim()) {
      setErrorMessage('Please enter a display name for your room seat.');
      return;
    }
    if (!email.trim()) {
      setErrorMessage('Please enter your email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'signin') {
        const profile = await signInWithEmail(email, password);
        setPassword('');
        onAuthenticated(profile);
        onClose();
      } else {
        const result = await signUpWithEmail(displayName, email, password);
        setPassword('');
        if (result.needsEmailConfirmation) {
          setInfoMessage(
            'Account created. Check your inbox to confirm your email address, then sign in.',
          );
          setMode('signin');
        } else if (result.profile) {
          onAuthenticated(result.profile);
          onClose();
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      id="auth-dialog"
      className="modal-dialog"
      aria-labelledby="auth-dialog-title"
      closedby={isSubmitting ? 'none' : 'any'}
      onCancel={(event) => {
        if (isSubmitting && event.cancelable) event.preventDefault();
      }}
      onClose={() => {
        if (!isSubmitting) {
          setErrorMessage(null);
          setInfoMessage(null);
          onClose();
        }
      }}
    >
      <div className="modal-header">
        <div>
          <h1 id="auth-dialog-title" className="modal-title">
            {mode === 'signin' ? 'Sign in to SyncPlay' : 'Create your account'}
          </h1>
          <p className="section-meta" style={{ fontSize: '0.8125rem' }}>
            Private two-person rooms require an account so access stays restricted.
          </p>
        </div>
        <button
          type="button"
          className="btn-icon"
          aria-label="Close sign-in dialog"
          disabled={isSubmitting}
          onClick={handleClose}
          autoFocus
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} method="post" aria-labelledby="auth-dialog-title">
        <div className="modal-body">
          <fieldset className="mode-toggle is-full">
            <legend className="visually-hidden">Authentication mode</legend>
            <label className="mode-option" htmlFor="auth-mode-signin">
              <input
                id="auth-mode-signin"
                type="radio"
                name="auth-mode"
                checked={mode === 'signin'}
                onChange={() => {
                  setMode('signin');
                  setErrorMessage(null);
                  setInfoMessage(null);
                }}
              />
              <LogIn size={15} aria-hidden="true" />
              <span>Sign In</span>
            </label>
            <label className="mode-option" htmlFor="auth-mode-signup">
              <input
                id="auth-mode-signup"
                type="radio"
                name="auth-mode"
                checked={mode === 'signup'}
                onChange={() => {
                  setMode('signup');
                  setErrorMessage(null);
                  setInfoMessage(null);
                }}
              />
              <UserPlus size={15} aria-hidden="true" />
              <span>Create Account</span>
            </label>
          </fieldset>

          {pendingInviteCode && (
            <div className="preview-notice">
              <Link2
                size={16}
                style={{ flexShrink: 0, marginBlockStart: '2px' }}
                aria-hidden="true"
              />
              <span>
                {mode === 'signin' ? 'Sign in' : 'Create an account'} to join invited room{' '}
                <strong className="tabular-nums">{pendingInviteCode}</strong>.
              </span>
            </div>
          )}

          {infoMessage && (
            <div className="status-banner is-success" role="status">
              <CheckCircle2
                size={17}
                style={{ flexShrink: 0, marginBlockStart: '2px' }}
                aria-hidden="true"
              />
              <span>{infoMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="status-banner is-error" role="alert">
              <AlertCircle
                size={17}
                style={{ flexShrink: 0, marginBlockStart: '2px' }}
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          )}

          {mode === 'signup' && (
            <div className="field-group">
              <label htmlFor="auth-display-name" className="field-label">
                Display name
              </label>
              <input
                id="auth-display-name"
                name="display_name"
                type="text"
                className="text-input auth-input"
                placeholder="e.g. Maya"
                autoComplete="name"
                maxLength={80}
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                required
              />
            </div>
          )}

          <div className="field-group">
            <label htmlFor="auth-email" className="field-label">
              Email address
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              className="text-input auth-input"
              placeholder="you@example.com"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="auth-password" className="field-label">
              Password
            </label>
            <div className="password-input-wrap">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="text-input auth-input"
                style={{ paddingInlineEnd: '2.75rem' }}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                minLength={6}
                aria-describedby="auth-password-hint"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                required
              />
              <button
                type="button"
                className="btn-icon password-toggle-btn"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
            <span id="auth-password-hint" className="section-meta" style={{ fontSize: '0.78rem' }}>
              {mode === 'signup' ? 'Use at least 6 characters.' : 'Enter your SyncPlay password.'}
            </span>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={isSubmitting}
            onClick={handleClose}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {mode === 'signin' ? (
              <>
                <LogIn size={16} aria-hidden="true" />
                <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
              </>
            ) : (
              <>
                <UserPlus size={16} aria-hidden="true" />
                <span>{isSubmitting ? 'Creating account...' : 'Create Account'}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}
