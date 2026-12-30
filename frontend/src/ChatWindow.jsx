import { useEffect, useRef, useState } from 'react';
import MessageBubble from './MessageBubble';

const EMOJI_SET = ['😀', '😂', '🥹', '😍', '👍', '❤️', '🙏', '🎉', '✨', '🔥'];
const WAVEFORM_LEVELS = [5, 9, 14, 8, 18, 12, 7, 16, 10, 19, 8, 13, 6, 16, 10, 5, 14, 8, 18, 11, 6, 15, 9, 17, 7, 12, 5, 16, 10, 6, 14, 8];
const ALLOWED_ATTACHMENT_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg',
  'application/pdf',
]);

function getMessageDate(value) {
  const parsed = value ? new Date(value) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function dateLabel(date) {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const key = (value) => `${value.getFullYear()}-${value.getMonth()}-${value.getDate()}`;
  if (key(date) === key(today)) return 'Today';
  if (key(date) === key(yesterday)) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}

export default function ChatWindow({
  conversation,
  messages,
  currentUser,
  connectionState,
  onlineUsers,
  typingUsers,
  replyTarget,
  pinnedMessage,
  onSendMessage,
  onTyping,
  onReply,
  onCancelReply,
  onDelete,
  onReact,
  onCopy,
  onPinMessage,
  onMarkRead,
  onBack,
  onOpenMobileMenu,
  onToggleInfo,
  onViewProfile,
  onStartCall,
  vaultEnabled,
  onEnableVault,
  onLockVault,
}) {
  const [draft, setDraft] = useState('');
  const [vaultPanelOpen, setVaultPanelOpen] = useState(false);
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [vaultError, setVaultError] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [pinCollapsed, setPinCollapsed] = useState(false);
  const [draftAttachments, setDraftAttachments] = useState([]);
  const [composerError, setComposerError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const listRef = useRef(null);
  const composerRef = useRef(null);
  const fileInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordingStreamRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const previewUrlsRef = useRef(new Set());
  const nearBottomRef = useRef(true);
  const room = conversation?.room;
  const lastMessageId = messages.at(-1)?.message_id;

  const scrollToBottom = (behavior = 'smooth') => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTo({ top: list.scrollHeight, behavior });
    nearBottomRef.current = true;
    setShowScrollButton(false);
  };

  useEffect(() => {
    nearBottomRef.current = true;
    requestAnimationFrame(() => scrollToBottom('auto'));
  }, [room]);

  useEffect(() => {
    if (nearBottomRef.current) scrollToBottom();
  }, [messages]);

  useEffect(() => () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    for (const previewUrl of previewUrlsRef.current) URL.revokeObjectURL(previewUrl);
    previewUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    if (nearBottomRef.current && lastMessageId != null) onMarkRead(lastMessageId);
  }, [lastMessageId, onMarkRead]);

  const handleScroll = () => {
    const list = listRef.current;
    if (!list) return;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 72;
    nearBottomRef.current = nearBottom;
    setShowScrollButton(!nearBottom);
    if (nearBottom && lastMessageId != null) onMarkRead(lastMessageId);
  };

  const addDraftFiles = (files, voice = false) => {
    const selected = Array.from(files);
    const availableSlots = 5 - draftAttachments.length;
    const accepted = [];
    let validationError = '';
    let remainingBytes = 8 * 1024 * 1024 - draftAttachments.reduce((total, item) => total + item.file.size, 0);
    for (const file of selected) {
      if (!ALLOWED_ATTACHMENT_TYPES.has(file.type)) {
        validationError = `${file.name}: this file type is not supported.`;
      } else if (file.size > 4 * 1024 * 1024 || file.size > remainingBytes) {
        validationError = 'Attachments are limited to 4 MB each and 8 MB total.';
      } else if (accepted.length >= availableSlots) {
        validationError = 'Attach up to five files per message.';
      } else {
        const previewUrl = URL.createObjectURL(file);
        previewUrlsRef.current.add(previewUrl);
        accepted.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          previewUrl,
          voice,
        });
        remainingBytes -= file.size;
      }
    }
    if (accepted.length) {
      setDraftAttachments((items) => [...items, ...accepted]);
    }
    setComposerError(validationError);
  };

  const removeDraftFile = (id) => {
    setDraftAttachments((items) => {
      const removed = items.find((item) => item.id === id);
      if (removed) {
        URL.revokeObjectURL(removed.previewUrl);
        previewUrlsRef.current.delete(removed.previewUrl);
      }
      return items.filter((item) => item.id !== id);
    });
  };

  const stopRecording = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    setIsRecording(false);
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setComposerError('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, preferredType ? { mimeType: preferredType } : undefined);
      recordingStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordingChunksRef.current = [];
      setRecordingSeconds(0);
      setComposerError('');
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordingChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const file = new File(recordingChunksRef.current, `voice-note-${Date.now()}.${extension}`, { type: mimeType.split(';')[0] });
        if (file.size) addDraftFiles([file], true);
        recordingChunksRef.current = [];
      };
      recorder.start(250);
      setIsRecording(true);
      let elapsed = 0;
      recordingTimerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordingSeconds(elapsed);
        if (elapsed >= 60) stopRecording();
      }, 1000);
    } catch {
      setComposerError('Microphone access was not available. Check your browser permissions.');
    }
  };

  const handleFileSelection = (event) => {
    addDraftFiles(event.target.files || []);
    event.target.value = '';
  };

  const handleDraftChange = (event) => {
    setDraft(event.target.value);
    onTyping(Boolean(event.target.value.trim()));
    event.target.style.height = 'auto';
    event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
  };

  const submit = async (event) => {
    event.preventDefault();
    if ((!draft.trim() && !draftAttachments.length) || connectionState !== 'connected' || isSending) return;
    setIsSending(true);
    setComposerError('');
    try {
      const sent = await onSendMessage(
        draft,
        replyTarget?.message_id ?? null,
        draftAttachments.map((item) => item.file),
      );
      if (sent === false) return;
      for (const attachment of draftAttachments) {
        URL.revokeObjectURL(attachment.previewUrl);
        previewUrlsRef.current.delete(attachment.previewUrl);
      }
      setDraftAttachments([]);
      setDraft('');
      setEmojiOpen(false);
      if (composerRef.current) composerRef.current.style.height = 'auto';
    } catch (sendError) {
      setComposerError(sendError.message || 'The message could not be sent.');
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && replyTarget) {
      event.preventDefault();
      onCancelReply();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const addEmoji = (emoji) => {
    setDraft((value) => `${value}${emoji}`);
    composerRef.current?.focus();
  };

  const submitVault = async (event) => {
    event.preventDefault();
    if (vaultBusy) return;
    if (vaultPassphrase.trim().length < 8) {
      setVaultError('Use at least 8 characters.');
      return;
    }
    setVaultBusy(true);
    setVaultError('');
    try {
      const enabled = await onEnableVault(vaultPassphrase);
      if (enabled) setVaultPassphrase('');
      else if (messages.some((message) => message.encrypted)) setVaultError('Wrong passphrase. Check it and try again.');
      else setVaultError('The vault could not be turned on.');
    } catch {
      setVaultError('The vault could not be unlocked in this browser.');
    } finally {
      setVaultBusy(false);
    }
  };

  const lockVault = async () => {
    if (vaultBusy) return;
    setVaultBusy(true);
    try {
      await onLockVault();
      setVaultPassphrase('');
      setVaultError('');
    } finally {
      setVaultBusy(false);
    }
  };

  if (!conversation) {
    return <main className="chat-empty-pane"><span>Choose a conversation to begin.</span></main>;
  }

  const participantTyping = typingUsers.length > 0;
  const statusText = participantTyping
    ? `${typingUsers.slice(0, 2).join(', ')} ${typingUsers.length === 1 ? 'is' : 'are'} typing…`
    : conversation.kind === 'direct'
      ? conversation.online
        ? 'online'
        : conversation.last_seen
          ? `last seen ${new Date(conversation.last_seen).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}`
          : 'offline'
      : `${onlineUsers.length} online`;

  const hasPlaintextHistory = messages.some((message) => !message.encrypted);
  const hasEncryptedHistory = messages.some((message) => message.encrypted);
  const vaultAvailableToStart = !hasPlaintextHistory;

  const renderedMessages = messages.map((message, index) => {
    const date = getMessageDate(message.timestamp);
    const previousMessage = messages[index - 1];
    const showDivider = !previousMessage
      || getMessageDate(previousMessage.timestamp).toDateString() !== date.toDateString();
    const groupStart = !previousMessage
      || previousMessage.sender !== message.sender
      || getMessageDate(previousMessage.timestamp).toDateString() !== date.toDateString();
    return (
      <li className="message-list-entry" key={message.message_id}>
        {showDivider && <div className="date-divider"><span>{dateLabel(date)}</span></div>}
        <MessageBubble
          groupStart={groupStart}
          isOwn={message.sender === currentUser}
          message={message}
          onCopy={onCopy}
          onDelete={onDelete}
          onJumpToReply={(messageId) => document.getElementById(`message-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          onReact={onReact}
          onReply={onReply}
          onPin={onPinMessage}
          pinned={pinnedMessage?.message_id === message.message_id}
          markPlainText={Boolean(vaultEnabled) || hasEncryptedHistory}
        />
      </li>
    );
  });

  return (
    <main className="chat-window">
      <header className="chat-header">
        <button aria-label="Back to conversations" className="mobile-back" onClick={onBack} type="button">‹</button>
        <button aria-label="Open navigation menu" className="mobile-menu-button chat-menu-button" onClick={onOpenMobileMenu} type="button">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        {conversation.kind === 'direct' ? (
          <button
            aria-label={`View profile for ${conversation.name}`}
            className="header-avatar header-avatar-button"
            onClick={() => onViewProfile(conversation.username || conversation.name)}
            title={`View profile for ${conversation.name}`}
            type="button"
          >
            {(conversation.name || '?').slice(0, 1).toUpperCase()}
            <i className={conversation.online ? 'online' : ''} />
          </button>
        ) : (
          <button
            aria-label="Conversation details"
            className="header-avatar header-avatar-button group-avatar"
            onClick={onToggleInfo}
            title="Conversation details"
            type="button"
          >
            ◎
          </button>
        )}
        <div className="chat-header-copy">
          <h1>{conversation.name || conversation.room}</h1>
          <p className={participantTyping ? 'typing-copy' : ''}>
            {participantTyping && <span className="typing-pips" aria-hidden="true"><i /><i /><i /></span>}
            {statusText}
          </p>
        </div>
        <div className={`connection-state ${connectionState}`}>
          <span />{connectionState === 'connected' ? 'Connected' : connectionState === 'connecting' ? 'Connecting' : 'Offline'}
        </div>
        <button
          aria-expanded={vaultPanelOpen}
          aria-pressed={Boolean(vaultEnabled)}
          aria-label={vaultEnabled ? 'Private Vault is on' : 'Open Private Vault'}
          className={`vault-toggle${vaultEnabled ? ' active' : ''}`}
          onClick={() => setVaultPanelOpen((open) => !open)}
          title="Private Vault"
          type="button"
        >
          {vaultEnabled ? '🔒 Vault on' : '🔓 Vault'}
        </button>
        {conversation.kind === 'direct' && (
          <div className="call-actions" aria-label={`Call ${conversation.name}`}>
            <button aria-label={`Start voice call with ${conversation.name}`} onClick={() => onStartCall('audio')} title="Voice call" type="button">☎</button>
            <button aria-label={`Start video call with ${conversation.name}`} onClick={() => onStartCall('video')} title="Video call" type="button">▣</button>
          </div>
        )}
              </header>

      {vaultPanelOpen && (
        <section className="vault-panel" aria-label="Private Vault">
          {vaultEnabled ? (
            <>
              <div className="vault-panel-copy">
                <strong>Private Vault is on</strong>
                <p>Every message you send in this chat is encrypted in this browser. The server stores only ciphertext, and each encrypted message shows a 🔒 Encrypted badge. The key is saved in this browser, for this conversation only.</p>
              </div>
              <button className="vault-action" disabled={vaultBusy} onClick={lockVault} type="button">
                {vaultBusy ? 'Locking…' : 'Lock vault'}
              </button>
            </>
          ) : hasEncryptedHistory ? (
            <form className="vault-panel-form" onSubmit={submitVault}>
              <div className="vault-panel-copy">
                <strong>Unlock the Private Vault</strong>
                <p>This conversation uses the Private Vault. Enter the passphrase to read its messages. The key is saved in this browser, for this conversation only.</p>
              </div>
              <input
                aria-label="Vault passphrase"
                autoComplete="off"
                className="vault-passphrase"
                onChange={(event) => { setVaultPassphrase(event.target.value); setVaultError(''); }}
                placeholder="Vault passphrase (8+ characters)"
                type="password"
                value={vaultPassphrase}
              />
              <button className="vault-action" disabled={vaultBusy || vaultPassphrase.trim().length < 8} type="submit">
                {vaultBusy ? 'Opening…' : 'Unlock vault'}
              </button>
              {vaultError && <p className="vault-error" role="alert">{vaultError}</p>}
            </form>
          ) : vaultAvailableToStart ? (
            <form className="vault-panel-form" onSubmit={submitVault}>
              <div className="vault-panel-copy">
                <strong>Turn on the Private Vault</strong>
                <p>Set a passphrase for this conversation and share it with the other person yourself. Reishi cannot read it or recover it. Every message in this chat will be encrypted.</p>
              </div>
              <input
                aria-label="Vault passphrase"
                autoComplete="off"
                className="vault-passphrase"
                onChange={(event) => { setVaultPassphrase(event.target.value); setVaultError(''); }}
                placeholder="Vault passphrase (8+ characters)"
                type="password"
                value={vaultPassphrase}
              />
              <button className="vault-action" disabled={vaultBusy || vaultPassphrase.trim().length < 8} type="submit">
                {vaultBusy ? 'Opening…' : 'Turn on vault'}
              </button>
              {vaultError && <p className="vault-error" role="alert">{vaultError}</p>}
            </form>
          ) : (
            <div className="vault-panel-copy">
              <strong>Private Vault is not available in this chat</strong>
              <p>This conversation already has messages that are not encrypted. Turning on the vault now would not protect them, so it is blocked here. The Private Vault can only start in a chat with no earlier messages, such as a new group.</p>
            </div>
          )}
        </section>
      )}

      {pinnedMessage && (
        <div className={`pinned-banner${pinCollapsed ? ' collapsed' : ''}`}>
          <span className="pin-symbol" aria-hidden="true">⌖</span>
          {!pinCollapsed && (
            <button
              className="pinned-content"
              onClick={() => document.getElementById(`message-${pinnedMessage.message_id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
              type="button"
            >
              <strong>Pinned message · {pinnedMessage.sender}</strong>
              <span>{pinnedMessage.locked ? '🔒 Encrypted message' : pinnedMessage.text}</span>
            </button>
          )}
          <button aria-label={pinCollapsed ? 'Expand pinned message' : 'Collapse pinned message'} className="pin-collapse" onClick={() => setPinCollapsed((collapsed) => !collapsed)} type="button">
            {pinCollapsed ? '›' : '⌄'}
          </button>
        </div>
      )}

      <section className="chat-body">
        <ol aria-label={`Messages in ${conversation.name || conversation.room}`} aria-live="polite" className="message-list" onScroll={handleScroll} ref={listRef}>
          {messages.length === 0 && (
            <li className="empty-messages">
              <span className="empty-mark">✳</span>
              <strong>{conversation.kind === 'direct' ? `Say hello to ${conversation.name}` : `Welcome to ${conversation.name}`}</strong>
              <span>The conversation starts with one message.</span>
            </li>
          )}
          {renderedMessages}
          {participantTyping && (
            <li className="typing-row" aria-live="polite">
              <span className="typing-bubble"><i /><i /><i /></span>
              <span>{statusText}</span>
            </li>
          )}
          <li aria-hidden="true" className="scroll-anchor" />
        </ol>
        {showScrollButton && (
          <button className="scroll-bottom" onClick={() => scrollToBottom()} type="button">
            ↓ <span>Latest messages</span>
          </button>
        )}
      </section>

      <footer className="composer-area">
        
        {replyTarget && (
          <div className="reply-banner">
            <span className="reply-rule" />
            <span className="reply-copy"><strong>Replying to {replyTarget.sender}</strong><small>{replyTarget.text}</small></span>
            <button aria-label="Cancel reply" onClick={onCancelReply} type="button">×</button>
          </div>
        )}
        {emojiOpen && (
          <div className="emoji-tray" aria-label="Choose an emoji">
            {EMOJI_SET.map((emoji) => (
              <button key={emoji} onClick={() => addEmoji(emoji)} type="button">{emoji}</button>
            ))}
          </div>
        )}
        {isRecording && (
          <div className="recording-strip" role="status">
            <span className="recording-indicator" />
            <span className="recording-label">Recording · {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:{String(recordingSeconds % 60).padStart(2, '0')}</span>
            <div className="voice-waveform live" aria-hidden="true">
              {WAVEFORM_LEVELS.map((level, index) => <i key={index} style={{ height: `${level}px`, animationDelay: `${(index % 7) * 55}ms` }} />)}
            </div>
            <button className="recording-stop" onClick={stopRecording} type="button">Stop</button>
          </div>
        )}
        {draftAttachments.length > 0 && (
          <div className="draft-attachments" aria-label="Attachments ready to send">
            {draftAttachments.map((attachment) => (
              <div className={`draft-attachment${attachment.voice ? ' voice-draft' : ''}`} key={attachment.id}>
                {attachment.file.type.startsWith('image/')
                  ? <img alt="" src={attachment.previewUrl} />
                  : attachment.voice
                    ? <span className="attachment-kind voice-kind" aria-hidden="true">♫</span>
                    : <span className="attachment-kind" aria-hidden="true">↗</span>}
                <span className="draft-attachment-name">
                  <strong>{attachment.voice ? 'Voice note' : attachment.file.name}</strong>
                  <small>{(attachment.file.size / 1024).toFixed(0)} KB</small>
                </span>
                {attachment.voice && (
                  <span className="voice-mini-wave" aria-hidden="true">
                    {WAVEFORM_LEVELS.slice(0, 12).map((level, index) => <i key={index} style={{ height: `${Math.max(4, level / 2)}px` }} />)}
                  </span>
                )}
                {attachment.voice && <audio aria-label="Preview voice note" controls src={attachment.previewUrl} />}
                <button aria-label={`Remove ${attachment.file.name}`} onClick={() => removeDraftFile(attachment.id)} type="button">×</button>
              </div>
            ))}
          </div>
        )}
        {composerError && <p className="composer-error" role="alert">{composerError}</p>}
        <form className="composer" onSubmit={submit}>
          <input
            accept="image/jpeg,image/png,image/gif,image/webp,audio/webm,audio/ogg,audio/mp4,audio/wav,audio/mpeg,application/pdf"
            aria-hidden="true"
            className="file-picker-input"
            multiple
            onChange={handleFileSelection}
            ref={fileInputRef}
            tabIndex={-1}
            type="file"
          />
          <button aria-label="Attach files" className="composer-tool attachment-toggle" onClick={() => fileInputRef.current?.click()} title="Attach files" type="button">＋</button>
          <button aria-label="Open emoji picker" aria-expanded={emojiOpen} className="composer-tool emoji-toggle" onClick={() => setEmojiOpen((open) => !open)} type="button">☺</button>
          <textarea
            aria-label={`Message ${conversation.name || conversation.room}`}
            maxLength={4000}
            onChange={handleDraftChange}
            onKeyDown={handleKeyDown}
            placeholder={vaultEnabled ? 'Write an encrypted message' : 'Write a message'}
            ref={composerRef}
            rows={1}
            value={draft}
          />
          <button
            aria-label={isRecording ? 'Stop voice note recording' : 'Record voice note'}
            className={`composer-tool voice-toggle${isRecording ? ' recording' : ''}`}
            onClick={isRecording ? stopRecording : startRecording}
            title={isRecording ? 'Stop recording' : 'Record voice note'}
            type="button"
          >
            {isRecording ? '■' : '🎙'}
          </button>
          <button aria-label="Send message" className="send-button" disabled={(!draft.trim() && !draftAttachments.length) || connectionState !== 'connected' || isSending || isRecording} type="submit">
            {isSending ? 'Sending' : 'Send'} <span aria-hidden="true">↗</span>
          </button>
        </form>
        
      </footer>
    </main>
  );
}
