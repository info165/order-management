import React, { useEffect, useState } from 'react';
import { StickyNote, X, Edit2, Trash2, Plus, Check } from 'lucide-react';
import { Order, OrderNote, UserProfile } from '../../types';
import { getOrderNotes, addOrderNote, updateOrderNote, deleteOrderNote } from '../../services/dataService';

interface OrderNotesModalProps {
  order: Order;
  currentUser: UserProfile;
  onClose: () => void;
}

export const OrderNotesModal: React.FC<OrderNotesModalProps> = ({ order, currentUser, onClose }) => {
  const canDelete = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN' || currentUser.role === 'DATA_ENTRY_OPERATOR';

  const [notes, setNotes] = useState<OrderNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newNoteText, setNewNoteText] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadNotes = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getOrderNotes(order.orderId);
      setNotes(data);
    } catch (err: any) {
      setLoadError(err.message || 'Could not load notes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.orderId]);

  const handleAdd = async () => {
    if (!newNoteText.trim()) return;
    setIsAdding(true);
    setAddError(null);
    try {
      await addOrderNote(order.orderId, newNoteText, currentUser);
      setNewNoteText('');
      await loadNotes();
    } catch (err: any) {
      setAddError(err.message || 'Could not save the note.');
    } finally {
      setIsAdding(false);
    }
  };

  const startEdit = (note: OrderNote) => {
    setEditingNoteId(note.noteId);
    setEditText(note.text);
  };

  const cancelEdit = () => {
    setEditingNoteId(null);
    setEditText('');
  };

  const handleSaveEdit = async (noteId: string) => {
    if (!editText.trim()) return;
    setIsSavingEdit(true);
    try {
      await updateOrderNote(noteId, editText, currentUser);
      cancelEdit();
      await loadNotes();
    } catch (err: any) {
      alert(err.message || 'Could not save the note.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    if (!window.confirm('Delete this note? This cannot be undone.')) return;
    setDeletingId(noteId);
    try {
      await deleteOrderNote(noteId, order.orderId, currentUser);
      await loadNotes();
    } catch (err: any) {
      alert(err.message || 'Could not delete the note.');
    } finally {
      setDeletingId(null);
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-br from-slate-900 to-slate-800 px-5 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-white font-bold text-sm leading-snug truncate">Notes · {order.orderId}</h3>
              <p className="text-slate-400 text-[11px] truncate">{order.schoolName}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white shrink-0">
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="space-y-2">
            <textarea
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              rows={6}
              placeholder="Type a note about this order..."
              className="w-full px-3.5 py-3 rounded-lg border border-slate-300 text-sm font-medium resize-y focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAdd}
                disabled={isAdding || !newNoteText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-40 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {isAdding ? 'Saving...' : 'Add Note'}
              </button>
            </div>
          </div>
          {addError && <p className="text-rose-600 text-xs font-semibold">{addError}</p>}

          <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
            {loading ? (
              <p className="text-xs text-slate-400 text-center py-6">Loading notes...</p>
            ) : loadError ? (
              <p className="text-xs text-rose-600 text-center py-6">{loadError}</p>
            ) : notes.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">No notes yet on this order.</p>
            ) : (
              notes.map(note => (
                <div key={note.noteId} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
                  {editingNoteId === note.noteId ? (
                    <>
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        rows={4}
                        className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 bg-white font-medium resize-y focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button type="button" onClick={cancelEdit} className="text-slate-500 font-semibold hover:underline">
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(note.noteId)}
                          disabled={isSavingEdit || !editText.trim()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold disabled:opacity-40"
                        >
                          <Check className="w-3 h-3" /> Save
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-slate-800 whitespace-pre-wrap break-words">{note.text}</p>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200/80">
                        <span className="text-[10.5px] text-slate-400">
                          {note.createdByName} · {formatTimestamp(note.updatedAt || note.createdAt)}
                          {note.updatedAt && ' (edited)'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(note)}
                            title="Edit"
                            className="text-slate-400 hover:text-slate-800"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(note.noteId)}
                              disabled={deletingId === note.noteId}
                              title="Delete"
                              className="text-slate-400 hover:text-rose-600 disabled:opacity-40"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
