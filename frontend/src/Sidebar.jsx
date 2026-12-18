import { useState } from 'react';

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

function avatarText(value) {
  return (value || '#').slice(0, 1).toUpperCase();
}

function formatConversationTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  if (Date.now() - date.getTime() < 7 * 86400000) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'numeric', day: 'numeric' });
}

export default function Sidebar({
  currentUser,
  conversations,
  activeRoom,
  mobileHidden,
  onOpenMobileMenu,
  onSelectConversation,
}) {
  const [filter, setFilter] = useState('all');

  const visibleConversations = conversations.filter((conversation) => {
    if (filter === 'unread') return conversation.unread_count > 0;
    if (filter === 'groups') return conversation.kind === 'group';
    if (filter === 'friends') return conversation.kind === 'direct';
    return true;
  });
  return (
    <aside className={`sidebar-pane${mobileHidden ? ' mobile-hidden' : ''}`}>
      <header className="sidebar-topbar">
        <button aria-label="Open navigation menu" className="mobile-menu-button" onClick={onOpenMobileMenu} type="button">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">R</span>
          <span>Reishi</span>
        </div>
       
      </header>

      <div className="sidebar-heading">
        <div>
          <span className="section-overline">MESSAGES</span>
          <h1>Chats</h1>
        </div>
        
      </div>



      <div className="conversation-list-heading">
        <h2>RECENT</h2>
        <span>Sorted by activity</span>
      </div>
      <div aria-label="Filter conversations" className="conversation-filters" role="tablist">
        {[
          ['all', 'All'],
          ['unread', 'Unread'],
          ['groups', 'Groups'],
          ['friends', 'Friends'],
        ].map(([value, label]) => (
          <button
            aria-selected={filter === value}
            className={filter === value ? 'selected' : ''}
            key={value}
            onClick={() => setFilter(value)}
            role="tab"
            type="button"
          >
            {label}
            {value === 'unread' && conversations.some((conversation) => conversation.unread_count > 0) && (
              <span className="filter-indicator" />
            )}
          </button>
        ))}
      </div>
      <nav className="conversation-list" aria-label="Conversations">
        {visibleConversations.map((conversation) => {
          const direct = conversation.kind === 'direct';
          const title = conversation.name || conversation.room;
          const preview = conversation.last_message
            ? `${conversation.last_sender === currentUser ? 'You: ' : ''}${conversation.last_message}`
            : direct ? 'Start a conversation' : 'No messages yet';
          return (
            <button
              aria-current={activeRoom === conversation.room ? 'page' : undefined}
              className={`conversation-item${activeRoom === conversation.room ? ' active' : ''}`}
              key={conversation.room}
              onClick={() => onSelectConversation(conversation)}
              type="button"
            >
              <span className="avatar-wrap">
                <span className={`conversation-avatar${direct ? '' : ' group-avatar'}`}>
                  {direct ? avatarText(title) : '◎'}
                </span>
                {direct && <span className={`presence-indicator${conversation.online ? ' online' : ''}`} />}
              </span>
              <span className="conversation-copy">
                <span className="conversation-line">
                  <strong>{title}</strong>
                  <time>{formatConversationTime(conversation.timestamp)}</time>
                </span>
                <span className="conversation-line secondary-line">
                  <span>{preview}</span>
                  {conversation.unread_count > 0 && (
                    <span className="unread-badge" aria-label={`${conversation.unread_count} unread messages`}>
                      {conversation.unread_count > 99 ? '99+' : conversation.unread_count}
                    </span>
                  )}
                </span>
                {direct && !conversation.online && conversation.last_seen && (
                  <small className="last-seen-label">{formatLastSeen(conversation.last_seen)}</small>
                )}
              </span>
            </button>
          );
        })}
        {!visibleConversations.length && <p className="filtered-empty">Nothing in this view yet.</p>}
      </nav>

      
    </aside>
  );
}
