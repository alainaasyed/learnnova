import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  Check,
  FileUp,
  HelpCircle,
  Loader2,
  LogOut,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { countWords, formatErrorMessage } from '../lib/firestoreService';
import type { QuizDifficulty, StudyNote, StudyPace } from '../types/learning';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function looksLikeRawPdfContent(text: string): boolean {
  const sample = text.trimStart().slice(0, 400);
  return sample.startsWith('%PDF-') || (sample.includes('endobj') && sample.includes('/Type/Catalog'));
}

async function extractPdfTextClientSide(file: File): Promise<{ text: string; pageCount: number }> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const pagesToRead = Math.min(pageCount, 80);
  const chunks: string[] = [];
  let totalChars = 0;

  for (let i = 1; i <= pagesToRead; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageText) {
      chunks.push(`--- Page ${i} ---\n${pageText}`);
      totalChars += pageText.length;
    }
    if (totalChars >= 42000) {
      break;
    }
  }

  return {
    text: chunks.join('\n\n').trim(),
    pageCount,
  };
}

interface NotesWorkspaceProps {
  userDisplayName: string;
  userEmail: string;
  notes: StudyNote[];
  activeNoteId: string | null;
  onSelectNote: (noteId: string | null) => void;
  onCreateNote: (input: { title: string; subject: string; content: string }) => Promise<StudyNote>;
  onUpdateNote: (
    noteId: string,
    input: { title: string; subject: string; content: string }
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onLoadSamples: () => Promise<void>;
  onGenerateStudyPlan: (note: StudyNote, pace: StudyPace, customGoal: string) => Promise<void>;
  onGenerateQuiz: (
    note: StudyNote,
    questionCount: number,
    difficulty: QuizDifficulty
  ) => Promise<void>;
  onSignOut: () => void;
  generatingPlan: boolean;
  generatingQuiz: boolean;
  loadingSamples: boolean;
  actionError: string | null;
  onClearError: () => void;
}

export const NotesWorkspace: React.FC<NotesWorkspaceProps> = ({
  userDisplayName,
  userEmail,
  notes,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onLoadSamples,
  onGenerateStudyPlan,
  onGenerateQuiz,
  onSignOut,
  generatingPlan,
  generatingQuiz,
  loadingSamples,
  actionError,
  onClearError,
}) => {
  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Generator controls
  const [pace, setPace] = useState<StudyPace>('balanced');
  const [customGoal, setCustomGoal] = useState('');
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('intermediate');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (activeNote) {
      setTitle(activeNote.title);
      setSubject(activeNote.subject);
      setContent(activeNote.content);
    } else {
      setTitle('');
      setSubject('');
      setContent('');
    }
    setLocalError(null);
    setJustSaved(false);
  }, [activeNote]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q)
    );
  }, [notes, searchQuery]);

  const isDirty = useMemo(() => {
    if (!activeNote) {
      return Boolean(title.trim() || subject.trim() || content.trim());
    }
    return (
      title !== activeNote.title ||
      subject !== activeNote.subject ||
      content !== activeNote.content
    );
  }, [activeNote, title, subject, content]);

  const currentWordCount = useMemo(() => countWords(content), [content]);

  async function ensureSavedNote(): Promise<StudyNote | null> {
    setLocalError(null);
    onClearError();

    const cleanTitle = title.trim() || 'Untitled Study Note';
    const cleanSubject = subject.trim() || 'General';
    const cleanContent = content.trim();

    if (cleanContent.length < 20) {
      setLocalError('Please enter at least 20 characters of notes before saving or generating.');
      return null;
    }

    if (looksLikeRawPdfContent(cleanContent)) {
      setLocalError(
        'This note contains raw PDF file code instead of readable text. Please delete this note and re-upload your PDF.'
      );
      return null;
    }

    if (!activeNote) {
      setSaving(true);
      try {
        const created = await onCreateNote({
          title: cleanTitle,
          subject: cleanSubject,
          content: cleanContent,
        });
        setJustSaved(true);
        return created;
      } catch (err) {
        setLocalError(formatErrorMessage(err, 'Unable to save note.'));
        return null;
      } finally {
        setSaving(false);
      }
    }

    if (isDirty) {
      setSaving(true);
      try {
        await onUpdateNote(activeNote.id, {
          title: cleanTitle,
          subject: cleanSubject,
          content: cleanContent,
        });
        setJustSaved(true);
        return {
          ...activeNote,
          title: cleanTitle,
          subject: cleanSubject,
          content: cleanContent,
          wordCount: countWords(cleanContent),
        };
      } catch (err) {
        setLocalError(formatErrorMessage(err, 'Unable to update note.'));
        return null;
      } finally {
        setSaving(false);
      }
    }

    return activeNote;
  }

  async function handleSaveClick() {
    if (!content.trim()) {
      setLocalError('Add some note content before saving.');
      return;
    }
    setLocalError(null);
    onClearError();
    setSaving(true);
    try {
      const cleanTitle = title.trim() || 'Untitled Study Note';
      const cleanSubject = subject.trim() || 'General';
      const cleanContent = content.trim();
      if (!activeNote) {
        await onCreateNote({ title: cleanTitle, subject: cleanSubject, content: cleanContent });
      } else {
        await onUpdateNote(activeNote.id, {
          title: cleanTitle,
          subject: cleanSubject,
          content: cleanContent,
        });
      }
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2000);
    } catch (err) {
      setLocalError(formatErrorMessage(err, 'Unable to save your note. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreatePlanClick() {
    const saved = await ensureSavedNote();
    if (!saved) return;
    await onGenerateStudyPlan(saved, pace, customGoal);
  }

  async function handleCreateQuizClick() {
    const saved = await ensureSavedNote();
    if (!saved) return;
    await onGenerateQuiz(saved, questionCount, difficulty);
  }

  function readFileAsText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Could not read the selected file.'));
      reader.readAsText(file);
    });
  }

  function readFileAsBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read the selected file.'));
      reader.readAsDataURL(file);
    });
  }

  async function processUploadedFile(file: File) {
    setLocalError(null);
    onClearError();
    setUploadingFile(true);

    try {
      const lowerName = file.name.toLowerCase();
      const baseName = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim()
        .slice(0, 140) || 'Uploaded Note';

      const isTextFile =
        file.type.startsWith('text/') ||
        lowerName.endsWith('.txt') ||
        lowerName.endsWith('.md') ||
        lowerName.endsWith('.markdown') ||
        lowerName.endsWith('.csv');

      const isPdfOrImage =
        file.type === 'application/pdf' ||
        lowerName.endsWith('.pdf') ||
        file.type === 'image/png' ||
        file.type === 'image/jpeg' ||
        file.type === 'image/webp' ||
        file.type === 'image/gif' ||
        /\.(png|jpe?g|webp|gif)$/.test(lowerName);

      if (isTextFile) {
        const text = (await readFileAsText(file)).trim();
        if (!text) {
          setLocalError('The selected file appears to be empty.');
          return;
        }
        await onCreateNote({
          title: baseName,
          subject: 'Uploaded Notes',
          content: text,
        });
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 2000);
        return;
      }

      if (isPdfOrImage) {
        const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');

        if (isPdf) {
          try {
            const { text: pdfText } = await extractPdfTextClientSide(file);
            if (pdfText.length >= 80) {
              await onCreateNote({
                title: baseName,
                subject: 'Uploaded Notes',
                content: pdfText,
              });
              setJustSaved(true);
              setTimeout(() => setJustSaved(false), 2000);
              return;
            }
          } catch (pdfErr) {
            console.warn('Client-side PDF text extraction fell back to AI OCR:', pdfErr);
          }
        }

        if (file.size > 3.2 * 1024 * 1024) {
          setLocalError(
            isPdf
              ? 'This scanned PDF is larger than 3 MB and has no selectable text. Please upload a smaller PDF (under 3 MB) or export a few pages as images.'
              : 'Please choose an image smaller than 3 MB.'
          );
          return;
        }
        let mimeType = file.type;
        if (!mimeType) {
          if (lowerName.endsWith('.pdf')) mimeType = 'application/pdf';
          else if (lowerName.endsWith('.png')) mimeType = 'image/png';
          else if (lowerName.endsWith('.webp')) mimeType = 'image/webp';
          else if (lowerName.endsWith('.gif')) mimeType = 'image/gif';
          else mimeType = 'image/jpeg';
        }

        const base64Data = await readFileAsBase64(file);
        const res = await fetch('/api/ai/extract-note', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            mimeType,
            base64Data,
          }),
        });
        const raw = await res.text();
        let data: Record<string, unknown> = {};
        if (raw) {
          try {
            data = JSON.parse(raw) as Record<string, unknown>;
          } catch {
            throw new Error(
              `AI endpoint unavailable (${res.status}). Make sure the latest code is deployed and GEMINI_API_KEY is configured.`
            );
          }
        }
        if (!res.ok) {
          throw new Error(
            typeof data.error === 'string'
              ? data.error
              : 'Could not extract notes from the uploaded file.'
          );
        }

        await onCreateNote({
          title: typeof data.title === 'string' && data.title ? data.title : baseName,
          subject:
            typeof data.subject === 'string' && data.subject ? data.subject : 'Uploaded Notes',
          content: typeof data.content === 'string' ? data.content : '',
        });
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 2000);
        return;
      }

      setLocalError(
        'Unsupported file format. Upload a PDF, image (PNG/JPG/WEBP), TXT, or Markdown (.md) file.'
      );
    } catch (err) {
      setLocalError(
        formatErrorMessage(err, 'Unable to upload this note. Please check the file and try again.')
      );
    } finally {
      setUploadingFile(false);
    }
  }

  function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processUploadedFile(file);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processUploadedFile(file);
    }
  }

  const displayError = localError || actionError;
  const initials = userDisplayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Sidebar: Saved Notes Library + Learner Account */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-5">
          {/* Account strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {initials || 'LM'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{userDisplayName}</p>
                <p className="text-xs text-slate-500 truncate">{userEmail}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          {/* Notes List Container */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-sans text-sm font-semibold text-slate-900">
                Your Notes
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {notes.length}
              </span>
            </div>

            <div className="relative mb-3">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes or subject..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
              />
            </div>

            {filteredNotes.length === 0 ? (
              <div className="py-8 text-center">
                <BookOpen className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-700 mb-1">
                  {notes.length === 0 ? 'No notes saved yet' : 'No matching notes'}
                </p>
                <p className="text-xs text-slate-500 mb-4">
                  {notes.length === 0
                    ? 'Write your own notes or load a sample lecture set to begin.'
                    : 'Try another search term.'}
                </p>
                {notes.length === 0 && (
                  <button
                    type="button"
                    onClick={onLoadSamples}
                    disabled={loadingSamples}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {loadingSamples && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Load Sample Notes
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto -mx-2 px-2">
                {filteredNotes.map((note) => {
                  const selected = note.id === activeNoteId;
                  return (
                    <li key={note.id} className="py-1.5">
                      <div
                        className={`group flex items-start justify-between gap-2 p-2.5 rounded-lg transition-colors ${
                          selected ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectNote(note.id)}
                          className="text-left min-w-0 flex-1 focus-visible:outline-none"
                        >
                          <p
                            className={`text-sm font-medium truncate ${
                              selected ? 'text-blue-700' : 'text-slate-900'
                            }`}
                          >
                            {note.title}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            <span>{note.subject}</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{note.wordCount} words</span>
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteNote(note.id)}
                          title="Delete note"
                          aria-label={`Delete ${note.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectNote(null)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Blank note
              </button>
              {notes.length > 0 && notes.length < 4 && (
                <button
                  type="button"
                  onClick={onLoadSamples}
                  disabled={loadingSamples}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  {loadingSamples ? 'Loading...' : 'Add samples'}
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* Main Note Editor & AI Synthesis Deck */}
        <section className="lg:col-span-8 xl:col-span-9 space-y-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={handleDrop}
            className={`bg-white border rounded-xl p-6 lg:p-8 transition-colors ${
              isDraggingFile ? 'border-blue-700 bg-blue-50/30' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span>{activeNote ? 'Editing saved note' : 'New study note'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{currentWordCount} words</span>
                {activeNote && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Updated{' '}
                      {activeNote.updatedAt.toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.markdown,.csv,.pdf,.png,.jpg,.jpeg,.webp,.gif,application/pdf,image/*"
                  onChange={handleFileImport}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFile || saving}
                  className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {uploadingFile ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Uploading note...
                    </>
                  ) : (
                    <>
                      <FileUp className="w-3.5 h-3.5" />
                      Upload PDF / Image / Text
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSaveClick}
                  disabled={saving || uploadingFile || (!isDirty && Boolean(activeNote))}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : justSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Saved
                    </>
                  ) : activeNote && !isDirty ? (
                    'Saved'
                  ) : (
                    'Save Note'
                  )}
                </button>
              </div>
            </div>

            {displayError && (
              <div
                role="alert"
                className="mb-5 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
              >
                {displayError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
              <div className="sm:col-span-2">
                <label htmlFor="note-title" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Note Title
                </label>
                <input
                  id="note-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Cellular Respiration & ATP Synthesis"
                  className="w-full px-3.5 py-2.5 text-base font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="note-subject" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Subject
                </label>
                <input
                  id="note-subject"
                  type="text"
                  maxLength={80}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Biology"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="note-content" className="block text-xs font-medium text-slate-600 mb-1.5">
                Lecture Notes & Key Material
              </label>
              <textarea
                id="note-content"
                rows={12}
                maxLength={50000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Paste or type your lecture notes, textbook summaries, definitions, or key formulas here..."
                className="w-full px-4 py-3 text-sm sm:text-base leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white resize-y"
              />
            </div>
          </div>

          {/* Inline error feedback near generators */}
          {displayError && (
            <div
              role="alert"
              className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800"
            >
              {displayError}
            </div>
          )}

          {/* Two-column AI Generation Controls (No nested card-in-card clutter) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Study Plan Generator */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-1">
                  <CalendarPlus className="w-4 h-4 text-blue-700 shrink-0" />
                  <h3>Create Custom Study Plan</h3>
                </div>
                <p className="text-sm text-slate-600 mb-5">
                  Break this note into a multi-day schedule with daily tasks and recall prompts.
                </p>

                <div className="space-y-4 mb-6">
                  <div>
                    <span className="block text-xs font-medium text-slate-600 mb-1.5">
                      Study Pace
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          { id: 'intensive', label: '3-Day' },
                          { id: 'balanced', label: '5-Day' },
                          { id: 'deep', label: '7-Day' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPace(opt.id)}
                          className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            pace === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="study-goal"
                      className="block text-xs font-medium text-slate-600 mb-1.5"
                    >
                      Optional Goal (e.g., Friday Midterm)
                    </label>
                    <input
                      id="study-goal"
                      type="text"
                      maxLength={300}
                      value={customGoal}
                      onChange={(e) => setCustomGoal(e.target.value)}
                      placeholder="Master pathways for Friday's exam"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreatePlanClick}
                disabled={generatingPlan || generatingQuiz || saving || uploadingFile}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {generatingPlan ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Building Study Plan...
                  </>
                ) : (
                  'Generate Study Plan'
                )}
              </button>
            </div>

            {/* Quiz Generator */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-1">
                  <HelpCircle className="w-4 h-4 text-blue-700 shrink-0" />
                  <h3>Create Practice Quiz</h3>
                </div>
                <p className="text-sm text-slate-600 mb-5">
                  Test your understanding with targeted questions and note-grounded explanations.
                </p>

                <div className="space-y-4 mb-6">
                  <div>
                    <span className="block text-xs font-medium text-slate-600 mb-1.5">
                      Questions
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {[5, 8, 10].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setQuestionCount(count)}
                          className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 font-mono tabular-nums ${
                            questionCount === count
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {count} Qs
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-600 mb-1.5">
                      Difficulty
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          { id: 'foundational', label: 'Foundational' },
                          { id: 'intermediate', label: 'Intermediate' },
                          { id: 'exam-ready', label: 'Exam-Ready' },
                        ] as const
                      ).map((diff) => (
                        <button
                          key={diff.id}
                          type="button"
                          onClick={() => setDifficulty(diff.id)}
                          className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            difficulty === diff.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {diff.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreateQuizClick}
                disabled={generatingQuiz || generatingPlan || saving || uploadingFile}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {generatingQuiz ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating Quiz...
                  </>
                ) : (
                  'Generate Quiz'
                )}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
