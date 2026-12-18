function avatarText(value) {
  return (value || '#').slice(0, 1).toUpperCase();
}

function formatLastSeen(value) {
  if (!value) return 'Offline';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Offline';
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return 'Last seen just now';
  if (minutes < 60) return `Last seen ${minutes}m ago`;
  if (minutes < 1440) return `Last seen ${Math.floor(minutes / 60)}h ago`;
  return `Last seen ${date.toLocaleDateString()}`;
}

export default function FriendRequestsPage({
  currentUser,
  requests,
  friendRequests,
  conversations,
  users,
  search,
  onSearchChange,
  isLoading,
  onBack,
  onRespond,
  onMessage,
  onStartDirect,
  onViewProfile,
}) {
  const friends = conversations.filter((conversation) => conversation.kind === 'direct');
  const incomingRequests = friendRequests.filter((request) => request.recipient === currentUser);
  const outgoingRequests = friendRequests.filter((request) => request.requester === currentUser);
  const statusLabels = {
    pending: 'Awaiting your response',
    accepted: 'Accepted',
    declined: 'Declined',
  };

  return (
    <main className="chat-window profile-page friend-requests-page">
      <header className="profile-header">
        <button aria-label="Back to chats" className="profile-back" onClick={onBack} type="button">‹</button>
        <div>
          
          <h1>Friends</h1>
        </div>
      </header>

      <div className="search-control">
        <label aria-hidden="true" htmlFor="people-search">⌕</label>
        <input
          aria-label="Search people"
          autoComplete="off"
          id="people-search"
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Find a person"
          value={search}
        />
        {search && (
          <button aria-label="Clear search" onClick={() => onSearchChange('')} type="button">
            ×
          </button>
        )}
      </div>

      {search.trim() && (
        <section className="directory-section" aria-label="People">
          
          {users.length ? users.map((person) => (
            <div
              className="directory-person"
              key={person.username}
            >
              <span className="avatar-wrap">
                <button
                  aria-label={`View profile for ${person.username}`}
                  className="search-avatar-button"
                  onClick={() => onViewProfile(person.username)}
                  title={`View profile for ${person.username}`}
                  type="button"
                >
                  <span className="conversation-avatar">
                    {avatarText(person.username)}
                  </span>
                  <span className={`presence-indicator${person.online ? ' online' : ''}`} />
                </button>
              </span>
              <span className="person-copy">
                <strong>{person.username}</strong>
                <small>{person.online ? 'Online' : formatLastSeen(person.last_seen)}</small>
              </span>
              <span className="person-actions">
                {conversations.some((conversation) => conversation.kind === 'direct' && conversation.username === person.username) ? (
                  <button className="directory-action" onClick={() => onStartDirect(person.username)} type="button">Message</button>
                ) : incomingRequests.some((request) => request.requester === person.username) ? (
                  <span className="friend-request-pending">Respond below</span>
                ) : outgoingRequests.some((request) => request.recipient === person.username) ? (
                  <span className="friend-request-pending">Request sent</span>
                ) : (
                  <button className="directory-action" onClick={() => onStartDirect(person.username)} type="button">Add friend</button>
                )}
              </span>
            </div>
          )) : <p className="directory-empty">No matching people</p>}
        </section>
      )}
      <div className="profile-content">
        <section aria-label="Friends" className="friend-request-history">
          <h2 className="friend-requests-list-heading">Friends</h2>
          {friends.length ? friends.map((friend) => (
            <article className="friend-request-history-item" key={friend.room}>
              <span className="profile-avatar" aria-hidden="true">
                {(friend.username || friend.name || '?').slice(0, 1).toUpperCase()}
              </span>
              <div className="friend-request-history-copy">
                <strong>{friend.username || friend.name}</strong>
                <small>{friend.online ? 'Online' : 'Offline'}</small>
              </div>
              <button className="friend-list-message" onClick={() => onMessage(friend.username)} type="button">Message</button>
            </article>
          )) : <p className="friend-request-history-empty">No friends yet.</p>}
        </section>
        <section aria-label="Incoming friend requests" className="friend-request-history">
          <h2 className="friend-requests-list-heading">Friend requests</h2>
          {isLoading ? <p className="friend-request-history-empty">Loading requests…</p> : requests.length ? (
            requests.map((request) => (
              <article className="friend-request-history-item" key={request.id}>
                <span className="profile-avatar" aria-hidden="true">
                  {(request.requester || '?').slice(0, 1).toUpperCase()}
                </span>
                <div className="friend-request-history-copy">
                  <strong>{request.requester}</strong>
                  <small>{request.created_at ? new Date(request.created_at).toLocaleString() : 'Date unavailable'}</small>
                </div>
                <span className={`friend-request-status ${request.status}`}>
                  {statusLabels[request.status] || request.status}
                </span>
                {request.status === 'pending' && request.recipient === currentUser && (
                  <div className="friend-request-actions">
                    <button aria-label={`Accept friend request from ${request.requester}`} onClick={() => onRespond(request.id, 'accept')} type="button">Accept</button>
                    <button aria-label={`Decline friend request from ${request.requester}`} onClick={() => onRespond(request.id, 'decline')} type="button">Decline</button>
                  </div>
                )}
              </article>
            ))
          ) : <p className="friend-request-history-empty">No friend requests received yet.</p>}
        </section>
      </div>
    </main>
  );
}
