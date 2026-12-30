import { useState } from 'react';

export default function GroupsPage({ conversations, onBack, onCreateGroup, onOpenGroup }) {
  const [groupName, setGroupName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const groups = conversations.filter((conversation) => conversation.kind === 'group');

  const submitGroup = async (event) => {
    event.preventDefault();
    const name = groupName.trim();
    if (!name || isCreating) return;
    setIsCreating(true);
    try {
      if (await onCreateGroup(name)) setGroupName('');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <main className="chat-window profile-page groups-page">
      <header className="profile-header">
        <button aria-label="Back to chats" className="profile-back" onClick={onBack} type="button">‹</button>
        <div>
          <p>YOUR COMMUNITIES</p>
          <h1>Groups</h1>
        </div>
      </header>
      <div className="profile-content groups-content">
        <form className="groups-create-form" onSubmit={submitGroup}>
          <label htmlFor="new-group-name">Create a group</label>
          <p>Start a shared room for a conversation.</p>
          <div>
            <input
              autoComplete="off"
              id="new-group-name"
              maxLength={50}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="e.g. weekend-plans"
              value={groupName}
            />
            <button disabled={!groupName.trim() || isCreating} type="submit">
              {isCreating ? 'Creating…' : 'Create group'}
            </button>
          </div>
        </form>
        <section aria-label="Created groups" className="friend-request-history groups-list">
          <h2 className="friend-requests-list-heading">Your groups <span>{groups.length}</span></h2>
          {groups.length ? groups.map((group) => (
            <button className="groups-list-item" key={group.room} onClick={() => onOpenGroup(group)} type="button">
              <span className="conversation-avatar group-avatar" aria-hidden="true">◎</span>
              <span>{group.name || group.room}</span>
              <span aria-hidden="true">›</span>
            </button>
          )) : <p className="friend-request-history-empty">No groups yet. Create one to get started.</p>}
        </section>
      </div>
    </main>
  );
}
