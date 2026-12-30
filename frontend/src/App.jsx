import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import './App.css';
import ChatWindow from './ChatWindow';
import CommandPalette from './CommandPalette';
import ConversationDrawer from './ConversationDrawer';
import NavigationRail from './NavigationRail';
import Sidebar from './Sidebar';
import ProfilePage from './ProfilePage';
import AuthPage from './AuthPage';
import ContactProfilePage from './ContactProfilePage';
import SettingsPage from './SettingsPage';
import FriendRequestsPage from './FriendRequestsPage';
import GroupsPage from './GroupsPage';
import CallsPage from './CallsPage';
import {
  bytesToBase64,
  decryptBytes,
  decryptText,
  deriveVaultKey,
  encryptBytes,
  encryptText,
  getVaultKey,
  isVaultPayload,
  removeVaultKey,
  saveVaultKey,
} from './vault';

const DESKTOP_DEFAULT_API_URL = window.__TAURI_INTERNALS__ ? 'http://127.0.0.1:5000' : '';
const BACKEND_URL = (import.meta.env.VITE_API_URL || DESKTOP_DEFAULT_API_URL).replace(/\/+$/, '');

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


function CallOverlay({ call, onAccept, onEnd, onToggleMute, onToggleCamera, onSwitchCamera }) {
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const remoteAudio = useRef(null);
  useEffect(() => {
    if (localVideo.current && call?.localStream) localVideo.current.srcObject = call.localStream;
    if (remoteVideo.current && call?.remoteStream) remoteVideo.current.srcObject = call.remoteStream;
    if (remoteAudio.current && call?.remoteStream) remoteAudio.current.srcObject = call.remoteStream;
  }, [call]);
  if (!call) return null;
  const isRinging = call.status === 'ringing';
  return (
    <div className="call-overlay" role="dialog" aria-modal="true" aria-label={`${call.mode === 'video' ? 'Video' : 'Voice'} call with ${call.peer}`}>
      <div className={`call-card ${call.mode === 'video' ? 'video-call-card' : 'voice-call-card'}`}>
        <div className="call-heading">
          <strong>{isRinging ? `${call.peer} is calling` : `${call.mode === 'video' ? 'Video' : 'Voice'} call · ${call.peer}`}</strong>
          {isRinging && <p>Incoming {call.mode} call</p>}
        </div>
        <audio autoPlay hidden aria-hidden="true" ref={remoteAudio} />
        {call.mode === 'video' && (
          <div className="call-videos">
            <video autoPlay playsInline ref={remoteVideo} aria-label={`${call.peer}'s video`} />
            <video autoPlay muted playsInline ref={localVideo} aria-label="Your camera preview" />
          </div>
        )}
        <div className="call-controls">
          {isRinging ? (
            <>
              <button className="call-control call-answer" onClick={onAccept} type="button">Answer</button>
              <button className="call-control call-end" onClick={onEnd} type="button">Decline</button>
            </>
          ) : (
            <>
              <button className={`call-control ${call.muted ? 'is-off' : ''}`} onClick={onToggleMute} aria-pressed={Boolean(call.muted)} type="button">
                {call.muted ? 'Unmute' : 'Mute'}
              </button>
              {call.mode === 'video' && (
                <>
                  <button className={`call-control ${call.cameraEnabled === false ? 'is-off' : ''}`} onClick={onToggleCamera} aria-pressed={call.cameraEnabled !== false} type="button">
                    {call.cameraEnabled === false ? 'Turn camera on' : 'Turn camera off'}
                  </button>
                  <button className="call-control" onClick={onSwitchCamera} type="button">Flip camera</button>
                </>
              )}
              <button className="call-control call-end" onClick={onEnd} type="button">End call</button>
            </>
          )}
        </div>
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
  const [callsOpen, setCallsOpen] = useState(false);
  const [callHistory, setCallHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem('reishi-call-history') || '[]'); } catch { return []; }
  });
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandUsers, setCommandUsers] = useState([]);
  const [infoOpen, setInfoOpen] = useState(false);
  const [pinnedMessages, setPinnedMessages] = useState({});
  const [copyNotice, setCopyNotice] = useState('');
  const [call, setCall] = useState(null);
  const [vaultKey, setVaultKey] = useState(null);
  const [vaultRoom, setVaultRoom] = useState('');
  const copyNoticeTimeoutRef = useRef(null);
  const vaultKeyRef = useRef(null);
  const vaultRoomRef = useRef('');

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
    if (current && !current.historySaved) {
      const duration = current.connectedAt ? Math.max(0, Math.floor((Date.now() - current.connectedAt) / 1000)) : 0;
      const entry = { id: `${Date.now()}-${Math.random()}`, peer: current.peer, mode: current.mode === 'video' ? 'video' : 'audio', direction: current.direction || 'outgoing', status: current.connectedAt ? 'completed' : 'missed', duration, endedAt: new Date().toISOString() };
      setCallHistory((items) => {
        const next = [entry, ...items].slice(0, 100);
        localStorage.setItem('reishi-call-history', JSON.stringify(next));
        return next;
      });
      current.historySaved = true;
    }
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

  const startCall = useCallback(async (mode, conversation = activeConversation) => {
    if (!conversation || conversation.kind !== 'direct' || !socketRef.current?.connected) return;
    if (callRef.current) stopCall();
    try {
      const localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' });
      const peer = conversation.username || conversation.name;
      const nextCall = {
        room: conversation.room,
        peer,
        mode,
        status: 'calling',
        direction: 'outgoing',
        localStream,
        remoteStream: null,
        muted: false,
        cameraEnabled: true,
        cameraFacingMode: 'user',
      };
      callRef.current = nextCall;
      setCall(nextCall);
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peerConnectionRef.current = pc;
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      pc.ontrack = (event) => setCall((value) => value ? { ...value, remoteStream: event.streams[0] } : value);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') setCall((value) => value ? { ...value, status: 'connected', connectedAt: value.connectedAt || Date.now() } : value);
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
      current.muted = false;
      current.cameraEnabled = true;
      current.cameraFacingMode = 'user';
      setCall({ ...current });
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      peerConnectionRef.current = pc;
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      pc.ontrack = (event) => setCall((value) => value ? { ...value, remoteStream: event.streams[0] } : value);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') setCall((value) => value ? { ...value, status: 'connected', connectedAt: value.connectedAt || Date.now() } : value);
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

  const toggleCallMute = useCallback(() => {
    const current = callRef.current;
    const audioTracks = current?.localStream?.getAudioTracks() || [];
    if (!audioTracks.length) return;
    const muted = !current.muted;
    audioTracks.forEach((track) => { track.enabled = !muted; });
    const updatedCall = { ...current, muted };
    callRef.current = updatedCall;
    setCall(updatedCall);
  }, []);

  const toggleCallCamera = useCallback(() => {
    const current = callRef.current;
    const videoTracks = current?.localStream?.getVideoTracks() || [];
    if (current?.mode !== 'video' || !videoTracks.length) return;
    const cameraEnabled = current.cameraEnabled === false;
    videoTracks.forEach((track) => { track.enabled = cameraEnabled; });
    const updatedCall = { ...current, cameraEnabled };
    callRef.current = updatedCall;
    setCall(updatedCall);
  }, []);

  const switchCallCamera = useCallback(async () => {
    const current = callRef.current;
    const currentTrack = current?.localStream?.getVideoTracks()[0];
    if (current?.mode !== 'video' || !currentTrack) return;

    let nextStream;
    let nextTrack;
    try {
      const facingMode = current.cameraFacingMode === 'environment' ? 'user' : 'environment';
      nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode } },
        audio: false,
      });
      nextTrack = nextStream.getVideoTracks()[0];
      if (!nextTrack) throw new Error('No camera track was returned');
      if (callRef.current !== current) {
        nextStream.getTracks().forEach((track) => track.stop());
        return;
      }

      const videoSender = peerConnectionRef.current?.getSenders().find((sender) => sender.track?.kind === 'video');
      if (!videoSender) throw new Error('The call video track is unavailable');
      await videoSender.replaceTrack(nextTrack);
      if (callRef.current !== current) {
        nextStream.getTracks().forEach((track) => track.stop());
        return;
      }

      nextTrack.enabled = current.cameraEnabled !== false;
      current.localStream.removeTrack(currentTrack);
      current.localStream.addTrack(nextTrack);
      currentTrack.stop();
      nextStream.getTracks().filter((track) => track !== nextTrack).forEach((track) => track.stop());
      const updatedCall = { ...current, cameraFacingMode: facingMode };
      callRef.current = updatedCall;
      setCall(updatedCall);
    } catch (cameraError) {
      if (nextTrack && !current.localStream?.getTracks().includes(nextTrack)) nextTrack.stop();
      setError(cameraError.name === 'NotAllowedError'
        ? 'Allow camera access to switch cameras.'
        : 'Could not switch cameras on this device.');
    }
  }, []);

  const hydrateMessage = useCallback(async (message) => {
    const key = vaultRoomRef.current === message.room ? vaultKeyRef.current : null;
    const next = { ...message };
    if (next.encrypted) {
      if (key && next.text) {
        try {
          next.text = await decryptText(key, next.text);
        } catch {
          next.text = '';
          next.locked = true;
        }
      } else if (next.text) {
        next.text = '';
        next.locked = true;
      }
    }
    if (next.reply_to_id != null && next.reply_encrypted) {
      if (key && next.reply_text) {
        try {
          next.reply_text = await decryptText(key, next.reply_text);
        } catch {
          next.reply_text = '';
          next.reply_locked = true;
        }
      } else if (next.reply_text) {
        next.reply_text = '';
        next.reply_locked = true;
      }
    }
    if (!next.attachments?.length) return next;
    const attachments = await Promise.all(next.attachments.map(async (attachment) => {
      if (next.encrypted && !key) return { ...attachment, preview_url: '', locked: true };
      const cachedUrl = attachmentUrlCacheRef.current.get(attachment.attachment_id);
      if (cachedUrl) return { ...attachment, preview_url: cachedUrl };
      try {
        const response = await fetch(`${BACKEND_URL}${attachment.url}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return { ...attachment, preview_url: '' };
        let blob = await response.blob();
        if (next.encrypted) {
          const plain = await decryptBytes(key, new Uint8Array(await blob.arrayBuffer()));
          blob = new Blob([plain], { type: attachment.mime_type });
        }
        const objectUrl = URL.createObjectURL(blob);
        attachmentUrlCacheRef.current.set(attachment.attachment_id, objectUrl);
        attachmentObjectUrlsRef.current.add(objectUrl);
        return { ...attachment, preview_url: objectUrl };
      } catch {
        return { ...attachment, preview_url: '', locked: Boolean(next.encrypted) };
      }
    }));
    return { ...next, attachments };
  }, [token]);

  const hydrateMessages = useCallback(
    (items) => Promise.all(items.map(hydrateMessage)),
    [hydrateMessage],
  );

  const decryptRoomPinned = useCallback(async (room, pinned) => {
    if (!pinned) return null;
    const next = { ...pinned };
    if (next.encrypted) {
      const key = vaultRoomRef.current === room ? vaultKeyRef.current : null;
      if (key && next.text) {
        try {
          next.text = await decryptText(key, next.text);
        } catch {
          next.text = '';
          next.locked = true;
        }
      } else {
        next.text = '';
        next.locked = true;
      }
    }
    return next;
  }, []);

  useEffect(() => {
    localStorage.setItem('reishi-theme', theme);
  }, [theme]);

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

  const decorateConversations = useCallback(async (items) => Promise.all(items.map(async (item) => {
    if (!item.last_encrypted) return item;
    let key = null;
    try {
      key = await getVaultKey(item.room);
    } catch {
      key = null;
    }
    if (!key || !item.last_message) return { ...item, last_message: '', preview_locked: true };
    try {
      return { ...item, last_message: await decryptText(key, item.last_message), preview_locked: false };
    } catch {
      return { ...item, last_message: '', preview_locked: true };
    }
  })), []);

  const refreshConversations = useCallback(async () => {
    if (!token) return [];
    const rawItems = await apiRequest('/api/conversations', token);
    const items = await decorateConversations(rawItems);
    setConversations(items);
    setActiveRoom((current) => items.some((item) => item.room === current)
      ? current
      : items[0]?.room || '');
    return items;
  }, [decorateConversations, token]);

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
    vaultKeyRef.current = null;
    vaultRoomRef.current = '';
    setVaultKey(null);
    setVaultRoom('');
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

  const reloadRoomMessages = useCallback(async (room = roomRef.current) => {
    if (!room || !token) return;
    try {
      const rawItems = await apiRequest(`/api/messages/${encodeURIComponent(room)}`, token);
      const items = await hydrateMessages(rawItems);
      if (roomRef.current === room) setMessages(items);
    } catch (reloadError) {
      if (reloadError.status === 401 || reloadError.status === 422) logout();
      else setError(reloadError.message);
    }
  }, [hydrateMessages, logout, token]);

  const handleEnableVault = useCallback(async (passphrase) => {
    const room = roomRef.current;
    if (!room) return false;
    const phrase = typeof passphrase === 'string' ? passphrase : '';
    if (phrase.trim().length < 8) {
      setError('Use a vault passphrase of at least 8 characters.');
      return false;
    }
    try {
      const key = await deriveVaultKey(room, phrase);
      if (roomRef.current !== room) return false;
      let rawMessages = [];
      try {
        rawMessages = await apiRequest(`/api/messages/${encodeURIComponent(room)}`, token);
      } catch (loadError) {
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
        return false;
      }
      const encryptedMessages = rawMessages.filter((item) => item.encrypted);
      const textSample = encryptedMessages.find((item) => isVaultPayload(item.text));
      const attachmentSample = encryptedMessages
        .flatMap((item) => item.attachments || [])
        .find((attachment) => attachment && attachment.url);
      if (textSample || attachmentSample) {
        try {
          if (textSample) {
            await decryptText(key, textSample.text);
          } else {
            const response = await fetch(`${BACKEND_URL}${attachmentSample.url}`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) throw new Error('Could not read the encrypted attachment');
            await decryptBytes(key, new Uint8Array(await response.arrayBuffer()));
          }
        } catch {
          setError('That passphrase cannot unlock this conversation.');
          return false;
        }
      }
      if (roomRef.current !== room) return false;
      await saveVaultKey(room, key);
      vaultKeyRef.current = key;
      vaultRoomRef.current = room;
      setVaultKey(key);
      setVaultRoom(room);
      setError('');
      await reloadRoomMessages(room);
      try {
        const pinned = await apiRequest(`/api/pinned/${encodeURIComponent(room)}`, token);
        const pinnedView = await decryptRoomPinned(room, pinned);
        if (pinnedView) setPinnedMessages((items) => ({ ...items, [room]: pinnedView }));
      } catch {
        // No pinned message, or it could not be read.
      }
      refreshConversations().catch(() => {});
      return true;
    } catch {
      setError('The Private Vault could not be unlocked in this browser.');
      return false;
    }
  }, [decryptRoomPinned, logout, refreshConversations, reloadRoomMessages, token]);

  const handleLockVault = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    vaultKeyRef.current = null;
    vaultRoomRef.current = '';
    setVaultKey(null);
    setVaultRoom(room);
    try {
      await removeVaultKey(room);
    } catch {
      // The key may not be stored in this browser.
    }
    setPinnedMessages((items) => {
      const pinned = items[room];
      if (!pinned) return items;
      return { ...items, [room]: { ...pinned, text: pinned.encrypted ? '' : pinned.text, locked: Boolean(pinned.encrypted) } };
    });
    await reloadRoomMessages(room);
    refreshConversations().catch(() => {});
  }, [refreshConversations, reloadRoomMessages]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    const loadProfile = async () => {
      try {
        const data = await apiRequest('/api/profile', token);
        if (!active) return;
        setProfile(data);
      } catch (loadError) {
        if (!active) return;
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
      } finally {
        if (active) setProfileLoading(false);
      }
    };
    loadProfile();
    return () => { active = false; };
  }, [logout, token]);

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
      .then((rawItems) => decorateConversations(rawItems))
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
  }, [decorateConversations, logout, token]);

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
        const incoming = { room, peer: from, mode: signal.mode === 'video' ? 'video' : 'audio', status: 'ringing', direction: 'incoming', offer: signal.description, localStream: null, remoteStream: null };
        callRef.current = incoming;
        setCall(incoming);
      } else if (callRef.current?.room === room && callRef.current.peer === from) {
        if (signal.type === 'answer' && peerConnectionRef.current) {
          await peerConnectionRef.current.setRemoteDescription(signal.description).catch(() => {});
          for (const candidate of pendingCallCandidatesRef.current) await peerConnectionRef.current.addIceCandidate(candidate).catch(() => {});
          pendingCallCandidatesRef.current = [];
          setCall((value) => value ? { ...value, status: 'connected', connectedAt: value.connectedAt || Date.now() } : value);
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
      decryptRoomPinned(room, pinnedMessage).then((view) => {
        setPinnedMessages((items) => ({ ...items, [room]: view }));
      });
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
  }, [currentUser, decryptRoomPinned, hydrateMessage, refreshConversations, refreshFriendRequestHistory, refreshFriendRequests, stopCall, token]);

  useEffect(() => {
    roomRef.current = activeRoom;
    loadedLastMessageRef.current = null;
    vaultKeyRef.current = null;
    vaultRoomRef.current = '';
    if (!token || !activeRoom) return undefined;

    let active = true;
    const controller = new AbortController();
    const previousRoom = joinedRoomRef.current;
    const socket = socketRef.current;
    if (previousRoom && previousRoom !== activeRoom && socket?.connected) {
      socket.emit('leave', { room: previousRoom });
      joinedRoomRef.current = '';
    }

    const loadRoom = async () => {
      let key = null;
      try {
        key = await getVaultKey(activeRoom);
      } catch {
        key = null;
      }
      if (!active) return;
      vaultKeyRef.current = key;
      vaultRoomRef.current = key ? activeRoom : '';
      setVaultRoom(activeRoom);
      setVaultKey(key);

      try {
        const pinned = await apiRequest(`/api/pinned/${encodeURIComponent(activeRoom)}`, token, { signal: controller.signal });
        const pinnedView = await decryptRoomPinned(activeRoom, pinned);
        if (active) setPinnedMessages((items) => ({ ...items, [activeRoom]: pinnedView }));
      } catch (pinError) {
        if (active && pinError.name !== 'AbortError' && pinError.status !== 404) setError(pinError.message);
      }

      try {
        const rawItems = await apiRequest(`/api/messages/${encodeURIComponent(activeRoom)}`, token, { signal: controller.signal });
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
      } catch (loadError) {
        if (!active || loadError.name === 'AbortError') return;
        if (loadError.status === 401 || loadError.status === 422) logout();
        else setError(loadError.message);
      }
    };
    loadRoom();

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeRoom, decryptRoomPinned, hydrateMessages, logout, token]);

  const handleSelectConversation = (conversation) => {
    setProfileOpen(false);
    setRequestsOpen(false);
    setGroupsOpen(false);
    setCallsOpen(false);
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
    const room = activeRoom;
    const vaultEnabled = Boolean(vaultKeyRef.current && vaultRoomRef.current === room);
    let outgoingText = text;
    let attachments;
    try {
      if (vaultEnabled) {
        const key = vaultKeyRef.current;
        const totalBytes = files.reduce((total, file) => total + file.size, 0);
        if (files.some((file) => file.size > 4 * 1024 * 1024 - 128) || totalBytes > 8 * 1024 * 1024 - 128 * files.length) {
          throw new Error('Encrypted attachments are limited to 4 MB each and 8 MB total.');
        }
        attachments = await Promise.all(files.map(async (file) => ({
          filename: file.name,
          mime_type: file.type,
          data: bytesToBase64(await encryptBytes(key, await file.arrayBuffer())),
        })));
        outgoingText = text.trim() ? await encryptText(key, text) : '';
      } else {
        attachments = await Promise.all(files.map(encodeAttachment));
      }
    } catch (sendError) {
      setError(sendError.message);
      return false;
    }
    stopTyping(activeRoom);
    return new Promise((resolve) => {
      const currentSocket = socketRef.current;
      if (!currentSocket?.connected) {
        setError('Reconnecting. Your message has not been sent.');
        resolve(false);
        return;
      }
      currentSocket.emit('send_message', { room, text: outgoingText, reply_to_id: replyToId, attachments, vault: vaultEnabled }, (result) => {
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
    setCallsOpen(false);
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
    setCallsOpen(false);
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
        const rawConversations = await apiRequest('/api/conversations', result.token);
        setConversations(await decorateConversations(rawConversations));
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
    setCallsOpen(false);
    setContactProfileUsername('');
    setMobileView('sidebar');
  };

  const handleOpenCalls = () => {
    setSettingsOpen(false);
    setProfileOpen(false);
    setRequestsOpen(false);
    setGroupsOpen(false);
    setContactProfileUsername('');
    setCallsOpen(true);
    setInfoOpen(false);
    setMobileView('chat');
  };

  const handleStartCallForFriend = (friend, mode) => {
    setCallsOpen(false);
    handleSelectConversation(friend);
    startCall(mode, friend);
  };

  const handleOpenGroups = () => {
    setSettingsOpen(false);
    setProfileOpen(false);
    setRequestsOpen(false);
    setCallsOpen(false);
    setContactProfileUsername('');
    setGroupsOpen(true);
    setInfoOpen(false);
    setMobileView('chat');
  };

  const handleOpenFriendRequests = () => {
    setSettingsOpen(false);
    setProfileOpen(false);
    setGroupsOpen(false);
    setCallsOpen(false);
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
    setCallsOpen(false);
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
      <div className={`messenger-layout${infoOpen && !profileOpen && !requestsOpen && !groupsOpen && !contactProfileUsername ? ' with-info' : ''}${sidebarHidden ? ' sidebar-collapsed' : ''}${mobileMenuOpen ? ' mobile-menu-open' : ''}`}>
        {mobileMenuOpen && <button aria-label="Close navigation menu" className="mobile-menu-backdrop" onClick={() => setMobileMenuOpen(false)} type="button" />}
        <NavigationRail
          currentUser={currentUser}
          onOpenChats={handleOpenChats}
          onOpenSettings={handleOpenSettings}
          onOpenCommands={() => { setCommandQuery(''); setCommandOpen(true); }}
          onToggleSidebar={() => setSidebarHidden((hidden) => !hidden)}
          onOpenFriendRequests={handleOpenFriendRequests}
          onOpenGroups={handleOpenGroups}
          onOpenCalls={handleOpenCalls}
          onOpenProfile={handleOpenProfile}
          profileActive={profileOpen}
          settingsActive={settingsOpen}
          requestsActive={requestsOpen}
          groupsActive={groupsOpen}
          callsActive={callsOpen}
          sidebarHidden={sidebarHidden}
          mobileOpen={mobileMenuOpen}
          onCloseMobileMenu={() => setMobileMenuOpen(false)}
        />



        <Sidebar
          activeRoom={activeRoom}
          conversations={conversations}
          currentUser={currentUser}
          mobileHidden={mobileView === 'chat'}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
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
        ) : callsOpen ? (
          <CallsPage friends={conversations.filter((item) => item.kind === 'direct')} history={callHistory} onBack={handleOpenChats} onStartCall={handleStartCallForFriend} />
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
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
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
            vaultEnabled={Boolean(vaultKey && vaultRoom === activeRoom)}
            onEnableVault={handleEnableVault}
            onLockVault={handleLockVault}
          />
        )}
        {infoOpen && !profileOpen && !requestsOpen && !groupsOpen && !callsOpen && !contactProfileUsername && (
          <ConversationDrawer
            conversation={activeConversation}
            messages={messages}
            onClose={() => setInfoOpen(false)}
            onlineUsers={onlineUsers}
          />
        )}
      </div>
      <CallOverlay
        call={call}
        onAccept={acceptCall}
        onEnd={() => stopCall()}
        onToggleMute={toggleCallMute}
        onToggleCamera={toggleCallCamera}
        onSwitchCamera={switchCallCamera}
      />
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
