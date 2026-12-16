import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import './App.css';
import ChatWindow from './ChatWindow';
import CommandPalette from './CommandPalette';
import ConversationDrawer from './ConversationDrawer';
import NavigationRail from './NavigationRail';
import Sidebar from './Sidebar';
import ProfilePage from './ProfilePage';

const BACKEND_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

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

async function apiRequest(path, token, options = {}) {
  const headers = { ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${BACKEND_URL}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const responseDetails = `Request failed with status ${response.status}${response.statusText ? `: ${response.statusText}` : ''}`;
    const error = new Error(data.error || data.message || data.msg || responseDetails);
    error.status = response.status;
    throw error;
  }
  return data;
}

function encodeAttachment(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      resolve({
        filename: file.name,
        mime_type: file.type,
        data: dataUrl.split(',', 2)[1] || '',
      });
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function AuthPage({ onSubmit, isRegisterPage, onToggle, error, notice, isSubmitting }) {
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


function ContactProfilePage({ username, profile, isLoading, online, onBack }) {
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

function SettingsPage({ onBack, onLogout, onDeleteAccount, isDeleting, currentUser, profileActive, onOpenChats, onOpenProfile, theme, onToggleTheme }) {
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

function FriendRequestsPage({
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

function GroupsPage({ conversations, onBack, onCreateGroup, onOpenGroup }) {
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

function CallOverlay({ call, onAccept, onEnd }) {
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const remoteAudio = useRef(null);
  useEffect(() => {
    if (localVideo.current && call?.localStream) localVideo.current.srcObject = call.localStream;
    if (remoteVideo.current && call?.remoteStream) remoteVideo.current.srcObject = call.remoteStream;
    if (remoteAudio.current && call?.remoteStream) remoteAudio.current.srcObject = call.remoteStream;
  }, [call]);
  if (!call) return null;
  return (
    <div className="call-overlay" role="dialog" aria-label={`${call.mode === 'video' ? 'Video' : 'Voice'} call with ${call.peer}`}>
      <div className="call-card">
        <strong>{call.status === 'ringing' ? `${call.peer} is calling` : `${call.mode === 'video' ? 'Video' : 'Voice'} call · ${call.peer}`}</strong>
        {call.status === 'ringing' && <p>Incoming {call.mode} call</p>}
        <audio autoPlay ref={remoteAudio} />
        {call.mode === 'video' && <div className="call-videos"><video autoPlay playsInline ref={remoteVideo} /><video autoPlay muted playsInline ref={localVideo} /></div>}
        {call.status === 'ringing' && <button onClick={onAccept} type="button">Answer</button>}
        <button className="call-end" onClick={onEnd} type="button">{call.status === 'ringing' ? 'Decline' : 'End call'}</button>
      </div>
    </div>
  );
}

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('reishi-theme') || 'light');
  const [isRegisterPage, setIsRegisterPage] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem('token') || '');
  const [currentUser, setCurrentUser] = useState(() => localStorage.getItem('username') || '');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [connectionState, setConnectionState] = useState(token ? 'connecting' : 'disconnected');
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(Boolean(token));
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileDeleting, setProfileDeleting] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [receivedRequestHistory, setReceivedRequestHistory] = useState([]);
  const [requestHistoryLoading, setRequestHistoryLoading] = useState(false);
  const [contactProfileUsername, setContactProfileUsername] = useState('');
  const [contactProfile, setContactProfile] = useState(null);
  const [contactProfileLoading, setContactProfileLoading] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [friendRequests, setFriendRequests] = useState([]);
  const [activeRoom, setActiveRoom] = useState('');
  const [messages, setMessages] = useState([]);
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [directorySearch, setDirectorySearch] = useState('');
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [replyTarget, setReplyTarget] = useState(null);
  const [mobileView, setMobileView] = useState('sidebar');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandUsers, setCommandUsers] = useState([]);
  const [infoOpen, setInfoOpen] = useState(false);
  const [pinnedMessages, setPinnedMessages] = useState({});
  const [copyNotice, setCopyNotice] = useState('');
  const [call, setCall] = useState(null);
  const copyNoticeTimeoutRef = useRef(null);

  const socketRef = useRef(null);
  const callRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const pendingCallCandidatesRef = useRef([]);
  const roomRef = useRef('');
  const joinedRoomRef = useRef('');
  const typingTimersRef = useRef(new Map());
  const loadedLastMessageRef = useRef(null);
  const readCursorsRef = useRef(new Map());
  const typingTimeoutRef = useRef(null);
  const attachmentUrlCacheRef = useRef(new Map());
  const attachmentObjectUrlsRef = useRef(new Set());

  const activeConversation = conversations.find((item) => item.room === activeRoom) || null;

  const stopCall = useCallback((notify = true) => {
    const current = callRef.current;
    if (notify && current) {
      socketRef.current?.emit('call_signal', {
        room: current.room,
        target: current.peer,
        signal: { type: 'end' },
      });
    }
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;
    pendingCallCandidatesRef.current = [];
    current?.localStream?.getTracks().forEach((track) => track.stop());
    callRef.current = null;
    setCall(null);
  }, []);

  const startCall = useCallback(async (mode) => {
    if (!activeConversation || activeConversation.kind !== 'direct' || !socketRef.current?.connected) return;
    if (callRef.current) stopCall();
    try {
      const localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' });
      const peer = activeConversation.username || activeConversation.name;
      const nextCall = { room: activeConversation.room, peer, mode, status: 'calling', localStream, remoteStream: null };
      callRef.current = nextCall;
      setCall(nextCall);
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peerConnectionRef.current = pc;
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      pc.ontrack = (event) => setCall((value) => value ? { ...value, remoteStream: event.streams[0] } : value);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') setCall((value) => value ? { ...value, status: 'connected' } : value);
        if (pc.connectionState === 'failed') { setError('The call could not connect.'); stopCall(); }
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) socketRef.current?.emit('call_signal', { room: nextCall.room, target: peer, signal: { type: 'candidate', candidate: event.candidate.toJSON() } });
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socketRef.current.emit('call_signal', { room: nextCall.room, target: peer, signal: { type: 'offer', mode, description: offer } }, (result) => {
        if (result?.error) { setError(result.error); stopCall(false); }
      });
    } catch (callError) {
      stopCall(false);
      setError(callError.name === 'NotAllowedError' ? 'Allow microphone access to place a call.' : 'Could not start the call. Check your microphone and camera permissions.');
    }
  }, [activeConversation, stopCall]);

  const acceptCall = useCallback(async () => {
    const current = callRef.current;
    if (!current?.offer) return;
    try {
      const localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: current.mode === 'video' });
      current.localStream = localStream;
      current.status = 'connecting';
      setCall({ ...current });
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peerConnectionRef.current = pc;
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      pc.ontrack = (event) => setCall((value) => value ? { ...value, remoteStream: event.streams[0] } : value);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') setCall((value) => value ? { ...value, status: 'connected' } : value);
        if (pc.connectionState === 'failed') { setError('The call could not connect.'); stopCall(); }
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) socketRef.current?.emit('call_signal', { room: current.room, target: current.peer, signal: { type: 'candidate', candidate: event.candidate.toJSON() } });
      };
      await pc.setRemoteDescription(current.offer);
      for (const candidate of pendingCallCandidatesRef.current) await pc.addIceCandidate(candidate).catch(() => {});
      pendingCallCandidatesRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socketRef.current?.emit('call_signal', { room: current.room, target: current.peer, signal: { type: 'answer', description: answer } });
    } catch {
      setError('Could not answer the call. Check your microphone and camera permissions.');
      stopCall();
    }
  }, [stopCall]);

  const hydrateMessage = useCallback(async (message) => {
    if (!message.attachments?.length) return message;
    const attachments = await Promise.all(message.attachments.map(async (attachment) => {
      const cachedUrl = attachmentUrlCacheRef.current.get(attachment.attachment_id);
      if (cachedUrl) return { ...attachment, preview_url: cachedUrl };
      try {
        const response = await fetch(`${BACKEND_URL}${attachment.url}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return { ...attachment, preview_url: '' };
        const objectUrl = URL.createObjectURL(await response.blob());
        attachmentUrlCacheRef.current.set(attachment.attachment_id, objectUrl);
        attachmentObjectUrlsRef.current.add(objectUrl);
        return { ...attachment, preview_url: objectUrl };
      } catch {
        return { ...attachment, preview_url: '' };
      }
    }));
    return { ...message, attachments };
  }, [token]);

  const hydrateMessages = useCallback(
    (items) => Promise.all(items.map(hydrateMessage)),
    [hydrateMessage],
  );

  useEffect(() => {
    localStorage.setItem('reishi-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    const loadProfile = async () => {
      try {
        const data = await apiRequest('/api/profile', token);
        if (!active) return;
        setProfile(data);
      } catch (loadError) {
        if (active) setError(loadError.message);
      } finally {
        if (active) setProfileLoading(false);
      }
    };
    loadProfile();
    return () => { active = false; };
  }, [token]);

  useEffect(() => () => {
    if (copyNoticeTimeoutRef.current) clearTimeout(copyNoticeTimeoutRef.current);
  }, []);

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandQuery('');
        setCommandOpen(true);
      } else if (event.key === 'Escape') {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    if (!commandOpen || !commandQuery.trim() || !token) return undefined;
    let active = true;
    const timeout = setTimeout(() => {
      apiRequest(`/api/users?search=${encodeURIComponent(commandQuery.trim())}`, token)
        .then((items) => { if (active) setCommandUsers(items); })
        .catch((loadError) => { if (active) setError(loadError.message); });
    }, 140);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [commandOpen, commandQuery, token]);

  const stopTyping = useCallback((room = activeRoom) => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    const socket = socketRef.current;
    if (socket?.connected && room) socket.emit('stop_typing', { room });
  }, [activeRoom]);

  const handleTyping = useCallback((isTyping) => {
    const socket = socketRef.current;
    if (!socket?.connected || !activeRoom) return;
    if (!isTyping) {
      stopTyping(activeRoom);
      return;
    }
    socket.emit('typing', { room: activeRoom });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('stop_typing', { room: activeRoom });
      typingTimeoutRef.current = null;
    }, 2000);
  }, [activeRoom, stopTyping]);

  const refreshConversations = useCallback(async () => {
    if (!token) return [];
    const items = await apiRequest('/api/conversations', token);
    setConversations(items);
    setActiveRoom((current) => items.some((item) => item.room === current)
      ? current
      : items[0]?.room || '');
    return items;
  }, [token]);

  const refreshFriendRequests = useCallback(async () => {
    if (!token) return [];
    const items = await apiRequest('/api/friend-requests', token);
    setFriendRequests(items);
    return items;
  }, [token]);

  const refreshFriendRequestHistory = useCallback(async () => {
    if (!token) return [];
    const items = await apiRequest('/api/friend-requests/history', token);
    setReceivedRequestHistory(items);
    return items;
  }, [token]);

  const logout = useCallback(() => {
    stopTyping(activeRoom);
    localStorage.removeItem('token');
    localStorage.removeItem('username');
    setToken('');
    setCurrentUser('');
    setProfile(null);
    setProfileOpen(false);
    setRequestsOpen(false);
    setReceivedRequestHistory([]);
    setRequestHistoryLoading(false);
    setContactProfileUsername('');
    setContactProfile(null);
    setConversations([]);
    setFriendRequests([]);
    setMessages([]);
    setDirectoryUsers([]);
    setActiveRoom('');
    setOnlineUsers([]);
    setTypingUsers([]);
    setReplyTarget(null);
    setPinnedMessages({});
    setConnectionState('disconnected');
    setError('');
    setNotice('');
    for (const objectUrl of attachmentObjectUrlsRef.current) URL.revokeObjectURL(objectUrl);
    attachmentObjectUrlsRef.current.clear();
    attachmentUrlCacheRef.current.clear();
  }, [activeRoom, stopTyping]);

  useEffect(() => {
    if (!token || !contactProfileUsername) return undefined;
    let active = true;
    const loadContactProfile = async () => {
      try {
        return await apiRequest(`/api/users/${encodeURIComponent(contactProfileUsername)}/profile`, token);
      } catch (loadError) {
        if (loadError.status !== 404) throw loadError;
        const users = await apiRequest(`/api/users?search=${encodeURIComponent(contactProfileUsername)}`, token);
        const user = users.find((item) => item.username === contactProfileUsername);
        if (!user) throw new Error('Profile not found');
        return user;
      }
    };
    loadContactProfile()
      .then((data) => {
        if (active) setContactProfile(data);
      })
      .catch((loadError) => {
        if (!active) return;
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
        setContactProfileUsername('');
      })
      .finally(() => {
        if (active) setContactProfileLoading(false);
      });
    return () => { active = false; };
  }, [contactProfileUsername, logout, token]);

  const handleAuthSubmit = async (username, password, registerMode) => {
    setError('');
    setNotice('');
    setIsSubmitting(true);
    try {
      const data = await apiRequest(`/api/${registerMode ? 'register' : 'login'}`, '', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      if (registerMode) {
        setIsRegisterPage(false);
        setNotice('Account created. Sign in to continue.');
        return true;
      }
      localStorage.setItem('token', data.token);
      localStorage.setItem('username', data.username || username);
      setProfileLoading(true);
      setToken(data.token);
      setCurrentUser(data.username || username);
      setConnectionState('connecting');
      return true;
    } catch (authError) {
      setError(authError.message || 'Could not reach the server. Check that the backend is running.');
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    apiRequest('/api/conversations', token)
      .then((items) => {
        if (!active) return;
        setConversations(items);
        setActiveRoom((current) => items.some((item) => item.room === current)
          ? current
          : items[0]?.room || '');
      })
      .catch((loadError) => {
        if (!active) return;
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
      });
    return () => { active = false; };
  }, [logout, token]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    apiRequest('/api/friend-requests', token)
      .then((items) => {
        if (active) setFriendRequests(items);
      })
      .catch((loadError) => {
        if (!active) return;
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
      });
    return () => { active = false; };
  }, [logout, token]);

  useEffect(() => {
    if (!token || !directorySearch.trim()) return undefined;
    let active = true;
    const timeout = setTimeout(() => {
      apiRequest(`/api/users?search=${encodeURIComponent(directorySearch.trim())}`, token)
        .then((users) => { if (active) setDirectoryUsers(users); })
        .catch((loadError) => {
          if (!active) return;
          if (loadError.status === 401 || loadError.status === 422) logout();
          else setError(loadError.message);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [directorySearch, logout, token]);

  useEffect(() => {
    if (!token) return undefined;
    const socket = io(BACKEND_URL || undefined, {
      auth: { token },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionState('connected');
      setError('');
      if (roomRef.current) {
        const room = roomRef.current;
        socket.emit('join', { room }, (result) => {
          if (result?.error) setError(result.error);
          else {
            joinedRoomRef.current = room;
            if (loadedLastMessageRef.current != null) {
              socket.emit('mark_read', { room, message_id: loadedLastMessageRef.current });
            }
          }
        });
      }
    });
    socket.on('disconnect', () => {
      setConnectionState('disconnected');
      setOnlineUsers([]);
      setTypingUsers([]);
      joinedRoomRef.current = '';
    });
    socket.on('connect_error', (socketError) => {
      setConnectionState('disconnected');
      setError(`Chat connection failed: ${socketError.message}`);
    });
    socket.on('call_signal', async ({ room, from, signal } = {}) => {
      if (!room || !from || !signal) return;
      if (signal.type === 'offer') {
        if (callRef.current) {
          socket.emit('call_signal', { room, target: from, signal: { type: 'end' } });
          return;
        }
        pendingCallCandidatesRef.current = [];
        const incoming = { room, peer: from, mode: signal.mode === 'video' ? 'video' : 'audio', status: 'ringing', offer: signal.description, localStream: null, remoteStream: null };
        callRef.current = incoming;
        setCall(incoming);
      } else if (callRef.current?.room === room && callRef.current.peer === from) {
        if (signal.type === 'answer' && peerConnectionRef.current) {
          await peerConnectionRef.current.setRemoteDescription(signal.description).catch(() => {});
          for (const candidate of pendingCallCandidatesRef.current) await peerConnectionRef.current.addIceCandidate(candidate).catch(() => {});
          pendingCallCandidatesRef.current = [];
          setCall((value) => value ? { ...value, status: 'connected' } : value);
        } else if (signal.type === 'candidate') {
          if (peerConnectionRef.current?.remoteDescription) await peerConnectionRef.current.addIceCandidate(signal.candidate).catch(() => {});
          else pendingCallCandidatesRef.current.push(signal.candidate);
        } else if (signal.type === 'end') stopCall(false);
      }
    });
    socket.on('user_presence', ({ username, online, last_seen: lastSeen } = {}) => {
      if (!username) return;
      setDirectoryUsers((users) => users.map((user) => user.username === username
        ? { ...user, online, last_seen: lastSeen }
        : user));
      setConversations((items) => items.map((item) => item.username === username
        ? { ...item, online, last_seen: lastSeen }
        : item));
    });
    socket.on('room_presence', ({ room, users } = {}) => {
      if (room === roomRef.current) setOnlineUsers(Array.isArray(users) ? users : []);
    });
    socket.on('user_typing', ({ room, username } = {}) => {
      if (room !== roomRef.current || !username || username === currentUser) return;
      setTypingUsers((users) => users.includes(username) ? users : [...users, username]);
      const previous = typingTimersRef.current.get(username);
      if (previous) clearTimeout(previous);
      typingTimersRef.current.set(username, setTimeout(() => {
        setTypingUsers((users) => users.filter((user) => user !== username));
        typingTimersRef.current.delete(username);
      }, 2000));
    });
    socket.on('user_stopped_typing', ({ room, username } = {}) => {
      if (room !== roomRef.current || !username) return;
      const timeout = typingTimersRef.current.get(username);
      if (timeout) clearTimeout(timeout);
      typingTimersRef.current.delete(username);
      setTypingUsers((users) => users.filter((user) => user !== username));
    });
    socket.on('receive_message', (message) => {
      if (message.room !== roomRef.current) return;
      hydrateMessage(message).then((hydratedMessage) => {
        if (hydratedMessage.room !== roomRef.current) return;
        setMessages((items) => items.some((item) => item.message_id === hydratedMessage.message_id)
          ? items
          : [...items, hydratedMessage]);
      });
      setTypingUsers((users) => users.filter((user) => user !== message.sender));
    });
    socket.on('message_status', ({ room, statuses } = {}) => {
      if (room !== roomRef.current || !Array.isArray(statuses)) return;
      const updates = new Map(statuses.map((item) => [item.message_id, item.status]));
      setMessages((items) => items.map((item) => updates.has(item.message_id)
        ? { ...item, status: updates.get(item.message_id) }
        : item));
    });
    socket.on('reaction_updated', (reaction) => {
      if (reaction.room !== roomRef.current) return;
      setMessages((items) => items.map((item) => {
        if (item.message_id !== reaction.message_id) return item;
        const remaining = (item.reactions || []).filter((entry) => entry.emoji !== reaction.emoji);
        if (reaction.count > 0) {
          remaining.push({
            emoji: reaction.emoji,
            count: reaction.count,
            reacted: reaction.users?.includes(currentUser) || false,
          });
        }
        return { ...item, reactions: remaining };
      }));
    });
    socket.on('message_deleted', ({ message_id: messageId, room } = {}) => {
      if (room === roomRef.current) {
        setMessages((items) => items.filter((item) => item.message_id !== messageId));
        setPinnedMessages((items) => items[room]?.message_id === messageId
          ? { ...items, [room]: null }
          : items);
      }
    });
    socket.on('pinned_message', ({ room, pinned_message: pinnedMessage } = {}) => {
      if (!room) return;
      setPinnedMessages((items) => ({ ...items, [room]: pinnedMessage || null }));
    });
    socket.on('conversation_activity', () => {
      refreshConversations().catch((loadError) => setError(loadError.message));
    });
    socket.on('friend_requests_updated', () => {
      refreshFriendRequests().catch((loadError) => setError(loadError.message));
      refreshFriendRequestHistory().catch((loadError) => setError(loadError.message));
      refreshConversations().catch((loadError) => setError(loadError.message));
    });

    const typingTimers = typingTimersRef.current;
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      for (const timeout of typingTimers.values()) clearTimeout(timeout);
      typingTimers.clear();
      stopCall(false);
      socket.disconnect();
      socketRef.current = null;
      joinedRoomRef.current = '';
    };
  }, [currentUser, hydrateMessage, refreshConversations, refreshFriendRequestHistory, refreshFriendRequests, stopCall, token]);

  useEffect(() => {
    roomRef.current = activeRoom;
    loadedLastMessageRef.current = null;
    if (!token || !activeRoom) return undefined;

    let active = true;
    const controller = new AbortController();
    const previousRoom = joinedRoomRef.current;
    const socket = socketRef.current;
    if (previousRoom && previousRoom !== activeRoom && socket?.connected) {
      socket.emit('leave', { room: previousRoom });
      joinedRoomRef.current = '';
    }
    apiRequest(`/api/messages/${encodeURIComponent(activeRoom)}`, token, { signal: controller.signal })
      .then(async (rawItems) => {
        const items = await hydrateMessages(rawItems);
        if (!active) return;
        setMessages(items);
        const latestId = items.at(-1)?.message_id;
        loadedLastMessageRef.current = latestId ?? null;
        const currentSocket = socketRef.current;
        if (currentSocket?.connected) {
          currentSocket.emit('join', { room: activeRoom }, (result) => {
            if (!active) return;
            if (result?.error) {
              setError(result.error);
              return;
            }
            joinedRoomRef.current = activeRoom;
            if (latestId != null) currentSocket.emit('mark_read', { room: activeRoom, message_id: latestId });
          });
        }
      })
      .catch((loadError) => {
        if (!active || loadError.name === 'AbortError') return;
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeRoom, hydrateMessages, logout, token]);

  useEffect(() => {
    if (!token || !activeRoom) return undefined;
    let active = true;
    apiRequest(`/api/pinned/${encodeURIComponent(activeRoom)}`, token)
      .then((pinnedMessage) => {
        if (active) setPinnedMessages((items) => ({ ...items, [activeRoom]: pinnedMessage }));
      })
      .catch((loadError) => { if (active && loadError.status !== 404) setError(loadError.message); });
    return () => { active = false; };
  }, [activeRoom, token]);

  const handleSelectConversation = (conversation) => {
    setProfileOpen(false);
    setRequestsOpen(false);
    setGroupsOpen(false);
    setContactProfileUsername('');
    if (conversation.room !== activeRoom) {
      stopTyping(activeRoom);
      setMessages([]);
      setReplyTarget(null);
      setOnlineUsers([]);
      setTypingUsers([]);
    }
    setActiveRoom(conversation.room);
    setInfoOpen(false);
    setMobileView('chat');
  };

  const handleOpenDirectConversation = async (username) => {
    setGroupsOpen(false);
    try {
      const direct = await apiRequest(`/api/direct-messages/${encodeURIComponent(username)}`, token, { method: 'POST' });
      await refreshConversations();
      stopTyping(activeRoom);
      setMessages([]);
      setReplyTarget(null);
      setOnlineUsers([]);
      setTypingUsers([]);
      setActiveRoom(direct.room);
      setDirectorySearch('');
      setMobileView('chat');
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const handleStartDirect = async (username) => {
    const conversation = conversations.find((item) => item.kind === 'direct' && item.username === username);
    if (conversation) {
      handleSelectConversation(conversation);
      setDirectorySearch('');
      return;
    }

    setProfileOpen(false);
    setRequestsOpen(false);
    setGroupsOpen(false);
    try {
      const request = await apiRequest(`/api/friend-requests/${encodeURIComponent(username)}`, token, { method: 'POST' });
      if (request.status === 'friends') {
        await handleOpenDirectConversation(username);
        return;
      }
      await refreshFriendRequests();
      setDirectorySearch('');
      setError(request.status === 'incoming'
        ? 'This person has already sent you a friend request. Accept it in Friend requests.'
        : '');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const handleRespondFriendRequest = async (requestId, action) => {
    try {
      await apiRequest(`/api/friend-requests/${requestId}/${action}`, token, { method: 'POST' });
      await Promise.all([refreshFriendRequests(), refreshFriendRequestHistory(), refreshConversations()]);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const handleCreateGroup = async (room) => {
    setProfileOpen(false);
    setRequestsOpen(false);
    try {
      const group = await apiRequest('/api/group-rooms', token, {
        method: 'POST',
        body: JSON.stringify({ room }),
      });
      await refreshConversations();
      setGroupsOpen(false);
      stopTyping(activeRoom);
      setMessages([]);
      setReplyTarget(null);
      setOnlineUsers([]);
      setTypingUsers([]);
      setActiveRoom(group.room);
      setMobileView('chat');
      setError('');
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    }
  };

  const handleSendMessage = async (text, replyToId, files = []) => {
    const socket = socketRef.current;
    if (!socket?.connected || !activeRoom) {
      setError('Reconnecting. Your message has not been sent.');
      return false;
    }
    let attachments;
    try {
      attachments = await Promise.all(files.map(encodeAttachment));
    } catch (sendError) {
      setError(sendError.message);
      return false;
    }
    stopTyping(activeRoom);
    return new Promise((resolve) => {
      socket.emit('send_message', { room: activeRoom, text, reply_to_id: replyToId, attachments }, (result) => {
        if (result?.error) {
          setError(result.error);
          resolve(false);
          return;
        }
        setReplyTarget(null);
        setError('');
        resolve(true);
      });
    });
  };

  const handleMarkRead = useCallback((messageId) => {
    const socket = socketRef.current;
    const room = roomRef.current;
    const previousReadId = readCursorsRef.current.get(room) || 0;
    if (socket?.connected && room && messageId != null && messageId > previousReadId) {
      readCursorsRef.current.set(room, messageId);
      socket.emit('mark_read', { room, message_id: messageId });
      setConversations((items) => items.map((item) => item.room === room
        ? { ...item, unread_count: 0 }
        : item));
    }
  }, []);

  const handleDeleteMessage = (message) => {
    if (!window.confirm('Delete this message for everyone?')) return;
    socketRef.current?.emit('delete_message', {
      room: activeRoom,
      message_id: message.message_id,
    }, (result) => {
      if (result?.error) setError(result.error);
    });
  };

  const handleReaction = (messageId, emoji) => {
    socketRef.current?.emit('react_message', { room: activeRoom, message_id: messageId, emoji }, (result) => {
      if (result?.error) setError(result.error);
    });
  };

  const handlePinMessage = (message) => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      setError('Reconnect before pinning messages.');
      return;
    }
    const isPinned = pinnedMessages[activeRoom]?.message_id === message.message_id;
    socket.emit(isPinned ? 'unpin_message' : 'pin_message', {
      room: activeRoom,
      message_id: message.message_id,
    }, (result) => {
      if (result?.error) setError(result.error);
    });
  };

  const handleCopyMessage = async (message) => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopyNotice('Message copied');
      if (copyNoticeTimeoutRef.current) clearTimeout(copyNoticeTimeoutRef.current);
      copyNoticeTimeoutRef.current = setTimeout(() => setCopyNotice(''), 1800);
    } catch {
      setError('Clipboard access is unavailable in this browser.');
    }
  };

  const toggleAuthMode = () => {
    setIsRegisterPage((value) => !value);
    setError('');
    setNotice('');
  };

  const handleDirectorySearch = (value) => {
    setDirectorySearch(value);
    if (!value.trim()) setDirectoryUsers([]);
  };

  const closeCommandPalette = () => {
    setCommandOpen(false);
    setCommandQuery('');
    setCommandUsers([]);
  };

  const handleCommandStartDirect = (username) => {
    closeCommandPalette();
    handleStartDirect(username);
  };

  const handleOpenProfile = () => {
    setContactProfileUsername('');
    setRequestsOpen(false);
    setGroupsOpen(false);
    setProfileOpen(true);
    setInfoOpen(false);
    setMobileView('chat');
  };

  const handleOpenSettings = () => {
    if (settingsOpen) {
      setSettingsOpen(false);
      setProfileOpen(false);
      setMobileView('sidebar');
      return;
    }
    setProfileOpen(false);
    setRequestsOpen(false);
    setGroupsOpen(false);
    setContactProfileUsername('');
    setSettingsOpen(true);
    setInfoOpen(false);
    setMobileView('chat');
  };

  const handleSaveProfile = async (username, bio) => {
    setProfileSaving(true);
    const body = new FormData();
    body.append('bio', bio);
    body.append('username', username);
    try {
      const result = await apiRequest('/api/profile', token, {
        method: 'PUT',
        body,
      });
      setProfile(result.profile);
      setCurrentUser(result.profile.username);
      localStorage.setItem('username', result.profile.username);
      localStorage.setItem('token', result.token);
      setToken(result.token);
      setDirectorySearch('');
      setDirectoryUsers([]);
      setCommandUsers([]);
      setError('');
      try {
        setConversations(await apiRequest('/api/conversations', result.token));
      } catch (refreshError) {
        setError(`Username changed, but conversations could not refresh: ${refreshError.message}`);
      }
      return true;
    } catch (saveError) {
      if (saveError.status === 401 || saveError.status === 422) logout();
      else setError(saveError.message);
      return false;
    } finally {
      setProfileSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Delete your account, messages, and private conversations? This cannot be undone.')) return;
    setProfileDeleting(true);
    try {
      await apiRequest('/api/profile', token, { method: 'DELETE' });
      logout();
      setNotice('Your account has been deleted.');
    } catch (deleteError) {
      if (deleteError.status === 401 || deleteError.status === 422) logout();
      setError(deleteError.message);
    } finally {
      setProfileDeleting(false);
    }
  };

  const handleOpenChats = () => {
    setSettingsOpen(false);
    setProfileOpen(false);
    setRequestsOpen(false);
    setGroupsOpen(false);
    setContactProfileUsername('');
    setMobileView('sidebar');
  };

  const handleOpenGroups = () => {
    setSettingsOpen(false);
    setProfileOpen(false);
    setRequestsOpen(false);
    setContactProfileUsername('');
    setGroupsOpen(true);
    setInfoOpen(false);
    setMobileView('chat');
  };

  const handleOpenFriendRequests = () => {
    setSettingsOpen(false);
    setProfileOpen(false);
    setGroupsOpen(false);
    setContactProfileUsername('');
    setRequestsOpen(true);
    setInfoOpen(false);
    setMobileView('chat');
    setRequestHistoryLoading(true);
    refreshFriendRequestHistory()
      .catch((loadError) => {
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
      })
      .finally(() => setRequestHistoryLoading(false));
  };

  const handleViewContactProfile = (username) => {
    if (!username) return;
    setSettingsOpen(false);
    setProfileOpen(false);
    setRequestsOpen(false);
    setGroupsOpen(false);
    setContactProfile(null);
    setContactProfileLoading(true);
    setContactProfileUsername(username);
    setInfoOpen(false);
    setMobileView('chat');
  };

  const jumpToMessage = (messageId) => {
    closeCommandPalette();
    setMobileView('chat');
    requestAnimationFrame(() => {
      document.getElementById(`message-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  if (!token) {
    return (
      <div className="theme-root" data-theme={theme}>
        <AuthPage
          error={error}
          isRegisterPage={isRegisterPage}
          isSubmitting={isSubmitting}
          notice={notice}
          onSubmit={handleAuthSubmit}
          onToggle={toggleAuthMode}
        />
      </div>
    );
  }

  return (
    <div className={`messenger-shell ${mobileView === 'chat' ? 'show-chat' : 'show-sidebar'}`} data-theme={theme}>
      <div className={`messenger-layout${infoOpen && !profileOpen && !requestsOpen && !groupsOpen && !contactProfileUsername ? ' with-info' : ''}${sidebarHidden ? ' sidebar-collapsed' : ''}`}>
        <NavigationRail
          currentUser={currentUser}
          onOpenChats={handleOpenChats}
          onOpenSettings={handleOpenSettings}
          onOpenCommands={() => { setCommandQuery(''); setCommandOpen(true); }}
          onToggleSidebar={() => setSidebarHidden((hidden) => !hidden)}
          onOpenFriendRequests={handleOpenFriendRequests}
          onOpenGroups={handleOpenGroups}
          onOpenProfile={handleOpenProfile}
          profileActive={profileOpen}
          settingsActive={settingsOpen}
          requestsActive={requestsOpen}
          groupsActive={groupsOpen}
          sidebarHidden={sidebarHidden}
        />



        <Sidebar
          activeRoom={activeRoom}
          conversations={conversations}
          currentUser={currentUser}
          mobileHidden={mobileView === 'chat'}
          onSelectConversation={handleSelectConversation}
        />
        {contactProfileUsername ? (
          <ContactProfilePage
            isLoading={contactProfileLoading}
            onBack={handleOpenChats}
            online={Boolean(contactProfile?.online ?? activeConversation?.online)}
            profile={contactProfile}
            username={contactProfileUsername}
          />
        ) : profileOpen ? (
          <ProfilePage
            key={profile?.username || 'profile-pending'}
            connectionState={connectionState}
            currentUser={currentUser}
            isDeleting={profileDeleting}
            isLoading={profileLoading}
            isSaving={profileSaving}
            onBack={() => {
              setProfileOpen(false);
              setMobileView('chat');
            }}
            onDeleteAccount={handleDeleteAccount}
            onLogout={logout}
            onSave={handleSaveProfile}
            profile={profile}
          />
        ) : settingsOpen ? (
          <SettingsPage
            currentUser={currentUser}
            isDeleting={profileDeleting}
            onBack={handleOpenChats}
            onDeleteAccount={handleDeleteAccount}
            onOpenChats={handleOpenChats}
            onOpenProfile={handleOpenProfile}
            onLogout={logout}
            onToggleTheme={() => setTheme((value) => value === 'light' ? 'dark' : 'light')}
            profileActive={profileOpen}
            theme={theme}
          />
        ) : requestsOpen ? (
          <FriendRequestsPage
            currentUser={currentUser}
            conversations={conversations}
            friendRequests={friendRequests}
            isLoading={requestHistoryLoading}
            onSearchChange={handleDirectorySearch}
            onBack={handleOpenChats}
            onMessage={handleStartDirect}
            onRespond={handleRespondFriendRequest}
            onStartDirect={handleStartDirect}
            onViewProfile={handleViewContactProfile}
            requests={receivedRequestHistory}
            search={directorySearch}
            users={directoryUsers}
          />
        ) : groupsOpen ? (
          <GroupsPage
            conversations={conversations}
            onBack={handleOpenChats}
            onCreateGroup={handleCreateGroup}
            onOpenGroup={(group) => {
              setGroupsOpen(false);
              handleSelectConversation(group);
            }}
          />
        ) : (
          <ChatWindow
            key={activeRoom}
            connectionState={connectionState}
            conversation={activeConversation}
            currentUser={currentUser}
            messages={messages}
            onCopy={handleCopyMessage}
            onBack={() => setMobileView('sidebar')}
            onPinMessage={handlePinMessage}
            onToggleInfo={() => setInfoOpen((value) => !value)}
            onCancelReply={() => setReplyTarget(null)}
            onDelete={handleDeleteMessage}
            onMarkRead={handleMarkRead}
            onReact={handleReaction}
            onReply={setReplyTarget}
            onSendMessage={handleSendMessage}
            onTyping={handleTyping}
            onViewProfile={handleViewContactProfile}
            onStartCall={startCall}
            onlineUsers={onlineUsers}
            replyTarget={replyTarget}
            pinnedMessage={pinnedMessages[activeRoom] || null}
            typingUsers={typingUsers}
          />
        )}
        {infoOpen && !profileOpen && !requestsOpen && !groupsOpen && !contactProfileUsername && (
          <ConversationDrawer
            conversation={activeConversation}
            messages={messages}
            onClose={() => setInfoOpen(false)}
            onlineUsers={onlineUsers}
          />
        )}
      </div>
      <CallOverlay call={call} onAccept={acceptCall} onEnd={() => stopCall()} />
      {error && (
        <div className="app-toast" role="alert">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError('')} type="button">×</button>
        </div>
      )}
      {copyNotice && <div className="copy-toast" role="status">{copyNotice}</div>}
      <CommandPalette
        conversations={conversations}
        messages={messages}
        onClose={closeCommandPalette}
        onJumpToMessage={jumpToMessage}
        onQueryChange={setCommandQuery}
        onSelectConversation={handleSelectConversation}
        onStartDirect={handleCommandStartDirect}
        open={commandOpen}
        query={commandQuery}
        users={commandUsers}
      />
    </div>
  );
}
  







export default App;
