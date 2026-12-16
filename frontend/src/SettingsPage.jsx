export default function SettingsPage({ onBack, onLogout, onDeleteAccount, isDeleting, currentUser, profileActive, onOpenChats, onOpenProfile, theme, onToggleTheme }) {
  const handleToggleNavigation = () => {
    if (profileActive) onOpenChats();
    else onOpenProfile();
  };
  return (
    <main className="chat-window profile-page settings-page">
      <header className="profile-header">
        <button aria-label="Back to chats" className="profile-back" onClick={onBack} type="button">‹</button>
        <div>
          <h1>Settings</h1>
        </div>
      </header>
      <div className="profile-content">
        
        <section className="settings-card" aria-labelledby="account-settings-heading">
          <div className="settings-section-heading">
            <h2 id="account-settings-heading">Account</h2>
            <p>Manage your Reishi account.</p>
          </div>
          <div className="settings-action-row">
            <div><strong>Profile</strong><p>Manage your profile.</p></div>
             <button
              aria-label={`View profile for ${currentUser}`}
              aria-pressed={profileActive}
              className={`rail-user${profileActive ? ' active' : ''}`}
              onClick={handleToggleNavigation}
              title={`Profile: ${currentUser}`}
              type="button"
              >
              {(currentUser || '?').slice(0, 1).toUpperCase()}
              <span className="rail-label">Profile</span>
             </button>
          </div>
           <div className="settings-action-row">
            <div><strong>Night vision</strong><p>Use a darker color theme.</p></div>
            <button
              aria-checked={theme === 'dark'}
              aria-label="Night vision"
              className={`settings-switch${theme === 'dark' ? ' enabled' : ''}`}
              onClick={onToggleTheme}
              role="switch"
              type="button"
            ><span /></button>
          </div>
          <div className="settings-action-row">
            <div><strong>Log out</strong><p>Sign out of this account on this device.</p></div>
            <button className="profile-logout" onClick={onLogout} type="button">Log out</button>
          </div>
          <div className="settings-action-row danger">
            <div><strong>Delete account</strong><p>Permanently delete your account and its data.</p></div>
            <button className="profile-signout" disabled={isDeleting} onClick={onDeleteAccount} type="button">
              {isDeleting ? 'Deleting…' : 'Delete account'}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}