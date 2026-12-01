import type { Order } from '../types';

export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

const byLabel = (a: FilterOption, b: FilterOption) => a.label.localeCompare(b.label);

export function schoolOptionsFrom(orders: Order[]): FilterOption[] {
  const counts = new Map<string, number>();
  orders.forEach(o => {
    if (o.schoolName) {
      counts.set(o.schoolName, (counts.get(o.schoolName) || 0) + 1);
    }
  });
  return Array.from(counts.entries())
    .map(([name, count]) => ({ value: name, label: name, count }))
    .sort(byLabel);
}

// Orders were typed up by hand over time, so the same state shows up as
// "Assam", "ASSAM", "assam", or with stray extra spaces - all meaning the
// same place. This key treats those as one state for filtering, WITHOUT
// touching the actual stored value on any order (purely how the State
// filter reads what's already there).
export function normalizeStateKey(state: string): string {
  return state.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function stateOptionsFrom(orders: Order[]): FilterOption[] {
  // One entry per normalized state, but displayed using whichever exact
  // spelling/casing is most common among its orders (a tie goes to
  // whichever sorts first), so the dropdown shows a real-looking label
  // instead of a forced Title Case that could mangle something like
  // "NCT of Delhi".
  const variantCounts = new Map<string, Map<string, number>>();
  orders.forEach(o => {
    const trimmed = o.state?.trim();
    if (!trimmed) return;
    const key = normalizeStateKey(trimmed);
    const variants = variantCounts.get(key) || new Map<string, number>();
    // Trimmed (not the raw value) so "Assam" and " Assam " count as the
    // same variant and a stray leading/trailing space can never end up
    // as the displayed label.
    variants.set(trimmed, (variants.get(trimmed) || 0) + 1);
    variantCounts.set(key, variants);
  });

  return Array.from(variantCounts.entries())
    .map(([key, variants]) => {
      let label = key;
      let best = -1;
      Array.from(variants.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .forEach(([variant, count]) => {
          if (count > best) {
            best = count;
            label = variant;
          }
        });
      const count = Array.from(variants.values()).reduce((sum, n) => sum + n, 0);
      return { value: key, label, count };
    })
    .sort(byLabel);
}

export function categoryOptionsFrom(orders: Order[]): FilterOption[] {
  const counts = new Map<string, number>();
  orders.forEach(o => {
    if (o.category) {
      counts.set(o.category, (counts.get(o.category) || 0) + 1);
    }
  });
  return Array.from(counts.entries())
    .map(([name, count]) => ({ value: name, label: name, count }))
    .sort(byLabel);
}

export function agentOptionsFrom(orders: Order[]): FilterOption[] {
  const counts = new Map<string, { name: string; count: number }>();
  orders.forEach(o => {
    const id = o.agentId || 'AGT-DIRECT';
    const name = o.agentName || 'In-House / Direct';
    const existing = counts.get(id);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(id, { name, count: 1 });
    }
  });
  return Array.from(counts.entries())
    .map(([id, info]) => ({ value: id, label: info.name, count: info.count }))
    .sort(byLabel);
}

export function companyOptionsFrom(orders: Order[]): FilterOption[] {
  const counts = new Map<string, number>();
  orders.forEach(o => {
    const comp = o.company || 'FIPL';
    counts.set(comp, (counts.get(comp) || 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([comp, count]) => ({ value: comp, label: comp, count }))
    .sort(byLabel);
}

// A value that is ticked but has no orders under the current year is kept in
// the list with a count of 0, so it can still be seen and unticked instead of
// silently filtering the table with no visible reason. When nothing is missing
// the original list is returned untouched.
export function keepSelectedVisible(
  options: FilterOption[],
  selected: string[],
  labelFor: (value: string) => string = v => v
): FilterOption[] {
  const have = new Set(options.map(o => o.value));
  const missing = selected.filter(v => !have.has(v)).map(v => ({ value: v, label: labelFor(v), count: 0 }));
  return missing.length === 0 ? options : [...options, ...missing].sort(byLabel);
}
