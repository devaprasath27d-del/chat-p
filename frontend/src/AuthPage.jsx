import { useState } from 'react';

export default function AuthPage({ onSubmit, isRegisterPage, onToggle, error, notice, isSubmitting }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    const success = await onSubmit(username.trim(), password, isRegisterPage);
    if (success) {
      setPassword('');
      if (isRegisterPage) setUsername('');
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-panel">
        <div className="auth-brand">
          <span className="brand-mark" aria-hidden="true">R</span>
          <span>reishi</span>
        </div>
        <p className="auth-kicker">A QUIETER KIND OF CONNECTION</p>
        <h1>{isRegisterPage ? 'Make room for good conversation.' : 'Good to have you back.'}</h1>
        <p className="auth-intro-copy">Private conversations, familiar faces, and the small moments worth sharing.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="username">Username
            <input autoComplete="username" id="username" maxLength={100} onChange={(event) => setUsername(event.target.value)} required value={username} />
          </label>
          <label htmlFor="password">Password
            <input autoComplete={isRegisterPage ? 'new-password' : 'current-password'} id="password" maxLength={256} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          <button className="auth-submit" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Please wait…' : isRegisterPage ? 'Create account' : 'Sign in'}
            <span aria-hidden="true">↗</span>
          </button>
        </form>
        <p className="auth-toggle">
          {isRegisterPage ? 'Already have an account?' : 'New here?'}
          <button onClick={onToggle} type="button">{isRegisterPage ? 'Sign in' : 'Create an account'}</button>
        </p>
      </section>
      <aside className="auth-aside" aria-hidden="true">
        <span className="auth-aside-label">TODAY, IN YOUR CORNER</span>
        <div className="auth-note note-one"><span className="note-avatar">M</span><p><strong>Maya</strong><span>Made it home. Tea is on.</span></p><time>now</time></div>
        <div className="auth-note note-two"><span className="note-avatar note-avatar-alt">J</span><p><strong>Jordan</strong><span>Save me a seat for Sunday.</span></p><time>4m</time></div>
        <span className="auth-aside-caption">Make time for the people who make a place feel like yours.</span>
      </aside>
    </main>
  );
}
