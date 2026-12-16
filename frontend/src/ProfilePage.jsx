import { useState } from 'react';

export default function ProfilePage({
  currentUser,
  profile,
  connectionState,
  isLoading,
  isSaving,
  isDeleting,
  onBack,
  onLogout,
  onSave,
  onDeleteAccount,
}) {
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(profile?.bio || '');
  const [editUsername, setEditUsername] = useState(profile?.username || currentUser);
  const isConnected = connectionState === 'connected';
  const username = profile?.username || currentUser;
  const lastSeen = profile?.last_seen
    ? new Date(profile.last_seen).toLocaleString()
    : 'Not available';

  const handleCancel = () => {
    setBio(profile?.bio || '');
    setEditUsername(profile?.username || currentUser);
    setEditing(false);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const saved = await onSave(editUsername.trim(), bio.trim());
    if (saved) {
      setBio(bio.trim());
      setEditUsername(editUsername.trim());
      setEditing(false);
    }
  };

  return (
    <main className="chat-window profile-page">
      <header className="profile-header">
        <button aria-label="Back to chats" className="profile-back" onClick={onBack} type="button">‹</button>
        <div>
          <p>YOUR ACCOUNT</p>
          <h1>Profile</h1>
        </div>
      </header>
      <div className="profile-content">
        <section className="profile-card" aria-labelledby="profile-name">
          <div className="profile-identity">
            <span className="profile-avatar" aria-hidden="true">
              {(username || '?').slice(0, 1).toUpperCase()}
            </span>
            <h2 id="profile-name">{username || 'Your profile'}</h2>
            <p>Personal account</p>
          </div>
          <div className="profile-details">
            {!editing && (
              <div className="profile-detail">
                <span>Username</span>
                <strong>{isLoading ? 'Loading…' : profile?.username || 'Unavailable'}</strong>
              </div>
            )}
            <div className="profile-detail">
              <span>Connection</span>
              <strong className="profile-connection">
                <i className={isConnected ? 'online' : ''} />
                {isConnected ? 'Connected' : connectionState === 'connecting' ? 'Connecting' : 'Offline'}
              </strong>
            </div>
            {!isConnected && (
              <div className="profile-detail">
                <span>Last active</span>
                <strong>{lastSeen}</strong>
              </div>
            )}
          </div>
          {editing ? (
            <form className="profile-edit-form" onSubmit={handleSave}>
              <label htmlFor="profile-username">Username</label>
              <input
                autoComplete="username"
                id="profile-username"
                maxLength={100}
                onChange={(event) => setEditUsername(event.target.value)}
                required
                value={editUsername}
              />
              <label htmlFor="profile-bio">Bio</label>
              <textarea
                id="profile-bio"
                maxLength={500}
                onChange={(event) => setBio(event.target.value)}
                placeholder="A little about you…"
                rows={4}
                value={bio}
              />
              <span className="profile-bio-count">{bio.length}/500</span>
              <div className="profile-edit-actions">
                <button className="profile-save" disabled={isSaving || isLoading} type="submit">
                  {isSaving ? 'Saving…' : 'Save changes'}
                </button>
                <button className="profile-cancel" disabled={isSaving} onClick={handleCancel} type="button">Cancel</button>
              </div>
            </form>
          ) : (
            <section className="profile-bio">
              <h3>Bio</h3>
              <p>{profile?.bio || 'No bio added yet.'}</p>
              <button className="profile-edit" disabled={isLoading} onClick={() => setEditing(true)} type="button">
                  
                Edit profile
              </button>
            </section>
          )}
          <button className="profile-logout" onClick={onLogout} type="button">Log out</button>
          <button className="profile-signout" disabled={isDeleting} onClick={onDeleteAccount} type="button">
            {isDeleting ? 'Deleting…' : 'Delete account'}
          </button>
        </section>
      </div>
    </main>
  );
}
