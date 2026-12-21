export function getAvatarOrientationCorrection(forwardAxis = 'positive-z') {
    if (forwardAxis === 'negative-z') return 0;
    if (forwardAxis === 'positive-z') return Math.PI;
    throw new Error('Unsupported avatar forward axis: ' + forwardAxis);
}
