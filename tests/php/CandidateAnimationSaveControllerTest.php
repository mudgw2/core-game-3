<?php
declare(strict_types=1);

use Core\\Http\\CandidateAnimationSaveController;

require dirname(__DIR__, 2) . '/app/Http/CandidateAnimationSaveController.php';

$valid = 'glTF' . pack('V', 2) . pack('V', 20);
if (!CandidateAnimationSaveController::isValidGlbHeader($valid, 20)) {
    throw new RuntimeException('A valid GLB 2.0 header must be accepted.');
}
if (CandidateAnimationSaveController::isValidGlbHeader('notg' . pack('V', 2) . pack('V', 20), 20)) {
    throw new RuntimeException('A non-GLB magic value must be rejected.');
}
if (CandidateAnimationSaveController::isValidGlbHeader('glTF' . pack('V', 1) . pack('V', 20), 20)) {
    throw new RuntimeException('A GLB 1.0 header must be rejected.');
}
if (CandidateAnimationSaveController::isValidGlbHeader('glTF' . pack('V', 2) . pack('V', 21), 20)) {
    throw new RuntimeException('A GLB length mismatch must be rejected.');
}
if (CandidateAnimationSaveController::isValidGlbHeader('glTF', 20)) {
    throw new RuntimeException('A truncated GLB header must be rejected.');
}

echo "Candidate animation save GLB-header tests passed.\\n";
