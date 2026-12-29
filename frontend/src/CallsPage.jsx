function avatarText(value) {
  return (value || '#').slice(0, 1).toUpperCase();
}

function formatCallTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function formatDuration(seconds) {
  if (!seconds) return 'No answer';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export default function CallsPage({ friends, history, onStartCall, onBack }) {
  return (
    <main className="profile-page calls-page">
      <header className="profile-header">
        <button aria-label="Back to chats" className="profile-back calls-back" onClick={onBack} type="button">‹</button>
        <div><p className="eyebrow">STAY IN TOUCH</p><h1>Calls</h1><p className="calls-intro">Call a friend or revisit a recent conversation.</p></div>
      </header>
      <div className="profile-content calls-content">
        <section className="friend-request-history calls-friends">
          <h2 className="friend-requests-list-heading">Friends</h2>
          {friends.length ? friends.map((friend) => (
            <div className="friend-request-history-item" key={friend.room}>
              <span className="conversation-avatar">{avatarText(friend.name || friend.username)}</span>
              <span className="friend-request-history-copy"><strong>{friend.name || friend.username}</strong><small>{friend.online ? 'Online now' : 'Direct conversation'}</small></span>
              <div className="calls-actions">
                <button aria-label={`Voice call ${friend.name || friend.username}`} onClick={() => onStartCall(friend, 'audio')} title="Voice call" type="button"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3.8 4.8 5.2c-.7.5-.9 1.4-.5 2.2 2.6 5.6 6.7 9.7 12.3 12.3.8.4 1.7.2 2.2-.5l1.4-2.2-4.4-3-1.7 1.7a14.4 14.4 0 0 1-5.8-5.8L10 8.2 7 3.8Z" /></svg></button>
                <button aria-label={`Video call ${friend.name || friend.username}`} onClick={() => onStartCall(friend, 'video')} title="Video call" type="button"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="12" height="12" rx="2" /><path d="m15 10 6-3v10l-6-3" /></svg></button>
              </div>
            </div>
          )) : <p className="friend-request-history-empty">Your direct friends will appear here.</p>}
        </section>
        <section className="friend-request-history">
          <h2 className="friend-requests-list-heading">Recent calls <span>{history.length}</span></h2>
          {history.length ? history.map((item) => (
            <div className="friend-request-history-item" key={item.id}>
              <span className="conversation-avatar">{avatarText(item.peer)}</span>
              <span className="friend-request-history-copy"><strong>{item.peer}</strong><small>{item.direction === 'incoming' ? 'Incoming' : 'Outgoing'} · {item.mode === 'video' ? 'Video' : 'Voice'} · {formatDuration(item.duration)}</small></span>
              <time className="calls-time">{formatCallTime(item.endedAt)}</time>
              <span aria-hidden="true" className={`call-history-status ${item.status}`}>{item.status === 'completed' ? '↗' : item.status === 'missed' ? '↙' : '↗'}</span>
            </div>
          )) : <p className="friend-request-history-empty">Your call history will appear here.</p>}
        </section>
      </div>
    </main>
  );
}
