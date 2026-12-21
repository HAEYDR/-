import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PROFILE_PHOTO_BYTES,
  formatPhotoFileSize,
  getAvatarInitials,
  validateProfilePhotoFile,
} from './photoValidation.ts';

describe('profile photo validation', () => {
  it('accepts JPG, PNG, and WEBP files up to 5 MB', () => {
    assert.equal(validateProfilePhotoFile({ name: 'a.jpg', type: 'image/jpeg', size: 1024 }), null);
    assert.equal(validateProfilePhotoFile({ name: 'b.png', type: 'image/png', size: 2048 }), null);
    assert.equal(
      validateProfilePhotoFile({ name: 'c.webp', type: 'image/webp', size: MAX_PROFILE_PHOTO_BYTES }),
      null,
    );
  });

  it('rejects missing, unsupported, empty, and oversized files', () => {
    assert.equal(validateProfilePhotoFile(null), 'file_required');
    assert.equal(validateProfilePhotoFile({ name: 'doc.pdf', type: 'application/pdf', size: 500 }), 'invalid_type');
    assert.equal(validateProfilePhotoFile({ name: 'anim.gif', type: 'image/gif', size: 500 }), 'invalid_type');
    assert.equal(validateProfilePhotoFile({ name: 'icon.svg', type: 'image/svg+xml', size: 500 }), 'invalid_type');
    assert.equal(validateProfilePhotoFile({ name: 'empty.jpg', type: 'image/jpeg', size: 0 }), 'file_too_large');
    assert.equal(
      validateProfilePhotoFile({ name: 'huge.png', type: 'image/png', size: MAX_PROFILE_PHOTO_BYTES + 1 }),
      'file_too_large',
    );
  });

  it('supports extension fallback when mobile camera omits MIME type', () => {
    assert.equal(validateProfilePhotoFile({ name: 'IMG_001.JPEG', type: '', size: 4096 }), null);
    assert.equal(validateProfilePhotoFile({ name: 'IMG_002.webp', type: '', size: 4096 }), null);
    assert.equal(validateProfilePhotoFile({ name: 'script.html', type: '', size: 4096 }), 'invalid_type');
  });

  it('formats sizes and extracts initials cleanly', () => {
    assert.equal(formatPhotoFileSize(512), '512 B');
    assert.equal(formatPhotoFileSize(2048), '2.0 KB');
    assert.equal(formatPhotoFileSize(2 * 1024 * 1024), '2.00 MB');
    assert.equal(getAvatarInitials('أحمد علي'), 'أع');
    assert.equal(getAvatarInitials('Vigora'), 'VI');
    assert.equal(getAvatarInitials(''), 'V');
  });
});
