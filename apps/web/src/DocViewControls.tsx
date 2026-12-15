import { DOC_DENSITIES, DOC_SCALES, DOC_WIDTHS, type DocDensity, type DocViewPrefs, type DocWidth } from "./doc-view-prefs";
import { Icon, type IconName } from "./Icons";
import { Menu, MenuItem } from "./ui";

const WIDTHS: Record<DocWidth, { icon: IconName; title: string }> = {
  narrow: { icon: "width-narrow", title: "Narrow column" },
  wide: { icon: "width-wide", title: "Wide column" },
  full: { icon: "width-full", title: "Full width" },
};

const DENSITIES: Record<DocDensity, { icon: IconName; label: string }> = {
  compact: { icon: "density-compact", label: "Compact" },
  medium: { icon: "density-medium", label: "Medium" },
  expanded: { icon: "density-expanded", label: "Expanded" },
};

/** Column width, text size and spacing style of a document in its own tab. */
export function DocViewControls({ prefs, onChange }: { prefs: DocViewPrefs; onChange: (prefs: DocViewPrefs) => void }) {
  const percent = Math.round((DOC_SCALES[prefs.scale] ?? 1) * 100);
  return (
    <div className="doc-view-controls">
      <div className="segmented" role="group" aria-label="Column width">
        {DOC_WIDTHS.map((w) => (
          <button key={w} type="button" className={prefs.width === w ? "active" : undefined} aria-pressed={prefs.width === w} aria-label={WIDTHS[w].title} title={WIDTHS[w].title} onClick={() => onChange({ ...prefs, width: w })}>
            <Icon name={WIDTHS[w].icon} size={16} />
          </button>
        ))}
      </div>
      <div className="segmented" role="group" aria-label="Text size">
        <button type="button" disabled={prefs.scale <= 0} aria-label="Smaller text" title={`Smaller text (${percent}%)`} onClick={() => onChange({ ...prefs, scale: prefs.scale - 1 })}>
          <Icon name="minus" size={16} />
        </button>
        <button type="button" disabled={prefs.scale >= DOC_SCALES.length - 1} aria-label="Bigger text" title={`Bigger text (${percent}%)`} onClick={() => onChange({ ...prefs, scale: prefs.scale + 1 })}>
          <Icon name="plus" size={16} />
        </button>
      </div>
      <Menu
        className="doc-density-menu"
        trigger={
          <button type="button" className="doc-density" aria-label="Markdown style" title={`Markdown style: ${DENSITIES[prefs.density].label}`}>
            <Icon name={DENSITIES[prefs.density].icon} size={16} />
          </button>
        }
      >
        {DOC_DENSITIES.map((d) => (
          <MenuItem key={d} className={prefs.density === d ? "active" : undefined} onSelect={() => onChange({ ...prefs, density: d })}>
            <Icon name={DENSITIES[d].icon} size={16} />
            {DENSITIES[d].label}
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
}
