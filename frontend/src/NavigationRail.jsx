
export default function NavigationRail({
  currentUser,
  onOpenChats,
  onOpenCommands,
  onOpenFriendRequests,
  onOpenProfile,
  profileActive,
  requestsActive,
}) {
  const handleToggleNavigation = () => {
    if (profileActive) onOpenChats();
    else onOpenProfile();
  };

  return (
    <nav className="navigation-rail" aria-label="Main navigation">
      <button aria-label="REISHI home" className="rail-brand" onClick={onOpenChats} type="button">R</button>
      <button aria-label="Chats" className={`rail-action${!profileActive && !requestsActive ? ' active' : ''}`} onClick={onOpenChats} title="Chats" type="button">
        <span class="material-symbols-outlined" >
       m  
      </span>
      </button>
      <button aria-label="Open command palette" className="rail-action" onClick={onOpenCommands} title="Search and jump (Ctrl/⌘ K)" type="button">
        <span aria-hidden="true">⌕</span>
      </button>
      <span className="rail-spacer" />
      <button
        aria-label="Friend requests"
        aria-pressed={requestsActive}
        className={`friend-req${requestsActive ? ' active' : ''}`}
        onClick={onOpenFriendRequests}
        title="Friend requests"
        type="button"
      >
        <span aria-hidden="true">F</span>
      </button>

      <button
        aria-label={`View profile for ${currentUser}`}
        aria-pressed={profileActive}
        className={`rail-user${profileActive ? ' active' : ''}`}
        onClick={handleToggleNavigation}
        title={`Profile: ${currentUser}`}
        type="button"
      >
        {(currentUser || '?').slice(0, 1).toUpperCase()}
      </button>
    </nav>
  );
}
