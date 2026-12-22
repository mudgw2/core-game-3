<?php
declare(strict_types=1);
$title = htmlspecialchars((string) ($roadmap['title'] ?? 'CORE 3.0 Development Roadmap'), ENT_QUOTES, 'UTF-8');
$updated = htmlspecialchars((string) ($roadmap['updated'] ?? ''), ENT_QUOTES, 'UTF-8');
$labels = ['needs_work' => 'Needs work', 'in_progress' => 'In progress', 'planned' => 'Planned', 'needs_testing' => 'Needs testing', 'completed' => 'Completed'];
$priorities = ['critical' => 'Critical', 'high' => 'High', 'medium' => 'Medium', 'low' => 'Low'];
$items = array_values(array_filter($roadmap['items'] ?? [], 'is_array'));
usort($items, static function (array $a, array $b): int {
    $order = ['in_progress' => 0, 'needs_work' => 1, 'needs_testing' => 2, 'planned' => 3, 'completed' => 4];
    return ($order[$a['status'] ?? 'planned'] ?? 5) <=> ($order[$b['status'] ?? 'planned'] ?? 5);
});
$e = static fn ($value): string => htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
?>
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title><?= $title ?></title><link rel="stylesheet" href="/core-game-3/public/assets/css/roadmap.css"></head><body>
<main class="roadmap-shell">
<header class="roadmap-header"><a class="back-link" href="/core-game-3/">← BACK TO WORKBENCH</a><span class="eyebrow">CORE 3.0 / PROJECT TRACKING</span><h1><?= $title ?></h1><p>Current work, outstanding patches, planned additions, and verification still required.</p><div class="roadmap-meta">LAST ROADMAP UPDATE: <?= $updated !== '' ? $updated : 'Not specified' ?> <span>·</span> <?= count($items) ?> TRACKED ITEMS</div></header>
<section class="roadmap-legend" aria-label="Status legend"><?php foreach ($labels as $key => $label): ?><span class="status status-<?= $e($key) ?>"><?= $e($label) ?></span><?php endforeach; ?></section>
<section class="roadmap-list" aria-label="Development tasks">
<?php foreach ($items as $item): $status = (string) ($item['status'] ?? 'planned'); $priority = (string) ($item['priority'] ?? 'medium'); ?>
<article class="roadmap-card status-edge-<?= $e($status) ?>"><div class="card-top"><span class="area"><?= $e($item['area'] ?? 'General') ?></span><span class="priority priority-<?= $e($priority) ?>"><?= $e($priorities[$priority] ?? ucfirst($priority)) ?> priority</span></div><h2><?= $e($item['title'] ?? 'Untitled item') ?></h2><span class="status status-<?= $e($status) ?>"><?= $e($labels[$status] ?? ucfirst(str_replace('_', ' ', $status))) ?></span><p><?= $e($item['description'] ?? '') ?></p>
<?php if (!empty($item['acceptance']) && is_array($item['acceptance'])): ?><details><summary>Completion requirements</summary><ul><?php foreach ($item['acceptance'] as $requirement): ?><li><?= $e($requirement) ?></li><?php endforeach; ?></ul></details><?php endif; ?>
<?php if (!empty($item['notes'])): ?><p class="notes"><strong>Notes:</strong> <?= $e($item['notes']) ?></p><?php endif; ?>
<?php if (!empty($item['commit'])): ?><div class="commit">COMMIT: <code><?= $e($item['commit']) ?></code></div><?php endif; ?>
</article><?php endforeach; ?>
<?php if ($items === []): ?><p class="empty">No roadmap items have been added yet.</p><?php endif; ?>
</section><footer>Roadmap data: <code>data/development-roadmap.json</code> · This page is a read-only project tracker; update the JSON through a reviewed code patch.</footer>
</main></body></html>
