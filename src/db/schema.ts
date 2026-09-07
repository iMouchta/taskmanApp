import { sql } from 'drizzle-orm';
import { type AnySQLiteColumn, check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const createdAt = () =>
    text('created_at').notNull().$defaultFn(() => new Date().toISOString());

const updateAt = () =>
    text('updated_at').notNull()
        .$defaultFn(() => new Date().toISOString())
        .$onUpdate(() => new Date().toISOString());

export const taskTypes = sqliteTable('task_types', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    colorHex: text('color_hex').notNull().default('#6cd4bf'),
    createdAt: createdAt()
});

export const routines = sqliteTable('routines', {
    id: text('id').primaryKey(),
    typeId: text('type_id').references(() => taskTypes.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description'),
    frequency: text('frequency', { enum: ['DAILY', 'WEEKLY', 'MONTHLY'] }).notNull().default('DAILY'),
    startTime: text('startTime'),
    priority: text('priority', { enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] }).notNull().default('MEDIUM'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt(),
    updateAt: updateAt(),
});

export const tasks = sqliteTable('tasks', {
    id: text('id').primaryKey(),
    typeId: text('type_id').references(() => taskTypes.id, { onDelete: 'set null' }),
    parentTaskId: text('parent_task_id').references((): AnySQLiteColumn => tasks.id, { onDelete: 'cascade' }),
    routineId: text('routine_id').references(() => routines.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description'),
    status: text('status', { enum: ['UNDONE', 'IN_PROGRESS', 'DONE'] }).notNull().default('UNDONE'),
    priority: text('priority', { enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] }).notNull().default('MEDIUM'),
    dueDate: text('due_date'),
    isRoutine: integer('is_routine', { mode: 'boolean' }).notNull().default(false),
    createdAt: createdAt(),
    updateAt: updateAt()
}, (t) => [
    index('idx_tasks_parent').on(t.parentTaskId),
    index('idx_tasks_status').on(t.status),
    index('idx_tasks_due_date').on(t.dueDate),
    index('idx_tasks_type').on(t.typeId)
]);

export const timeTrackers = sqliteTable('time_trackers', {
    id: text('id').primaryKey(),
    taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    startAt: text('start_at').notNull(),
    endAt: text('end_at'),
    createdAt: createdAt(),
}, (t) => [
    index('idx_time_trackers_task').on(t.taskId),
    check('chk_end_after_start', sql`${t.endAt} IS NULL OR ${t.endAt} > ${t.startAt}`)
]);

export const notes = sqliteTable('notes', {
    id: text('id').primaryKey(),
    taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    content: text('content'),
    voiceNoteUri: text('voice_note_uri'),
    isReminder: integer('is_reminder', { mode: 'boolean' }).notNull().default(false),
    reminderAt: text('reminder_at'),
    createdAt: createdAt(),
    uptadeAt: updateAt()
}, (t) => [
    index('idx_notes_task').on(t.taskId),
    check('chk_note_has_content', sql`${t.content} IS NOT NULL OR ${t.voiceNoteUri} IS NOT NULL`),
]);

export const notifications = sqliteTable('notifications', {
    id: text('id').primaryKey(),
    taskId: text('task_id').references(() => tasks.id, {onDelete: 'cascade'}),
    message: text('message'),
    triggerAt: text('trigger_at').notNull(),
    systemId: text('system_id'),
    sentAt: text('sent_at'),
    readAt: text('read_at'),
    createdAt: createdAt(),
},(t) =>[
    index('idx_notifications_read').on(t.readAt),
    index('idx_notifications_trigger').on(t.triggerAt).where(sql`${t.sentAt} IS NULL`)
]);

export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type Routine = typeof routines.$inferSelect;
export type TaskType = typeof taskTypes.$inferSelect;
export type Note = typeof notes.$inferSelect;
export type TimeTracker = typeof timeTrackers.$inferSelect;