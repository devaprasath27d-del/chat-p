export default function ContactProfilePage({ username, profile, isLoading, online, onBack }) {
  const lastSeen = profile?.last_seen
    ? new Date(profile.last_seen).toLocaleString()
    : 'Not available';

  return (
    <main className="chat-window profile-page">
      <header className="profile-header">
        <button aria-label="Back to chats" className="profile-back" onClick={onBack} type="button">‹</button>
        <div>
          <p>CONTACT PROFILE</p>
          <h1>Profile</h1>
        </div>
      </header>
      <div className="profile-content">
        <section className="profile-card" aria-labelledby="contact-profile-name">
          <div className="profile-identity">
            <span className="profile-avatar" aria-hidden="true">
              {(profile?.username || username || '?').slice(0, 1).toUpperCase()}
            </span>
            <h2 id="contact-profile-name">{profile?.username || username}</h2>
            <p>Reishi member</p>
          </div>
          <div className="profile-details">
            <div className="profile-detail">
              <span>Username</span>
              <strong>{isLoading ? 'Loading…' : profile?.username || username}</strong>
            </div>
            <div className="profile-detail">
              <span>Connection</span>
              <strong className="profile-connection">
                <i className={online ? 'online' : ''} />
                {online ? 'Online' : 'Offline'}
              </strong>
            </div>
            {!online && (
              <div className="profile-detail">
                <span>Last active</span>
                <strong>{isLoading ? 'Loading…' : lastSeen}</strong>
              </div>
            )}
          </div>
          <section className="profile-bio">
            <h3>Bio</h3>
            <p>{isLoading
              ? 'Loading…'
              : profile && 'bio' in profile
                ? profile.bio || 'No bio added yet.'
                : 'Bio unavailable.'}</p>
          </section>
        </section>
      </div>
    </main>
  );
}