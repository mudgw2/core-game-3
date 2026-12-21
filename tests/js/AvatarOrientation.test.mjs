import test from 'node:test';
import assert from 'node:assert/strict';
import {getAvatarOrientationCorrection} from '../../public/assets/js/assets/AvatarOrientation.js';

test('corrects +Z-authored avatars to the runtime -Z forward convention',()=>{
 assert.equal(getAvatarOrientationCorrection('positive-z'),Math.PI);
});
test('leaves -Z-authored avatars unchanged',()=>{
 assert.equal(getAvatarOrientationCorrection('negative-z'),0);
});
test('rejects unknown forward-axis metadata instead of silently misorienting the avatar',()=>{
 assert.throws(()=>getAvatarOrientationCorrection('sideways'),/Unsupported avatar forward axis/);
});
