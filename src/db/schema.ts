import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  AppEvent,
  Chunk,
  Dismissal,
  ID,
  Note,
  NoteLink,
  NoteTag,
  Rejection,
  Tag,
} from '../types';

export interface Setting {
  key: string;
  value: unknown;
}

/**
 * All application state lives here. Vectors are Float32Arrays; structured clone
 * stores them natively, so no serialisation is needed.
 */
export class NotesDB extends Dexie {
  notes!: EntityTable<Note, 'id'>;
  chunks!: EntityTable<Chunk, 'id'>;
  tags!: EntityTable<Tag, 'id'>;
  noteTags!: Table<NoteTag, [ID, ID]>;
  noteLinks!: Table<NoteLink, [ID, ID]>;
  rejections!: Table<Rejection, [ID, ID]>;
  dismissals!: EntityTable<Dismissal, 'key'>;
  events!: EntityTable<AppEvent, 'id'>;
  settings!: EntityTable<Setting, 'key'>;

  constructor() {
    super('semantic-notes');
    this.version(1).stores({
      notes: 'id, updatedAt',
      chunks: 'id, noteId, [noteId+idx], hash',
      tags: 'id, &name, parentId',
      noteTags: '[noteId+tagId], noteId, tagId',
      noteLinks: '[fromId+toId], fromId, toId',
      rejections: '[noteId+tagId]',
      dismissals: 'key',
      events: '++id, type, ts',
      settings: 'key',
    });
    // Add standalone noteId and tagId indexes so deleteNote/deleteTag/getRejections
    // can safely query rejections by either key in IndexedDB.
    this.version(2).stores({
      notes: 'id, updatedAt',
      chunks: 'id, noteId, [noteId+idx], hash',
      tags: 'id, &name, parentId',
      noteTags: '[noteId+tagId], noteId, tagId',
      noteLinks: '[fromId+toId], fromId, toId',
      rejections: '[noteId+tagId], noteId, tagId',
      dismissals: 'key',
      events: '++id, type, ts',
      settings: 'key',
    });
  }
}

export const db = new NotesDB();
