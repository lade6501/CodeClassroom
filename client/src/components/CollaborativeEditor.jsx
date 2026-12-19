import { useEffect, useMemo, useRef, useState } from 'react';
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
import { FileCode2, Plus, X, Pencil, Check } from 'lucide-react';

const MAX_FILES = 5;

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

function getDefaultFileName(language) {
  switch (language) {
    case 'cpp':
      return 'main.cpp';
    case 'python':
      return 'main.py';
    case 'js':
      return 'main.js';
    case 'web':
      return 'index.html';
    case 'c':
    default:
      return 'main.c';
  }
}

function getDefaultExtension(language) {
  switch (language) {
    case 'cpp':
      return '.cpp';
    case 'python':
      return '.py';
    case 'js':
      return '.js';
    case 'web':
      return '.html';
    case 'c':
    default:
      return '.c';
  }
}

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

function getYTextKey(fileId) {
  return fileId === 'main' ? 'codemirror' : `file:${fileId}`;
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
  const providerRef = useRef(null);
  const themeCompartmentRef = useRef(new Compartment());
  const onTextChangeRef = useRef(onTextChange);
  const onAccessDeniedRef = useRef(onAccessDenied);

  const [connStatus, setConnStatus] = useState('connecting');
  const [collaborators, setCollaborators] = useState([]);
  const [files, setFiles] = useState([{ id: 'main', name: getDefaultFileName(language), order: 0 }]);
  const [activeFileId, setActiveFileId] = useState('main');
  const [docReady, setDocReady] = useState(false);

  // Inline new-file / rename UI states
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  onTextChangeRef.current = onTextChange;
  onAccessDeniedRef.current = onAccessDenied;

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) || files[0],
    [files, activeFileId]
  );

  // Effect 1: Manage Y.Doc + HocuspocusProvider + multi-file metadata map
  useEffect(() => {
    if (!sessionId || !ownerId || !token) return;

    setDocReady(false);
    setActiveFileId('main');
    setAddingFile(false);
    setRenamingId(null);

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
    providerRef.current = provider;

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

    const fileMeta = ydoc.getMap('fileMeta');

    const syncFilesList = () => {
      const entries = [];
      fileMeta.forEach((val, id) => {
        if (val && typeof val === 'object') {
          entries.push({
            id,
            name: val.name || id,
            order: typeof val.order === 'number' ? val.order : 999,
          });
        }
      });
      entries.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
      if (entries.length > 0) {
        setFiles(entries);
        setActiveFileId((curr) => (entries.some((f) => f.id === curr) ? curr : entries[0].id));
      } else {
        setFiles([{ id: 'main', name: getDefaultFileName(language), order: 0 }]);
        setActiveFileId('main');
      }
    };

    fileMeta.observe(syncFilesList);

    const handleSynced = () => {
      if (!readOnly && fileMeta.size === 0) {
        ydoc.transact(() => {
          if (fileMeta.size === 0) {
            fileMeta.set('main', { name: getDefaultFileName(language), order: 0 });
          }
        });
      }
      syncFilesList();
    };
    provider.on('synced', handleSynced);

    setDocReady(true);

    return () => {
      provider.off('synced', handleSynced);
      fileMeta.unobserve(syncFilesList);
      provider.awareness.off('change', syncAwarenessUsers);
      provider.destroy();
      ydoc.destroy();
      providerRef.current = null;
      ydocRef.current = null;
      setDocReady(false);
    };
  }, [sessionId, ownerId, token, language, userName, userColor, readOnly]);

  // Effect 2: Mount CodeMirror EditorView bound to the active file's Y.Text
  useEffect(() => {
    const ydoc = ydocRef.current;
    const provider = providerRef.current;
    if (!docReady || !hostRef.current || !ydoc || !provider) return;

    const targetId = activeFile?.id || 'main';
    const yText = ydoc.getText(getYTextKey(targetId));
    const undoManager = new Y.UndoManager(yText);

    const notifyText = () => {
      onTextChangeRef.current?.(yText.toString(), activeFile?.name || getDefaultFileName(language));
    };
    yText.observe(notifyText);
    notifyText();

    const themeExt = theme === 'dark' ? oneDark : lightEditorTheme;

    const state = EditorState.create({
      doc: yText.toString(),
      extensions: [
        basicSetup,
        themeCompartmentRef.current.of(themeExt),
        getLanguageExtension(language),
        yCollab(yText, provider.awareness, { undoManager }),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      yText.unobserve(notifyText);
      view.destroy();
      viewRef.current = null;
    };
  }, [docReady, activeFile?.id, activeFile?.name, language, readOnly]);

  // Live theme switch without reconnecting Yjs or losing active tab
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure(
        theme === 'dark' ? oneDark : lightEditorTheme
      ),
    });
  }, [theme]);

  // Replace active file content cleanly (e.g. "Load Starter Code" or "Load Solution")
  useEffect(() => {
    if (!replaceRequest?.nonce || readOnly) return;
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const targetId = activeFile?.id || 'main';
    const yText = ydoc.getText(getYTextKey(targetId));
    ydoc.transact(() => {
      yText.delete(0, yText.length);
      yText.insert(0, replaceRequest.code || '');
    });
  }, [replaceRequest?.nonce, replaceRequest?.code, readOnly, activeFile?.id]);

  function handleCreateFile(e) {
    e.preventDefault();
    const ydoc = ydocRef.current;
    if (!ydoc || readOnly || files.length >= MAX_FILES) return;

    let clean = newFileName.trim().replace(/[/\\:*?"<>|]/g, '');
    if (!clean) return;
    if (!clean.includes('.')) {
      clean += getDefaultExtension(language);
    }

    // Avoid duplicate filenames
    if (files.some((f) => f.name.toLowerCase() === clean.toLowerCase())) {
      return;
    }

    const fileMeta = ydoc.getMap('fileMeta');
    const id = `f_${Date.now().toString(36)}`;
    const maxOrder = files.reduce((m, f) => Math.max(m, f.order), 0);

    ydoc.transact(() => {
      if (fileMeta.size === 0) {
        fileMeta.set('main', { name: getDefaultFileName(language), order: 0 });
      }
      fileMeta.set(id, { name: clean, order: maxOrder + 1 });
    });

    setNewFileName('');
    setAddingFile(false);
    setActiveFileId(id);
  }

  function handleRenameSubmit(e, fileId) {
    e.preventDefault();
    const ydoc = ydocRef.current;
    if (!ydoc || readOnly) return;

    let clean = renameValue.trim().replace(/[/\\:*?"<>|]/g, '');
    if (!clean) {
      setRenamingId(null);
      return;
    }
    if (!clean.includes('.')) {
      clean += getDefaultExtension(language);
    }

    const fileMeta = ydoc.getMap('fileMeta');
    const existing = fileMeta.get(fileId);
    if (existing) {
      fileMeta.set(fileId, { ...existing, name: clean });
    }
    setRenamingId(null);
  }

  function handleDeleteFile(fileId) {
    const ydoc = ydocRef.current;
    if (!ydoc || readOnly || files.length <= 1) return;

    const fileMeta = ydoc.getMap('fileMeta');
    const remaining = files.filter((f) => f.id !== fileId);
    ydoc.transact(() => {
      fileMeta.delete(fileId);
      const yText = ydoc.getText(getYTextKey(fileId));
      if (yText.length > 0) yText.delete(0, yText.length);
    });
    if (activeFileId === fileId && remaining[0]) {
      setActiveFileId(remaining[0].id);
    }
  }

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
        <span style={{ color: 'var(--muted)' }}>
          {files.length}/{MAX_FILES} files &middot; {readOnly ? 'Read-Only' : 'Editable'}
        </span>
      </div>

      {/* File Tabs Bar (1 to 5 files) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '6px 8px',
          background: 'var(--panel-header)',
          borderBottom: '1px solid var(--border)',
          overflowX: 'auto',
          flexShrink: 0,
        }}
      >
        {files.map((file) => {
          const isActive = (activeFile?.id || 'main') === file.id;
          if (renamingId === file.id) {
            return (
              <form
                key={file.id}
                onSubmit={(e) => handleRenameSubmit(e, file.id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <input
                  className="input"
                  style={{ width: 110, padding: '3px 6px', fontSize: '0.75rem' }}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  autoFocus
                  onBlur={(e) => handleRenameSubmit(e, file.id)}
                />
                <button type="submit" className="icon-btn" title="Save name">
                  <Check size={12} />
                </button>
              </form>
            );
          }

          return (
            <div
              key={file.id}
              onClick={() => setActiveFileId(file.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 9px',
                borderRadius: 7,
                fontSize: '0.77rem',
                fontWeight: isActive ? 700 : 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                border: `1px solid ${isActive ? 'var(--accent)' : 'var(--border)'}`,
                background: isActive ? 'var(--panel)' : 'var(--panel-2)',
                color: isActive ? 'var(--accent)' : 'var(--text)',
              }}
            >
              <FileCode2 size={13} />
              <span>{file.name}</span>
              {!readOnly && isActive && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ padding: 2 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenamingId(file.id);
                    setRenameValue(file.name);
                  }}
                  title="Rename file"
                >
                  <Pencil size={11} />
                </button>
              )}
              {!readOnly && files.length > 1 && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ padding: 2 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteFile(file.id);
                  }}
                  title="Delete file"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}

        {!readOnly && files.length < MAX_FILES && (
          addingFile ? (
            <form
              onSubmit={handleCreateFile}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 4 }}
            >
              <input
                className="input"
                style={{ width: 120, padding: '3px 7px', fontSize: '0.75rem' }}
                placeholder={`file${files.length + 1}${getDefaultExtension(language)}`}
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-primary" style={{ padding: '3px 8px', fontSize: '0.74rem' }}>
                Add
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setAddingFile(false);
                  setNewFileName('');
                }}
              >
                <X size={12} />
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="btn"
              style={{ padding: '4px 9px', fontSize: '0.75rem', marginLeft: 2, whiteSpace: 'nowrap' }}
              onClick={() => {
                setNewFileName(`file${files.length + 1}${getDefaultExtension(language)}`);
                setAddingFile(true);
              }}
              title={`Create new file (${files.length}/${MAX_FILES})`}
            >
              <Plus size={13} /> New File
            </button>
          )
        )}
      </div>

      <div ref={hostRef} className="editor-host" />
    </div>
  );
}
