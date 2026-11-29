import { THEME_MODES, useTheme, type ThemeMode } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
};

export function ThemeToggle({ className }: Props) {
  const [theme, setTheme] = useTheme();

  return (
    <div
      role="group"
      aria-label="Theme"
      className={cn(
        "inline-flex items-center rounded-md border border-ink-200 bg-paper-muted p-0.5",
        className
      )}
    >
      {THEME_MODES.map(({ id, label, title }) => (
        <ThemeSegment
          key={id}
          id={id}
          label={label}
          title={title}
          active={theme === id}
          onSelect={setTheme}
        />
      ))}
    </div>
  );
}

function ThemeSegment({
  id,
  label,
  title,
  active,
  onSelect,
}: {
  id: ThemeMode;
  label: string;
  title: string;
  active: boolean;
  onSelect: (mode: ThemeMode) => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={() => onSelect(id)}
      className={cn(
        "rounded px-2 py-1 text-xs font-medium transition-colors",
        active
          ? "bg-paper text-ink-900 shadow-sm"
          : "text-ink-500 hover:text-ink-800"
      )}
    >
      {label}
    </button>
  );
}
