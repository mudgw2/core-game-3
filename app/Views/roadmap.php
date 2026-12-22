<?php
declare(strict_types=1);
$title = htmlspecialchars((string) ($roadmap['title'] ?? 'CORE 3.0 Development Roadmap'), ENT_QUOTES, 'UTF-8');
$updated = htmlspecialchars((string) ($roadmap['updated'] ?? ''), ENT_QUOTES, 'UTF-8');
$focus = htmlspecialchars((string) ($roadmap['focus'] ?? 'Current development'), ENT_QUOTES, 'UTF-8');
$decision = htmlspecialchars((string) ($roadmap['decision'] ?? ''), ENT_QUOTES, 'UTF-8');
$labels = ['needs_work' => 'Needs work', 'in_progress' => 'In progress', 'planned' => 'Planned', 'needs_testing' => 'Needs testing', 'completed' => 'Completed', 'deferred' => 'Deferred'];
$priorities = ['critical' => 'Critical', 'high' => 'High', 'medium' => 'Medium', 'low' => 'Low'];
$items = array_values(array_filter($roadmap['items'] ?? [], 'is_array'));
$sections = [
    'environment' => ['label' => 'Environment', 'description' => 'The active route to the first playable world.'],
    'avatar' => ['label' => 'Avatar', 'description' => 'Avatar processing, compatibility, animation coverage, and visual acceptance. This work remains visible but does not block environment development.'],
    'maintenance' => ['label' => 'Maintenance', 'description' => 'Supporting project work and non-environment maintenance.']
];
$activeTab = (string) ($_GET['tab'] ?? 'environment');
if (!isset($sections[$activeTab])) $activeTab = 'environment';
$order = ['in_progress' => 0, 'needs_work' => 1, 'needs_testing' => 2, 'planned' => 3, 'deferred' => 4, 'completed' => 5];
usort($items, static function (array $a, array $b) use ($order): int {
    return (($order[$a['status'] ?? 'planned'] ?? 6) <=> ($order[$b['status'] ?? 'planned'] ?? 6));
});
$counts = [];
foreach ($sections as $key => $section) {
    $sectionItems = array_filter($items, static fn (array $item): bool => ($item['section'] ?? '') === $key);
    $counts[$key] = count($sectionItems);
}
$activeItems = array_values(array_filter($items, static fn (array $item): bool => ($item['section'] ?? 'maintenance') === $activeTab));
$gateCount = count(array_filter($activeItems, static fn (array $item): bool => !empty($item['blocksEnvironment'])));
$deferredCount = count(array_filter($activeItems, static fn (array $item): bool => ($item['status'] ?? '') === 'deferred'));
$e = static fn ($value): string => htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
?>
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title><?= $title ?></title><link rel="stylesheet" href="/core-game-3/public/assets/css/roadmap.css?v=20261222-3"></head><body>
<main class="roadmap-shell">
<header class="roadmap-header"><a class="back-link" href="/core-game-3/">← BACK TO WORKBENCH</a><span class="eyebrow">CORE 3.0 / PROJECT TRACKING</span><h1><?= $title ?></h1><p>Separate workstreams with independent priorities, statuses, and acceptance criteria.</p><div class="roadmap-meta">UPDATED <?= $updated !== '' ? $updated : 'NOT SPECIFIED' ?> <span>·</span> <?= count($items) ?> TRACKED ITEMS <span>·</span> <?= $counts['environment'] ?> ENVIRONMENT <span>·</span> <?= $counts['avatar'] ?> AVATAR <span>·</span> <?= $counts['maintenance'] ?> MAINTENANCE</div></header>
<section class="focus-panel" aria-label="Current development focus"><div><span class="eyebrow">CURRENT DEVELOPMENT FOCUS</span><h2><?= $focus ?></h2></div><p><?= $decision ?></p></section>
<nav class="roadmap-tabs" aria-label="Roadmap sections"><?php foreach ($sections as $key => $section): ?><a class="roadmap-tab<?= $activeTab === $key ? ' active' : '' ?>" href="?tab=<?= $e($key) ?>"<?= $activeTab === $key ? ' aria-current="page"' : '' ?>><span><?= $e($section['label']) ?></span><small><?= $counts[$key] ?> ITEMS</small></a><?php endforeach; ?></nav>
<section class="section-heading"><div><span class="eyebrow">ROADMAP / <?= strtoupper($e($activeTab)) ?></span><h2><?= $e($sections[$activeTab]['label']) ?></h2></div><p><?= $e($sections[$activeTab]['description']) ?></p></section>
<section class="roadmap-legend" aria-label="Status legend"><?php foreach ($labels as $key => $label): ?><span class="status status-<?= $e($key) ?>"><?= $e($label) ?></span><?php endforeach; ?></section>
<section class="roadmap-list" aria-label="<?= $e($sections[$activeTab]['label']) ?> tasks">
<?php foreach ($activeItems as $item): $status = (string) ($item['status'] ?? 'planned'); $priority = (string) ($item['priority'] ?? 'medium'); ?>
<article class="roadmap-card status-edge-<?= $e($status) ?><?= !empty($item['blocksEnvironment']) ? ' environment-gate' : '' ?>"><div class="card-top"><div class="card-labels"><span class="area"><?= $e($item['area'] ?? 'General') ?></span><?php if (!empty($item['phase'])): ?><span class="phase"><?= $e($item['phase']) ?></span><?php endif; ?></div><span class="priority priority-<?= $e($priority) ?>"><?= $e($priorities[$priority] ?? ucfirst($priority)) ?> priority</span></div><h3><?= $e($item['title'] ?? 'Untitled item') ?></h3><div class="card-status"><span class="status status-<?= $e($status) ?>"><?= $e($labels[$status] ?? ucfirst(str_replace('_', ' ', $status))) ?></span><?php if (!empty($item['blocksEnvironment'])): ?><span class="gate-label">ENVIRONMENT GATE</span><?php elseif (($item['section'] ?? '') === 'avatar'): ?><span class="non-gate-label">AVATAR WORKSTREAM · NOT AN ENVIRONMENT BLOCKER</span><?php else: ?><span class="non-gate-label">SUPPORTING WORK</span><?php endif; ?></div><p><?= $e($item['description'] ?? '') ?></p>
<?php if (!empty($item['acceptance']) && is_array($item['acceptance'])): ?><details><summary>Acceptance criteria</summary><ul><?php foreach ($item['acceptance'] as $requirement): ?><li><?= $e($requirement) ?></li><?php endforeach; ?></ul></details><?php endif; ?>
<?php if (!empty($item['notes'])): ?><p class="notes"><strong>Decision / notes:</strong> <?= $e($item['notes']) ?></p><?php endif; ?>
<?php if (!empty($item['commit'])): ?><div class="commit">COMMIT: <code><?= $e($item['commit']) ?></code></div><?php endif; ?>
</article><?php endforeach; ?>
<?php if ($activeItems === []): ?><p class="empty">No items are currently listed in this section.</p><?php endif; ?>
</section><footer>Roadmap data: <code>data/development-roadmap.json</code> · Environment and avatar work are tracked independently. Deferring avatar conversion does not remove the avatar roadmap.</footer>
</main></body></html>
