import { createHash } from 'node:crypto';
import { expect, test } from 'bun:test';

import { grassPatterns, mowPitch, type GrassPattern } from './pitch';

// Each pattern's bytes, hashed from the pitch as it was mown before #317,
// so that mowing it faster leaves every texel as it was.
const mown: Record<GrassPattern, string> = {
  across: 'f7989a4c2b9a327e994bbe1379c7bce5925a540d797929410f805288322b635d',
  checks: '62bb46b8794478e9ed962d9401df6938b84998513c4f11af8b28a4a2a2eb9fe5',
  circles: 'e8f96233f659eb75c874562aed32b8949bf9f7276606d6cf2484d0664b680bfc',
  diamonds: 'd4e323eac777e600891f7cb9bd706d1eb9a4fbaf754972215b61ac2cb95a36e3',
  plain: 'd22561d899e6cf11041d820a1ddc2d8f157d58ca0fe4083326f5a9f916dab60b',
  stripes: '18cabcfc0da7986655d07e5377ef1f8ed55bc7d9e328a5ebf06f35aa97f3745b'
};

test.each([...grassPatterns])('the pitch mown in %s is as it was', pattern => {
  const { data, height, width } = mowPitch(pattern, 10);
  expect([width, height]).toEqual([680, 1050]);
  expect(createHash('sha256').update(data).digest('hex')).toBe(mown[pattern]);
});
