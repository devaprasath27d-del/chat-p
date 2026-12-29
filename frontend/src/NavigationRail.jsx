
export default function NavigationRail({
  currentUser,
  onOpenChats,
  onOpenSettings,
  onOpenCommands,
  onToggleSidebar,
  onOpenFriendRequests,
  onOpenGroups,
  onOpenCalls,
  profileActive,
  settingsActive,
  requestsActive,
  groupsActive,
  callsActive,
  sidebarHidden,
  mobileOpen = false,
  onCloseMobileMenu,
}) {
  const invoke = (handler) => (...args) => {
    if (mobileOpen) onCloseMobileMenu?.();
    handler?.(...args);
  };

  return (
    <nav className={`navigation-rail${sidebarHidden || mobileOpen ? ' expanded' : ''}${mobileOpen ? ' mobile-open' : ''}`} aria-label="Main navigation">
      <button
        aria-expanded={!sidebarHidden}
        aria-label={sidebarHidden ? 'Show conversations sidebar' : 'Hide conversations sidebar'}
        className={`rail-action${sidebarHidden ? ' active' : ''}`}
        onClick={invoke(onToggleSidebar)}
        title={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
        type="button"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        <span className="rail-label">{sidebarHidden ? '' : 'Hide sidebar'}</span>
      </button>
      <button aria-label="Chats" className={`rail-action${!profileActive && !settingsActive && !requestsActive && !groupsActive && !callsActive ? ' active' : ''}`} onClick={invoke(onOpenChats)} title="Chats" type="button">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.8-3.1A7.5 7.5 0 1 1 20 11.5Z" />
          <path d="M8.5 11.5h7M8.5 14.5h4" />
        </svg>
        <span className="rail-label">Chats</span>
      </button>
      <button aria-label="Calls" aria-pressed={callsActive} className={`rail-action${callsActive ? ' active' : ''}`} onClick={invoke(onOpenCalls)} title="Calls" type="button">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 3.8 4.8 5.2c-.7.5-.9 1.4-.5 2.2 2.6 5.6 6.7 9.7 12.3 12.3.8.4 1.7.2 2.2-.5l1.4-2.2-4.4-3-1.7 1.7a14.4 14.4 0 0 1-5.8-5.8L10 8.2 7 3.8Z" />
        </svg>
        <span className="rail-label">Calls</span>
      </button>
      <button aria-label="Open command palette" className="rail-action" onClick={invoke(onOpenCommands)} title="Search and jump (Ctrl/⌘ K)" type="button">
        <span aria-hidden="true">⌕</span>
        <span className="rail-label">Search</span>
      </button>
      <button
        aria-label="Create or browse groups"
        aria-pressed={groupsActive}
        className={`create-room-button${groupsActive ? ' active' : ''}`}
        onClick={invoke(onOpenGroups)}
        title="Create or browse groups"
        type="button"
      >
        ＋
        <span className="rail-label">Groups</span>
      </button>
      <span className="rail-spacer" />
      <button
        aria-label="Friend requests"
        aria-pressed={requestsActive}
        className={`friend-req${requestsActive ? ' active' : ''}`}
        onClick={invoke(onOpenFriendRequests)}
        title="Friend requests"
        type="button"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19Z" />
          <path d="M16 5.3a3 3 0 0 1 0 5.8M16.5 13.2a4.5 4.5 0 0 1 4 4.5V19h-3" />
        </svg>
        <span className="rail-label">Friend requests</span>
      </button>

      <button
      aria-label="Settings"
      aria-pressed={settingsActive}
      className={`settings-button${settingsActive ? ' active' : ''}`}
      title="Settings"
      type="button"
      onClick={invoke(onOpenSettings)}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 1.7-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-2.4v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L8 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.7v-2.4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L8 8.6l1.7-1.7.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.2h2.4v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.7 1.7-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
        <span className="rail-label">Settings</span>
      </button>
    </nav>
  );
}
