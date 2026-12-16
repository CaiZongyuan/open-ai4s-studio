"""Render the pre-registered comparison from the retained measurements."""
import json
from math import ceil
from pathlib import Path
from statistics import median

import matplotlib.pyplot as plt

here = Path(__file__).parent
repo = here.parents[2]

def load(path):
    return [json.loads(row) for row in path.read_text(encoding='utf8').splitlines()]


def p95(values):
    return sorted(values)[ceil(len(values) * 0.95) - 1]


runs = {
    'M0': load(repo / 'apps/mol-spike/benchmark/baseline.jsonl'),
    'M2': load(repo / 'packages/molecular-viewer/test/baseline/rerun.jsonl'),
    'M5': load(here / 'render.jsonl'),
}
colors = ['#a3b4ce', '#535dce', '#008278']
fig, axs = plt.subplots(2, 2, figsize=(13.5, 8.0), layout='constrained')
fig.suptitle('Open AI4S Studio     /     Rendering and recovery', x=.015, ha='left', fontsize=20, weight='bold')
for ax in axs.flat:
    ax.spines[['top', 'right', 'left']].set_visible(False)
    ax.grid(axis='y', color='#e3e7ef')
    ax.set_axisbelow(True)
    ax.tick_params(length=0, pad=7)

for axis, key, cache, title in [
    (axs[0,0], 'interactiveMs', 'cold', 'Cold pick-ready   /   p95 ms · n=20'),
    (axs[0,1], 'interactiveMs', 'warm', 'Warm pick-ready   /   p95 ms · n=20'),
    (axs[1,0], 'feedbackMs', 'warm', 'Selection feedback   /   p95 ms · n=3'),
]:
    for offset, (name, data) in enumerate(runs.items()):
        assert data[0] == runs['M0'][0]
        values = []
        for tier in ['basic', 'regular', 'stress']:
            rows = [row for row in data[1:] if row['tier'] == tier and row['cache'] == cache]
            assert len(rows) == 20 and all(row['disposed'] and not row.get('failure') and not row['lost'] for row in rows)
            series = [row[key] for row in rows if key in row]
            assert len(series) == (3 if key == 'feedbackMs' else 20)
            values.append(p95(series))
        bars = axis.bar([i + (offset-1)*.26 for i in range(3)], values, .24, color=colors[offset], label=name)
        axis.bar_label(bars, fmt='%.1f', fontsize=8, padding=3, bbox=dict(facecolor='white', edgecolor='none', pad=.3))
    axis.set_xticks([0, 1, 2], ['23,481', '82,351', '235,480 (synthetic)'])
    axis.set_title(title, loc='left', weight='bold')
    axis.margins(y=.22)
    axis.legend(frameon=False, loc='upper left', ncols=3)
axs[1,0].axhline(50, color='#c45b2d', linestyle='--', linewidth=1, zorder=0)
axs[1,0].legend(frameon=False, loc='upper center', ncols=3)

for path, name, color in [(repo/'packages/molecular-viewer/test/baseline/switches.jsonl', 'M2', colors[1]),
                          (here/'switch.jsonl', 'M5', colors[2])]:
    samples = load(path)
    assert samples[-1]['released'] and samples[-1]['recovered'] == 20
    heap = [row['heap']/2**20 for row in samples if 'round' in row]
    growth = 100 * (median(heap[-5:])/median(heap[:5]) - 1)
    axs[1,1].plot(range(1, 21), heap, marker='.', label=f'{name}    {growth:+.2f}%', color=color)
    print(name, 'median change', round(growth, 2))
axs[1,1].set_title('Viewer JS heap after GC   /   MiB per round', loc='left', weight='bold')
axs[1,1].set_xticks([1, 5, 10, 15, 20])
axs[1,1].legend(frameon=False, loc='lower right')
for file in ['B', 'C']:
    sample = json.loads((here / (file + '.json')).read_text(encoding='utf8'))
    assert len(sample['timings']) == 20 and p95(sample['timings']) == sample['p95']
    assert sample['scene'] == sample['recovered']
    print(file, sample['p95'])
fig.savefig(here / 'chart.png', dpi=145)
