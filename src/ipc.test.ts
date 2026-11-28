import { describe, expect, it } from 'vitest';
import { OpenedStackSchema } from './shared/ipc';
import full from '../fixtures/valid/full.threadgardenx?raw';
import svg from '../fixtures/invalid/svg-asset.threadgardenx?raw';
import dup from '../fixtures/invalid/duplicate-element-id.threadgardenx?raw';

describe('IPC reply validation', () => {
  it('accepts a valid stack', () => {
    expect(OpenedStackSchema.safeParse({ stack: JSON.parse(full), displayName: 'x' }).success).toBe(true);
  });
  it('applies the full validator, not just the schema', () => {
    expect(OpenedStackSchema.safeParse({ stack: JSON.parse(svg), displayName: 'x' }).success).toBe(false);
    expect(OpenedStackSchema.safeParse({ stack: JSON.parse(dup), displayName: 'x' }).success).toBe(false);
  });
});
