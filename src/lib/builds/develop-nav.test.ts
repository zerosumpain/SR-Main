import { describe, expect, it } from 'vitest';
import { developRoomRail, developRooms } from './develop-nav';

describe('develop rooms', () => {
  it('links the backlog, improvement and the doctor, then the desk where builds are merged', () => {
    expect(developRooms().map((t) => t.href)).toEqual(['/jkai/develop/backlog', '/jkai/develop/improvement', '/jkai/develop/doctor', '/releases/pulls']);
  });

  it('gives a room a way back to the portfolio and the archive', () => {
    expect(developRoomRail().map((t) => t.id)).toEqual(['features', 'archive', 'backlog', 'improvement', 'doctor', 'pulls']);
  });
});
