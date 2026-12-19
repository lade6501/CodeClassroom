import { useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { oneDark } from '@codemirror/theme-one-dark';
import { cpp } from '@codemirror/lang-cpp';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { yCollab } from 'y-codemirror.next';

const lightEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#ffffff',
      color: '#0f172a',
    },
    '.cm-content': {
      caretColor: '#0284c7',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#0284c7',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: '#bae6fd',
    },
    '.cm-gutters': {
      backgroundColor: '#f8fafc',
      color: '#64748b',
      borderRight: '1px solid #e2e8f0',
    },
    '.cm-activeLine': {
      backgroundColor: '#f1f5f9',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#e2e8f0',
      color: '#0f172a',
    },
  },
  { dark: false }
);

function getLanguageExtension(language) {
  switch (language) {
    case 'c':
    case 'cpp':
      return cpp();
    case 'python':
      return python();
    case 'js':
    case 'web':
    default:
      return javascript({ jsx: true });
  }
}

export default function CollaborativeEditor({
  sessionId,
  ownerId,
  token,
  userName,
  userColor = '#0284c7',
  language = 'c',
  theme = 'light',
  readOnly = false,
  replaceRequest = null,
  onTextChange,
  onAccessDenied,
}) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const ydocRef = useRef(null);
  const themeCompartmentRef = useRef(new Compartment());
  const onTextChangeRef = useRef(onTextChange);
  const onAccessDeniedRef = useRef(onAccessDenied);
  const [connStatus, setConnStatus] = useState('connecting');
  const [collaborators, setCollaborators] = useState([]);

  onTextChangeRef.current = onTextChange;
  onAccessDeniedRef.current = onAccessDenied;

  useEffect(() => {
    if (!hostRef.current || !sessionId || !ownerId || !token) return;

    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws/doc`;

    const provider = new HocuspocusProvider({
      url: wsUrl,
      name: `${sessionId}:${ownerId}`,
      document: ydoc,
      token,
      onStatus: ({ status }) => {
        setConnStatus(status);
      },
      onAuthenticationFailed: ({ reason }) => {
        setConnStatus('denied');
        onAccessDeniedRef.current?.(reason || 'Access denied');
      },
      onClose: ({ event }) => {
        if (event?.code === 4003) {
          setConnStatus('denied');
          onAccessDeniedRef.current?.(event.reason || 'Peer view disabled by teacher');
        }
      },
    });

    provider.setAwarenessField('user', {
      name: userName || 'Participant',
      color: userColor,
      colorLight: `${userColor}33`,
    });

    const syncAwarenessUsers = () => {
      const seen = new Map();
      provider.awareness.getStates().forEach((st, clientId) => {
        if (clientId === provider.awareness.clientID) return;
        if (st?.user?.name) {
          seen.set(clientId, {
            clientId,
            name: st.user.name,
            color: st.user.color || '#0284c7',
          });
        }
      });
      setCollaborators(Array.from(seen.values()));
    };
    provider.awareness.on('change', syncAwarenessUsers);
    syncAwarenessUsers();

    const yText = ydoc.getText('codemirror');
    const undoManager = new Y.UndoManager(yText);

    const notifyText = () => {
      onTextChangeRef.current?.(yText.toString());
    };
    yText.observe(notifyText);
    notifyText();

    const themeExt = theme === 'dark' ? oneDark : lightEditorTheme;

    const extensions = [
      basicSetup,
      themeCompartmentRef.current.of(themeExt),
      getLanguageExtension(language),
      yCollab(yText, provider.awareness, { undoManager }),
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
    ];

    const state = EditorState.create({
      doc: yText.toString(),
      extensions,
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      provider.awareness.off('change', syncAwarenessUsers);
      yText.unobserve(notifyText);
      view.destroy();
      viewRef.current = null;
      ydocRef.current = null;
      provider.destroy();
      ydoc.destroy();
    };
  }, [sessionId, ownerId, token, language, readOnly, userName, userColor]);

  // Allow replacing document text cleanly (e.g. "Load Starter Code" button)
  useEffect(() => {
    if (!replaceRequest?.nonce || readOnly) return;
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const yText = ydoc.getText('codemirror');
    ydoc.transact(() => {
      yText.delete(0, yText.length);
      yText.insert(0, replaceRequest.code || '');
    });
  }, [replaceRequest?.nonce, replaceRequest?.code, readOnly]);

  // Reconfigure CodeMirror light/dark theme live without reconnecting Yjs
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure(
        theme === 'dark' ? oneDark : lightEditorTheme
      ),
    });
  }, [theme]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div
        style={{
          padding: '5px 10px',
          fontSize: '0.74rem',
          color:
            connStatus === 'connected'
              ? 'var(--green-text)'
              : connStatus === 'denied'
              ? 'var(--red-text)'
              : 'var(--amber-text)',
          background: 'var(--panel-header)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span>Sync: {connStatus}</span>
          {collaborators.map((c) => (
            <span
              key={c.clientId}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '1px 7px',
                borderRadius: 999,
                fontSize: '0.71rem',
                fontWeight: 600,
                background: `${c.color}20`,
                color: 'var(--text)',
                border: `1px solid ${c.color}`,
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: c.color,
                }}
              />
              {c.name}
            </span>
          ))}
        </div>
        <span style={{ color: 'var(--muted)' }}>{readOnly ? 'Read-Only' : 'Editable'}</span>
      </div>
      <div ref={hostRef} className="editor-host" />
    </div>
  );
}
