/**
 * Public surface of the message-thread module — the sibling chat shell imports these. Types live in
 * `types.ts` (the single source of truth); components are re-exported for a stable `./thread` path.
 */
export type { MessageVM, ReactionVM, ThreadMe, MessageListProps, ComposerProps } from './types';
export { MessageList } from './message-list';
export { MessageRow, type MessageRowProps } from './message-row';
export { Composer } from './composer';
export { ThreadPanel, type ThreadPanelProps } from './thread-panel';
export { ThreadsView, type ThreadsViewProps } from './threads-view';
