import { CircleHelp } from "lucide-react";
export function HelpTip({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <details className="help-tip">
      <summary aria-label={label} title={label}>
        <CircleHelp size={14} />
      </summary>
      <div role="note">{children}</div>
    </details>
  );
}
