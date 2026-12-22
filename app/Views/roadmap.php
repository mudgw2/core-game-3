<?php
declare(strict_types=1);
$title = htmlspecialchars((string) ($roadmap['title'] ?? 'CORE 3.0 Development Roadmap'), ENT_QUOTES, 'UTF-8');
$updated = htmlspecialchars((string) ($roadmap['updated'] ?? ''), ENT_QUOTES, 'UTF-8');
$focus = htmlspecialchars((string) ($roadmap['focus'] ?? 'Current development'), ENT_QUOTES, 'UTF-8');
$decision = htmlspecialchars((string) ($roadmap['decision'] ?? ''), ENT_QUOTES, 'UTF-8');
$labels = ['needs_work' => 'Needs work', 'in_progress' => 'In progress', 'planned' => 'Planned', 'needs_testing' => 'Needs testing', 'completed' => 'Completed', 'deferred' => 'Deferred'];
$priorities = ['critical' => 'Critical', 'high' => 'High', 'medium' => 'Medium', 'low' => 'Low'];
$items = array_values(array_filter($roadmap['items'] ?? [], 'is_array'));
$order = ['in_progress' => 0, 'needs_work' => 1, 'needs_testing' => 2, 'planned' => 3, 'deferred' => 4, 'completed' => 5];
usort($items, static function (array $a, array $b) use ($order): int {
    $gate = (int) !empty($b['blocksEnvironment']) <=> (int) !empty($a['blocksEnvironment']);
    return $gate ?: (($order[$a['status'] ?? 'planned'] ?? 6) <=> ($order[$b['status'] ?? 'planned'] ?? 6));
});
$gateCount = count(array_filter($items, static fn (array $item): bool => !empty($item['blocksEnvironment'])));
$deferredCount = count(array_filter($items, static fn (array $item): bool => ($item['status'] ?? '') === 'deferred'));
$e = static fn ($value): string => htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
?>
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title><?= $title ?></title><link rel="stylesheet" href="/core-game-3/public/assets/css/roadmap.css?v=20261222-2"></head><body>
<main class="roadmap-shell">
<header class="roadmap-header"><a class="back-link" href="/core-game-3/">← BACK TO WORKBENCH</a><span class="eyebrow">CORE 3.0 / PROJECT TRACKING</span><h1><?= $title ?></h1><p>Development priorities, acceptance gates, and intentionally deferred work.</p><div class="roadmap-meta">UPDATED <?= $updated !== '' ? $updated : 'NOT SPECIFIED' ?> <span>·</span> <?= count($items) ?> TRACKED ITEMS <span>·</span> <?= $gateCount ?> ENVIRONMENT GATES <span>·</span> <?= $deferredCount ?> DEFERRED</div></header>
<section class="focus-panel" aria-label="Current development focus"><div><span class="eyebrow">CURRENT DEVELOPMENT FOCUS</span><h2><?= $focus ?></h2></div><p><?= $decision ?></p></section>
<section class="roadmap-legend" aria-label="Status legend"><?php foreach ($labels as $key => $label): ?><span class="status status-<?= $e($key) ?>"><?= $e($label) ?></span><?php endforeach; ?></section>
<section class="roadmap-list" aria-label="Development tasks">
<?php foreach ($items as $item): $status = (string) ($item['status'] ?? 'planned'); $priority = (string) ($item['priority'] ?? 'medium'); ?>
<article class="roadmap-card status-edge-<?= $e($status) ?><?= !empty($item['blocksEnvironment']) ? ' environment-gate' : '' ?>"><div class="card-top"><div class="card-labels"><span class="area"><?= $e($item['area'] ?? 'General') ?></span><?php if (!empty($item['phase'])): ?><span class="phase"><?= $e($item['phase']) ?></span><?php endif; ?></div><span class="priority priority-<?= $e($priority) ?>"><?= $e($priorities[$priority] ?? ucfirst($priority)) ?> priority</span></div><h2><?= $e($item['title'] ?? 'Untitled item') ?></h2><div class="card-status"><span class="status status-<?= $e($status) ?>"><?= $e($labels[$status] ?? ucfirst(str_replace('_', ' ', $status))) ?></span><?php if (!empty($item['blocksEnvironment'])): ?><span class="gate-label">ENVIRONMENT GATE</span><?php else: ?><span class="non-gate-label">Does not block environment work</span><?php endif; ?></div><p><?= $e($item['description'] ?? '') ?></p>
<?php if (!empty($item['acceptance']) && is_array($item['acceptance'])): ?><details><summary>Acceptance criteria</summary><ul><?php foreach ($item['acceptance'] as $requirement): ?><li><?= $e($requirement) ?></li><?php endforeach; ?></ul></details><?php endif; ?>
<?php if (!empty($item['notes'])): ?><p class="notes"><strong>Decision / notes:</strong> <?= $e($item['notes']) ?></p><?php endif; ?>
<?php if (!empty($item['commit'])): ?><div class="commit">COMMIT: <code><?= $e($item['commit']) ?></code></div><?php endif; ?>
</article><?php endforeach; ?>
<?php if ($items === []): ?><p class="empty">No roadmap items have been added yet.</p><?php endif; ?>
</section><footer>Roadmap data: <code>data/development-roadmap.json</code> · Environment gates define the work required to proceed; deferred work remains visible but is not a blocker.</footer>
</main></body></html>
