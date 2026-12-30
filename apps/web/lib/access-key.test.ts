import { describe, expect, it } from 'vitest';
import { accessKey, keyOwner, opensWith } from './access-key';

const key = 'k'.repeat(40);

describe('access key', () => {
  it('is off when it is missing or too short to be safe', async () => {
    expect(accessKey(undefined)).toBeNull();
    expect(accessKey('short')).toBeNull();
    expect(await opensWith('short', accessKey('short'))).toBe(false);
    expect(await opensWith('', null)).toBe(false);
  });

  it('opens only with exactly the right key', async () => {
    expect(await opensWith(key, key)).toBe(true);
    for (const wrong of [`${key}x`, key.slice(1), '', undefined, 1, [key]])
      expect(await opensWith(wrong, key)).toBe(false);
  });

  it('signs in the first named person, always as the same user', async () => {
    const owner = await keyOwner(' owner , other');
    expect(owner).toMatchObject({ githubLogin: 'owner' });
    expect(owner!.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(await keyOwner('owner')).toEqual(owner);
    expect(await keyOwner('')).toBeNull();
  });
});
