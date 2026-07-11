/**
 * Stable facade for workspace and desk actions.
 *
 * Keep callers on this import path while the implementation stays separated by
 * state ownership: workspace lifecycle, listing, content, mutations, and UI.
 */

export * from './desk-actions/jian';
export * from './desk-actions/listing';
export * from './desk-actions/mutations';
export * from './desk-actions/ui';
export * from './desk-actions/workspace';
